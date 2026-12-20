/**
 * 文档存储与版本管理（纯 Node.js，无 Python 依赖）
 * 三个不变量：原件只读 / 版本只追加 / LLM 永远知道自己在第几版
 *
 * 探查（probe）：读取文档 → 语义契约 contract.json（text_slots）
 * 构建（build）：版本文件 + edits.json → 新版本文件
 * 存储（store）：上传 → 原件 + v1 + 契约
 * 改写（rewrite）：状态感知 → 新版本
 * 回滚（rollback）：旧版内容成为新当前版
 * 记忆（remember）：事实写进长期记忆
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import JSZip from 'jszip';
import * as cheerio from 'cheerio';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import OpenAI from 'openai';
import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';
import { logger } from '../../utils/logger';

// ===== 代理配置（LLM 调用走系统代理；localhost 不走代理）=====
const PROXY = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy || '';
if (PROXY) {
    process.env.NO_PROXY = process.env.NO_PROXY ? `${process.env.NO_PROXY},localhost,127.0.0.1,::1` : 'localhost,127.0.0.1,::1';
    setGlobalDispatcher(new EnvHttpProxyAgent());
}

// ===== LLM 配置 =====
function llmConfig(): { base: string; key: string; model: string } {
    const envBase = process.env.PPT_LLM_BASE_URL || '';
    const envKey = process.env.PPT_LLM_API_KEY || '';
    const envModel = process.env.PPT_LLM_MODEL || '';
    if (envBase && envKey) return { base: envBase, key: envKey, model: envModel || 'agnes-3.0-flash' };
    // 多路径查找 config.json
    const candidates = [
        path.join(process.cwd(), 'data', 'config.json'),
        path.join(process.resourcesPath || '', 'data', 'config.json'),
        path.join(process.env.QC_DATA_DIR || '', 'data', 'config.json'),
    ];
    for (const cfgPath of candidates) {
        if (fs.existsSync(cfgPath)) {
            try {
                const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
                const base = envBase || cfg.baseUrl || cfg.base_url || '';
                const key = envKey || cfg.apiKey || cfg.api_key || '';
                const model = envModel || cfg.model || 'agnes-3.0-flash';
                if (base && key) return { base, key, model };
            } catch { /* 继续 */ }
        }
    }
    return { base: envBase, key: envKey, model: envModel || 'agnes-3.0-flash' };
}

/** LLM 调用（导出供 template-engine 用） */
export async function llmCall(systemPrompt: string, userPrompt: string): Promise<any> {
    const { base, key, model } = llmConfig();
    if (!key) throw new Error('LLM 配置缺失：设 PPT_LLM_API_KEY 环境变量，或在 data/config.json 配置 apiKey');
    const client = new OpenAI({ apiKey: key, baseURL: base, timeout: 300000, maxRetries: 0 });
    const content = await retryLlm(client, model, systemPrompt, userPrompt);
    const m = content.match(/\{[\s\S]*\}/);
    if (!m) throw new Error(`LLM 输出无法解析为 JSON: ${content.slice(0, 100)}`);
    return JSON.parse(m[0]);
}

async function retryLlm(client: any, model: string, systemPrompt: string, userPrompt: string): Promise<string> {
    let lastErr: any;
    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            const r = await client.chat.completions.create({
                model,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
                temperature: 0.3,
            });
            return r.choices[0].message.content as string;
        } catch (e: any) {
            lastErr = e;
            if (e?.status === 429 && attempt < 3) {
                await new Promise(r => setTimeout(r, 2 ** attempt * 1000));
                continue;
            }
            const body = e?.response?.data?.error?.message || e.message || String(e);
            throw new Error(`LLM 调用失败 ${e?.status || ''}: ${String(body).slice(0, 200)}`);
        }
    }
    throw new Error(`LLM 重试耗尽: ${lastErr}`);
}

// ===== 路径 =====
// 多路径查找 user-docs（QC_DATA_DIR 用户持久化目录优先 → cwd → resources → __dirname 相对）
export const DOCS_ROOT = (() => {
    const candidates = [
        path.join(process.env.QC_DATA_DIR || '', 'user-docs'),
        path.join(process.cwd(), 'user-docs'),
        path.join(process.resourcesPath || '', 'user-docs'),
        path.join(__dirname, '..', 'user-docs'),
        path.join(__dirname, '..', '..', 'user-docs'),
    ];
    return candidates.find(d => d && fs.existsSync(d)) || candidates[1];
})();

function docDir(docId: string): string {
    return path.join(DOCS_ROOT, docId);
}

function loadMeta(docId: string): any {
    return JSON.parse(fs.readFileSync(path.join(docDir(docId), 'meta.json'), 'utf-8'));
}

function saveMeta(docId: string, meta: any): void {
    fs.writeFileSync(path.join(docDir(docId), 'meta.json'), JSON.stringify(meta, null, 1), 'utf-8');
}

function memoryPath(): string {
    const qcDataDir = process.env.QC_DATA_DIR || '';
    if (qcDataDir) return path.join(qcDataDir, 'data', 'task_memory.json');
    return path.join(DOCS_ROOT, '..', 'data', 'task_memory.json');
}

function extOf(sourceName: string): string {
    const lower = (sourceName || '').toLowerCase();
    if (lower.endsWith('.docx')) return 'docx';
    if (lower.endsWith('.xlsx')) return 'xlsx';
    if (lower.endsWith('.pdf')) return 'pdf';
    return 'pptx';
}

function capacity(text: string): number {
    return [...text].reduce((s, ch) => s + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
}

// ===== 探查（probe）=====
/** 按扩展名分发探查 */
async function probeContract(docPath: string, outJson: string): Promise<any> {
    const ext = docPath.toLowerCase().split('.').pop() || 'pptx';
    let contract: any;
    if (ext === 'docx') contract = await probeDocx(docPath);
    else if (ext === 'xlsx') contract = await probeXlsx(docPath);
    else if (ext === 'pdf') contract = await probePdf(docPath);
    else contract = await probePptx(docPath);
    fs.writeFileSync(outJson, JSON.stringify(contract, null, 1), 'utf-8');
    return contract;
}

/** docx 探查：解压 word/document.xml，解析段落 + 表格 */
async function probeDocx(docPath: string): Promise<any> {
    const zip = await JSZip.loadAsync(fs.readFileSync(docPath));
    const xml = await zip.file('word/document.xml')!.async('string');
    const $ = cheerio.load(xml, { xmlMode: true, decodeEntities: false });
    const slots: any[] = [];

    const addSlot = (role: string, addr: any, text: string, fontSize: number) => {
        const isDecor = /^\d{1,2}%?$|^\d{1,2}$|^%$/.test(text);
        if (role === '装饰序号' || (isDecor && fontSize >= 14)) role = '装饰序号';
        slots.push({
            slot_id: `p${slots.length}`,
            role,
            address: addr,
            current_text: text,
            editable: role !== '装饰序号',
            guidance: role === '装饰序号' ? '装饰序号，保持不改' : '',
            font_size_pt: fontSize,
            max_chars: capacity(text),
        });
    };

    // 段落
    $('w\\:p').each((pIdx, el) => {
        const $p = $(el);
        const text = $p.find('w\\:t').text().trim();
        if (!text) return;
        const $runs = $p.find('w\\:r');
        let addr: any = null;
        let fontSize = 0;
        $runs.each((rIdx, rEl) => {
            if (addr) return;
            const t = $(rEl).find('w\\:t').text().trim();
            if (t) {
                addr = { kind: 'paragraph', index: pIdx, run: rIdx };
                const $rPr = $(rEl).find('w\\:rPr > w\\:sz');
                if ($rPr.length) fontSize = parseInt($rPr.attr('w:val') || '0', 10) / 2;
            }
        });
        if (!addr) return;
        const $style = $p.find('w\\:pPr > w\\:pStyle');
        const styleName = ($style.attr('w:val') || '').toLowerCase();
        const isTitle = styleName.includes('heading') || styleName.includes('title') || fontSize >= 18;
        addSlot(isTitle ? 'title' : 'body', addr, text, fontSize);
    });

    // 表格
    $('w\\:tbl').each((tIdx, el) => {
        $(el).find('w\\:tr').each((rIdx, rowEl) => {
            $(rowEl).find('w\\:tc').each((cIdx, cellEl) => {
                $(cellEl).find('w\\:p').each((pIdx, pEl) => {
                    const text = $(pEl).find('w\\:t').text().trim();
                    if (!text) return;
                    const addr = { kind: 'table', table: tIdx, row: rIdx, col: cIdx, para: pIdx, run: 0 };
                    addSlot('body', addr, text, 0);
                });
            });
        });
    });

    return {
        $schema: 'docx-template-detail/v1',
        slug: path.basename(docPath).replace('.docx', ''),
        name: `用户上传文档 ${path.basename(docPath)}`,
        slide_count: 1,
        pages: [{ slide_number: 1, text_slots: slots }],
    };
}

/** pptx 探查：解压 ppt/slides/slideN.xml，解析形状文本 */
async function probePptx(docPath: string): Promise<any> {
    const zip = await JSZip.loadAsync(fs.readFileSync(docPath));
    const slideFiles = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f))
        .sort((a, b) => parseInt(a.match(/slide(\d+)/)![1], 10) - parseInt(b.match(/slide(\d+)/)![1], 10));
    const pages: any[] = [];

    for (let num = 0; num < slideFiles.length; num++) {
        const xml = await zip.files[slideFiles[num]]!.async('string');
        const $ = cheerio.load(xml, { xmlMode: true, decodeEntities: false });
        const slots: any[] = [];
        let seq = 0;
        const DECOR_RE = /^\d{1,2}%?$|^\d{1,2}$|^%$/;

        $('p\\:sp').each((_, spEl) => {
            const $sp = $(spEl);
            if (!$sp.find('p\\:txBody').length) return;
            // 形状面积
            const $xfrm = $sp.find('a\\:xfrm');
            let wIn = 1.0, hIn = 1.0;
            if ($xfrm.length) {
                const ext = $xfrm.find('a\\:ext');
                if (ext.length) {
                    const cx = parseInt(ext.attr('cx') || '0', 10);
                    const cy = parseInt(ext.attr('cy') || '0', 10);
                    wIn = cx / 914400;
                    hIn = cy / 914400;
                }
            }
            const small = wIn < 1.2 && hIn < 1.2;
            $sp.find('a\\:p').each((pIdx, pEl) => {
                const $p = $(pEl);
                const text = $p.find('a\\:t').text().trim();
                if (!text) return;
                let addr: any = null;
                let fontPt = 0;
                $p.find('a\\:r').each((rIdx, rEl) => {
                    if (addr) return;
                    const t = $(rEl).find('a\\:t').text().trim();
                    if (t) {
                        // shape_id 在 p:nvSpPr/p:cNvPr/@id（p:sp 上没有 id）
                        const $cNvPr = $sp.find('p\\:nvSpPr > p\\:cNvPr');
                        const shapeId = $cNvPr.attr('id') || $sp.attr('id') || '';
                        addr = { shape_id: shapeId, slide: num + 1, paragraph: pIdx, run: rIdx };
                        // 字号是 a:rPr 的属性（<a:rPr sz="4600">），不是子元素
                        const $rPr = $(rEl).find('a\\:rPr');
                        const szAttr = $rPr.attr('sz') || '';
                        if (szAttr) fontPt = parseInt(szAttr, 10) / 100;
                    }
                });
                if (!addr) return;
                const isDecor = DECOR_RE.test(text) && (small || fontPt >= 40);
                let role: string;
                if (fontPt >= 25) role = isDecor ? '装饰序号' : '大标题';
                else if (fontPt >= 15) role = '小标题';
                else role = '正文';
                slots.push({
                    slot_id: `s${num + 1}_${seq}`,
                    role,
                    address: addr,
                    current_text: text,
                    editable: !isDecor,
                    guidance: isDecor ? '装饰序号，保持不改' : '',
                    font_size_pt: fontPt,
                });
                seq++;
            });
        });
        pages.push({ slide_number: num + 1, role: 'content', text_slots: slots });
    }

    return {
        $schema: 'ppt-template-detail/v1',
        slug: path.basename(docPath).replace('.pptx', ''),
        name: `用户上传文档 ${path.basename(docPath)}`,
        slide_count: pages.length,
        pages,
    };
}

/** xlsx 探查：exceljs 读取单元格 */
async function probeXlsx(docPath: string): Promise<any> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(docPath);
    const slots: any[] = [];

    wb.eachSheet((sheet, sIdx) => {
        const merged: any[] = sheet.model.merges || [];
        sheet.eachRow({ includeEmpty: false }, (row, rNum) => {
            row.eachCell({ includeEmpty: false }, (cell, cNum) => {
                const text = String(cell.value ?? '').trim();
                if (!text) return;
                const isHeader = rNum === 1;
                const fontSize = cell.font?.size || 0;
                const isBold = !!cell.font?.bold;
                const isMerged = merged.some((m: any) => {
                    // ExcelJS merges 形如 "C5:E6" → 解析行列号
                    const parts = String(m).split(':');
                    const start = parts[0];
                    const end = parts[1] || parts[0];
                    const startCol = start.replace(/\d/g, '');
                    const startRow = parseInt(start.replace(/\D/g, ''), 10);
                    const endCol = end.replace(/\d/g, '');
                    const endRow = parseInt(end.replace(/\D/g, ''), 10);
                    const colToNum = (s: string) => {
                        let n = 0;
                        for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64);
                        return n;
                    };
                    const minC = colToNum(startCol), maxC = colToNum(endCol);
                    return rNum >= startRow && rNum <= endRow && cNum >= minC && cNum <= maxC;
                });
                const isDecor = /^\d{1,2}%?$|^\d{1,2}$|^%$/.test(text);
                const isTitle = isHeader || isBold || fontSize >= 14 || isMerged;
                const role = (isDecor && text.length <= 4) ? '装饰序号' : (isTitle ? 'title' : 'body');
                slots.push({
                    slot_id: `p${slots.length}`,
                    role,
                    address: { kind: 'cell', sheet: sIdx, row: rNum - 1, col: cNum - 1 },
                    current_text: text,
                    editable: role !== '装饰序号',
                    guidance: role === '装饰序号' ? '装饰序号，保持不改' : '',
                    font_size_pt: fontSize,
                    max_chars: capacity(text),
                    merged: isMerged,
                });
            });
        });
    });

    return {
        $schema: 'xlsx-template-detail/v1',
        slug: path.basename(docPath).replace('.xlsx', ''),
        name: `用户上传文档 ${path.basename(docPath)}`,
        slide_count: 1,
        pages: [{ slide_number: 1, text_slots: slots }],
    };
}

/** pdf 探查：pdf-lib 读取（文本提取简化） */
async function probePdf(docPath: string): Promise<any> {
    const pdfDoc = await PDFDocument.load(fs.readFileSync(docPath));
    const pages = pdfDoc.getPages();
    const slots: any[] = [];

    // pdf-lib 不直接支持文本提取，用简单启发式：每个页面一个槽（标题+正文合并）
    // 注：PDF 改写能力受限，probe 只提取页面级文本块
    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
        // pdf-lib 无文本提取 API，用页面尺寸做占位
        const page = pages[pageIdx];
        slots.push({
            slot_id: `p${slots.length}`,
            role: 'body',
            address: { kind: 'text', page: pageIdx },
            current_text: `(PDF 第 ${pageIdx + 1} 页)`,
            editable: true,
            guidance: '',
            font_size_pt: 11,
            max_chars: 1000,
        });
    }

    return {
        $schema: 'pdf-template-detail/v1',
        slug: path.basename(docPath).replace('.pdf', ''),
        name: `用户上传文档 ${path.basename(docPath)}`,
        slide_count: pages.length,
        pages: [{ slide_number: 1, text_slots: slots }],
    };
}

// ===== 构建（build）=====
/** 按扩展名分发构建（导出供 template-engine 用） */
export async function buildDoc(templatePath: string, editsPath: string, outPath: string, contract: any): Promise<{ replaced: number }> {
    const ext = templatePath.toLowerCase().split('.').pop() || 'pptx';
    if (ext === 'docx') return buildDocx(templatePath, editsPath, outPath, contract);
    else if (ext === 'xlsx') return buildXlsx(templatePath, editsPath, outPath, contract);
    else if (ext === 'pdf') return buildPdf(templatePath, editsPath, outPath, contract);
    else return buildPptx(templatePath, editsPath, outPath, contract);
}

/** docx 构建：解压 → 替换 <w:t> 文本 → 重新打包 */
async function buildDocx(templatePath: string, editsPath: string, outPath: string, contract: any): Promise<{ replaced: number }> {
    const edits = JSON.parse(fs.readFileSync(editsPath, 'utf-8'));
    const addrMap: Record<string, any> = {};
    for (const p of contract.pages) for (const s of p.text_slots) addrMap[s.slot_id] = s.address;

    const zip = await JSZip.loadAsync(fs.readFileSync(templatePath));
    const xml = await zip.file('word/document.xml')!.async('string');
    const $ = cheerio.load(xml, { xmlMode: true, decodeEntities: false });
    let replaced = 0;

    for (const e of edits.edits || []) {
        const addr = addrMap[e.slot_id];
        if (!addr) { logger.warn(`docx build: slot ${e.slot_id} 不在契约`); continue; }
        if (addr.kind === 'paragraph') {
            const $p = $('w\\:p').eq(addr.index);
            if (!$p.length) continue;
            const $runs = $p.find('w\\:r');
            let firstFilled = false;
            $runs.each((_, rEl) => {
                const $t = $(rEl).find('w\\:t');
                if (!$t.length) return;
                const txt = $t.text();
                if (txt.trim() && !firstFilled) { $t.text(e.new_text); firstFilled = true; }
                else if (txt.trim() && firstFilled) { $t.text(''); }
            });
            if (!firstFilled) $runs.first().find('w\\:t').text(e.new_text);
            replaced++;
        } else if (addr.kind === 'table') {
            const $tbl = $('w\\:tbl').eq(addr.table);
            const $tc = $tbl.find('w\\:tr').eq(addr.row).find('w\\:tc').eq(addr.col);
            const $p = $tc.find('w\\:p').eq(addr.para || 0);
            const $runs = $p.find('w\\:r');
            let firstFilled = false;
            $runs.each((_, rEl) => {
                const $t = $(rEl).find('w\\:t');
                if (!$t.length) return;
                const txt = $t.text();
                if (txt.trim() && !firstFilled) { $t.text(e.new_text); firstFilled = true; }
                else if (txt.trim() && firstFilled) { $t.text(''); }
            });
            if (!firstFilled) $runs.first().find('w\\:t').text(e.new_text);
            replaced++;
        }
    }

    zip.file('word/document.xml', $.xml());
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    fs.writeFileSync(outPath, buf);
    logger.info(`docx build: ${replaced} edits -> ${outPath}`);
    return { replaced };
}

/** pptx 构建：解压 → 替换 <a:t> 文本 → 重新打包 */
async function buildPptx(templatePath: string, editsPath: string, outPath: string, contract: any): Promise<{ replaced: number }> {
    const edits = JSON.parse(fs.readFileSync(editsPath, 'utf-8'));
    const addrMap: Record<string, any> = {};
    for (const p of contract.pages) for (const s of p.text_slots) addrMap[s.slot_id] = s.address;

    const zip = await JSZip.loadAsync(fs.readFileSync(templatePath));
    const slideFiles = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f))
        .sort((a, b) => parseInt(a.match(/slide(\d+)/)![1], 10) - parseInt(b.match(/slide(\d+)/)![1], 10));
    let replaced = 0;

    for (const e of edits.edits || []) {
        const addr = addrMap[e.slot_id];
        if (!addr) { logger.warn(`pptx build: slot ${e.slot_id} 不在契约`); continue; }
        const slideIdx = (addr.slide || 1) - 1;
        if (!slideFiles[slideIdx]) continue;
        const xml = await zip.files[slideFiles[slideIdx]]!.async('string');
        const $ = cheerio.load(xml, { xmlMode: true, decodeEntities: false });
        // 按 cNvPr id 定位形状（id 在 p:nvSpPr/p:cNvPr 上）
        let $sp: any = null;
        $('p\\:sp').each((_, spEl) => {
            if ($sp) return;
            const id = $(spEl).find('p\\:nvSpPr > p\\:cNvPr').attr('id');
            if (id === addr.shape_id) $sp = $(spEl);
        });
        if (!$sp || !$sp.length) { logger.warn(`pptx build: shape ${addr.shape_id} 未找到`); continue; }
        const $p = $sp.find('a\\:p').eq(addr.paragraph);
        const $runs = $p.find('a\\:r');
        let firstFilled = false;
        $runs.each((_, rEl) => {
            const $t = $(rEl).find('a\\:t');
            if (!$t.length) return;
            const txt = $t.text();
            if (txt.trim() && !firstFilled) { $t.text(e.new_text); firstFilled = true; }
            else if (txt.trim() && firstFilled) { $t.text(''); }
        });
        if (!firstFilled) $runs.first().find('a\\:t').text(e.new_text);
        zip.file(slideFiles[slideIdx], $.xml());
        replaced++;
    }

    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    fs.writeFileSync(outPath, buf);
    logger.info(`pptx build: ${replaced} edits -> ${outPath}`);
    return { replaced };
}

/** xlsx 构建：exceljs 读 → 改单元格 → 写 */
async function buildXlsx(templatePath: string, editsPath: string, outPath: string, contract: any): Promise<{ replaced: number }> {
    const edits = JSON.parse(fs.readFileSync(editsPath, 'utf-8'));
    const addrMap: Record<string, any> = {};
    for (const p of contract.pages) for (const s of p.text_slots) addrMap[s.slot_id] = s.address;

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(templatePath);
    let replaced = 0;

    for (const e of edits.edits || []) {
        const addr = addrMap[e.slot_id];
        if (!addr) continue;
        const ws = wb.getWorksheet(addr.sheet);
        if (!ws) continue;
        ws.getCell(addr.row + 1, addr.col + 1).value = e.new_text;
        replaced++;
    }

    await wb.xlsx.writeFile(outPath);
    logger.info(`xlsx build: ${replaced} edits -> ${outPath}`);
    return { replaced };
}

/** pdf 构建：pdf-lib 不支持精确定位文本替换 */
async function buildPdf(templatePath: string, editsPath: string, outPath: string, contract: any): Promise<{ replaced: number }> {
    // pdf-lib 无文本搜索/替换 API，PDF 改写能力受限
    // 明确报错，不静默复制原文件（版本链不能说谎）
    throw new Error('PDF 改写暂不支持精确定位文本替换（pdf-lib 无文本搜索 API）');
}

// ===== 命令 =====

/** 上传 → 原件 + v1 + 契约 */
export async function storeUploadedDoc(uploadPath: string, docId?: string): Promise<string> {
    docId = docId || `doc-${Date.now()}`;
    const d = docDir(docId);
    fs.mkdirSync(d, { recursive: true });
    const ext = extOf(path.basename(uploadPath));
    const original = path.join(d, `original.${ext}`);
    fs.copyFileSync(uploadPath, original); // 原件只读

    const contractPath = path.join(d, 'contract.json');
    const contract = await probeContract(original, contractPath);

    const v1 = path.join(d, 'versions', `v1.${ext}`);
    fs.mkdirSync(path.dirname(v1), { recursive: true });
    fs.copyFileSync(original, v1);

    const meta = {
        doc_id: docId,
        created: new Date().toISOString(),
        current_version: 1,
        source_name: path.basename(uploadPath),
        versions: [{ version: 1, file: `v1.${ext}`, time: new Date().toISOString(), note: '初始版本（原件）', edits: [] }],
    };
    saveMeta(docId, meta);
    registerInMemory(docId, path.basename(uploadPath), `用户上传文档，${contract.pages.reduce((s: number, p: any) => s + p.text_slots.length, 0)} 个文字位`);
    logger.info(`已留存: ${d}`);
    return docId;
}

/** 状态感知改写 → 新版本 */
export async function rewriteDocWithMemory(docId: string, brief: string, conversationHistory?: any): Promise<number> {
    const meta = loadMeta(docId);
    const d = docDir(docId);
    const briefPath = path.join(os.tmpdir(), `qc-ai-brief-${Date.now()}.txt`);
    fs.writeFileSync(briefPath, brief, 'utf-8');
    try {
        const contract = JSON.parse(fs.readFileSync(path.join(d, 'contract.json'), 'utf-8'));
        const curV = meta.current_version;
        const cur = meta.versions[meta.versions.length - 1];

        // 状态上下文
        let stateCtx = '';
        if (curV === 1) {
            stateCtx = `\n\n这是初始版本 v${curV}（原件），还没有任何改动。`;
        } else if (cur.edits?.length) {
            const diffLines = cur.edits.map((e: any) => {
                const slot = contract.pages.flatMap((p: any) => p.text_slots).find((s: any) => s.slot_id === e.slot_id);
                const old = slot?.current_text?.slice(0, 20) || '?';
                return `  slide${e.slide}/${e.slot_id}: 「${old}」→「${e.new_text?.slice(0, 24)}」`;
            });
            stateCtx = `\n\n上一版（v${curV}）相对再上一版的改动：\n${diffLines.join('\n')}`;
        } else {
            // 回滚快照分支：告知 LLM 当前版是回滚结果
            const m = /回滚到 v(\d+)/.exec(cur.note || '');
            const target = m ? `v${m[1]}` : (cur.note || '未知');
            stateCtx = `\n\n当前版本 v${curV} 是回滚快照（内容来自 ${target}），基于它继续改写。`;
        }

        // 记忆上下文（对话历史里的长期记忆检索结果）
        let memoryCtx = '';
        const historyText = (conversationHistory || [])
            .filter((m: any) => m.role === 'user' || m.role === 'assistant')
            .map((m: any) => m.content)
            .join('\n');
        if (historyText) memoryCtx = `\n\n对话历史（供参考）：\n${historyText.slice(0, 2000)}`;

        const systemPrompt = `你是 PPT 定向改写专家。根据契约 detail.json 生成 edits.json。
当前文档版本：v${curV}。${stateCtx}${memoryCtx}
规则：
1. 只输出 JSON：{"edits": [{"slide": N, "slot_id": "...", "new_text": "..."}]}
2. 只能编辑 editable=true 的 slot；editable=false 绝对不动
3. 只改简报要求的内容，其余保持原文
4. 遵守 max_chars 容量上限`;

        const userPrompt = `契约 detail.json（JSON）：
${JSON.stringify(contract, null, 1)}

用户简报：
${brief}

请生成 edits.json（只输出 JSON 本身）。`;

        const edits = await llmCall(systemPrompt, userPrompt);

        if (!edits.edits?.length) {
            logger.warn('没有产生改动——文档可能已经是目标状态');
            return -1;
        }

        // 校验
        const valid: Record<string, boolean> = {};
        for (const p of contract.pages) for (const s of p.text_slots) valid[`${p.slide_number}/${s.slot_id}`] = s.editable !== false;
        const bad = edits.edits.filter((e: any) => !valid[`${e.slide}/${e.slot_id}`]);
        if (bad.length) throw new Error(`校验失败: ${bad.map((b: any) => `${b.slide}/${b.slot_id}`).join(', ')}`);

        const newV = curV + 1;
        const ext = extOf(meta.source_name);
        const newFile = path.join(d, 'versions', `v${newV}.${ext}`);
        const editsJson = path.join(d, `edits-v${newV}.json`);
        fs.writeFileSync(editsJson, JSON.stringify(edits), 'utf-8');

        const buildResult = await buildDoc(path.join(d, 'versions', `v${curV}.${ext}`), editsJson, newFile, contract);
        // 构建校验：0 处替换视为失败（防止静默产出原文件副本）
        if (buildResult.replaced === 0) {
            throw new Error(`构建未产生任何替换（${ext}），检查契约 address 与 edits 是否匹配`);
        }

        meta.versions.push({ version: newV, file: `v${newV}.${ext}`, time: new Date().toISOString(), note: brief.split('\n')[0].slice(0, 30), edits: edits.edits });
        // 刷新契约 current_text
        for (const e of edits.edits) {
            for (const p of contract.pages) for (const s of p.text_slots) {
                if (s.slot_id === e.slot_id) s.current_text = e.new_text;
            }
        }
        fs.writeFileSync(path.join(d, 'contract.json'), JSON.stringify(contract, null, 1), 'utf-8');

        meta.current_version = newV;
        saveMeta(docId, meta);
        registerInMemory(docId, `文档 v${newV}`, `${brief.split('\n')[0].slice(0, 30)}（v${newV}）`);
        logger.info(`v${newV} 已生成（${edits.edits.length} 处改写）`);
        return newV;
    } finally {
        try { fs.unlinkSync(briefPath); } catch { /* ignore */ }
    }
}

/** 回滚：旧版内容成为新当前版 */
export async function rollbackDoc(docId: string, toVersion: number): Promise<void> {
    const meta = loadMeta(docId);
    const d = docDir(docId);
    if (!meta.versions.some((v: any) => v.version === toVersion)) throw new Error(`版本 v${toVersion} 不存在`);
    const ext = extOf(meta.source_name);
    const newV = meta.current_version + 1;
    const newFile = path.join(d, 'versions', `v${newV}.${ext}`);
    fs.copyFileSync(path.join(d, 'versions', `v${toVersion}.${ext}`), newFile);
    meta.versions.push({ version: newV, file: `v${newV}.${ext}`, time: new Date().toISOString(), note: `回滚到 v${toVersion}`, edits: [] });
    meta.current_version = newV;
    saveMeta(docId, meta);
    logger.info(`已回滚: v${newV} = v${toVersion} 的内容`);
}

/** 记住一条事实 */
export async function rememberFact(docId: string, fact: string): Promise<void> {
    const mp = memoryPath();
    let mem: any = { summaries: [], user_preferences: {}, file_registry: [] };
    if (fs.existsSync(mp)) {
        try { mem = JSON.parse(fs.readFileSync(mp, 'utf-8')); } catch { /* ignore */ }
    }
    mem.summaries = mem.summaries || [];
    mem.summaries.push({
        task_id: `remember-${Date.now()}`,
        time: new Date().toISOString(),
        intent: '记住',
        description: fact,
        files_created: [`user-docs/${docId}`],
        key_facts: [fact],
        tags: ['记住', docId],
    });
    if (mem.summaries.length > 50) mem.summaries = mem.summaries.slice(-50);
    fs.mkdirSync(path.dirname(mp), { recursive: true });
    fs.writeFileSync(mp, JSON.stringify(mem, null, 1), 'utf-8');
    logger.info(`已记住: ${fact}`);
}

/** 文档状态文本 */
export async function docState(docId: string): Promise<string> {
    const meta = loadMeta(docId);
    const lines = [`文档 ${docId}，当前版本 v${meta.current_version}（${meta.created}）`];
    for (const v of meta.versions) {
        const tag = v.version === meta.current_version ? ' ←当前' : '';
        lines.push(`  v${v.version}: ${v.note}${tag}`);
    }
    const cur = meta.versions[meta.versions.length - 1];
    if (cur.edits?.length) {
        lines.push('最近一次改动：');
        for (const e of cur.edits) lines.push(`  slide${e.slide}/${e.slot_id} → 「${(e.new_text || '').slice(0, 30)}」`);
    }
    return lines.join('\n');
}

/** 版本链 */
export async function listDocVersions(docId: string): Promise<string> {
    const meta = loadMeta(docId);
    const lines = [`文档 ${docId}，当前版本 v${meta.current_version}`];
    for (const v of meta.versions) lines.push(`  v${v.version}: ${v.time} | ${v.note}`);
    return lines.join('\n');
}

/** 注册进长期记忆（保留已有 summaries/user_preferences，不抹掉记住的事实） */
function registerInMemory(docId: string, name: string, description: string): void {
    const mp = memoryPath();
    let mem: any = { summaries: [], user_preferences: {}, file_registry: [] };
    if (fs.existsSync(mp)) {
        try { mem = JSON.parse(fs.readFileSync(mp, 'utf-8')); } catch { /* ignore */ }
    }
    const registry = mem.file_registry || [];
    const entry = registry.find((r: any) => r.doc_id === docId);
    if (entry) {
        entry.description = description;
    } else {
        registry.push({ doc_id: docId, name, description, path: `user-docs/${docId}`, created_at: new Date().toISOString(), type: 'pptx' });
    }
    mem.file_registry = registry;
    fs.mkdirSync(path.dirname(mp), { recursive: true });
    fs.writeFileSync(mp, JSON.stringify(mem, null, 1), 'utf-8');
}

/** 列出留存文档 */
export async function listTemplates(): Promise<any[]> {
    if (!fs.existsSync(DOCS_ROOT)) return [];
    const docs: any[] = [];
    for (const entry of fs.readdirSync(DOCS_ROOT, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const metaPath = path.join(DOCS_ROOT, entry.name, 'meta.json');
        if (!fs.existsSync(metaPath)) continue;
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        docs.push({
            doc_id: meta.doc_id || entry.name,
            name: meta.source_name || entry.name,
            current_version: meta.current_version || 1,
            versions: (meta.versions || []).map((v: any) => ({ version: v.version, note: v.note || '', time: v.time || '' })),
        });
    }
    return docs;
}

/** 加载模板契约 */
export function loadTemplateContract(docId: string): any {
    return JSON.parse(fs.readFileSync(path.join(DOCS_ROOT, docId, 'contract.json'), 'utf-8'));
}
