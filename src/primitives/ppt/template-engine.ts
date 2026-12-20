/**
 * PPT 引擎（模板生成）
 *
 * 文档存储与版本管理见 doc-store.ts（纯 Node.js，无 Python 依赖）
 * 本模块只负责：基于留存模板生成新文档（LLM 生成 edits + 构建）
 *
 * 流程：
 *   1. 读模板契约 detail.json（slot 语义、容量、NO-EDIT 保护）
 *   2. 调 LLM 把用户主题简报翻译成 edits.json（槽位 → 新文字）
 *   3. 机器校验 edits（槽位存在 / 未动装饰槽）
 *   4. 跑 buildDoc（按扩展名分发）→ 输出新文件
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import {
    storeUploadedDoc,
    rewriteDocWithMemory,
    rollbackDoc,
    rememberFact,
    listTemplates,
    loadTemplateContract,
    llmCall,
    buildDoc,
    DOCS_ROOT,
} from './doc-store';

export interface TemplateInfo {
    slug: string;
    name: string;
    slideCount: number;
    style: string;
    themeColors: string[];
}

export interface TemplateBuildResult {
    outputPath: string;
    llmSeconds: number;
    buildSeconds: number;
    editCount: number;
    warnings: string[];
}

// 重新导出（decision.ts 从本模块导入文档操作函数）
export { storeUploadedDoc, rewriteDocWithMemory, rollbackDoc, rememberFact, listTemplates };

/** 校验 edits：槽位存在 / 未动装饰槽 */
function validateEdits(edits: any, contract: any): string[] {
    const problems: string[] = [];
    const valid = new Map<string, boolean>();
    for (const page of contract.pages) {
        for (const s of page.text_slots || []) {
            valid.set(`${page.slide_number}/${s.slot_id}`, s.editable !== false);
        }
    }
    for (const e of edits.edits || []) {
        const key = `${e.slide}/${e.slot_id}`;
        if (!valid.has(key)) {
            problems.push(`不存在的槽: ${key}`);
        } else if (!valid.get(key)) {
            problems.push(`动了 NO-EDIT 装饰槽: ${key}`);
        }
    }
    return problems;
}

/**
 * 从留存模板生成文档（模板库 = 用户留存文档）
 * @param docId     留存文档 id（listTemplates() 查可用）
 * @param brief     用户主题简报
 * @param outputDir 输出目录
 */
export async function buildPptFromTemplate(
    docId: string,
    brief: string,
    outputDir = path.join(process.cwd(), 'output'),
    _model = process.env.PPT_LLM_MODEL || 'agnes-3.0-flash',
): Promise<TemplateBuildResult> {
    const contract = loadTemplateContract(docId);
    const templateDir = path.join(DOCS_ROOT, docId);

    // 1. LLM 生成 edits
    const systemPrompt = `你是 PPT 内容编辑专家。根据模板契约 detail.json，为用户的内容简报生成 edits.json。

规则（必须严格遵守）：
1. 只输出 JSON，格式：{"edits": [{"slide": N, "slot_id": "...", "new_text": "..."}]}
2. 只能编辑 editable=true 的 slot；editable=false 的（序号/数字/百分号等装饰）绝对不动
3. 每个占位文本都必须替换，不允许残留
4. 遵守各 slot 的 max_chars 容量上限（中文字符按 1 个字符计）
5. 内容要自然、精炼、有信息量，不要空洞套话`;

    const userPrompt = `模板契约 detail.json（JSON）：
${JSON.stringify(contract, null, 1)}

${brief}

请生成 edits.json。只输出 JSON 本身，不要任何解释文字。`;

    const t0 = Date.now();
    const edits = await llmCall(systemPrompt, userPrompt);
    const llmSeconds = (Date.now() - t0) / 1000;

    // 2. 校验
    const problems = validateEdits(edits, contract);
    if (problems.length > 0) {
        throw new Error(`edits 校验失败:\n${problems.slice(0, 10).join('\n')}`);
    }

    // 3. 构建新文件
    const editsPath = path.join(os.tmpdir(), `qc-ai-edits-${Date.now()}.json`);
    fs.writeFileSync(editsPath, JSON.stringify(edits, null, 1), 'utf-8');
    fs.mkdirSync(outputDir, { recursive: true });
    const outPath = path.join(outputDir, `${docId}-${Date.now()}.pptx`);

    // 留存文档 v1 文件（按扩展名）
    const metaPath = path.join(templateDir, 'meta.json');
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
    const ext = (meta.source_name || '').toLowerCase().split('.').pop() || 'pptx';
    const v1File = path.join(templateDir, 'versions', `v1.${ext}`);
    if (!fs.existsSync(v1File)) {
        throw new Error(`留存文档 v1 不存在: ${v1File}`);
    }

    const t1 = Date.now();
    await buildDoc(v1File, editsPath, outPath, contract);
    const buildSeconds = (Date.now() - t1) / 1000;

    if (!fs.existsSync(outPath)) {
        throw new Error('构建失败：输出文件不存在');
    }

    try { fs.unlinkSync(editsPath); } catch { /* ignore */ }

    return {
        outputPath: outPath,
        llmSeconds,
        buildSeconds,
        editCount: (edits.edits || []).length,
        warnings: [],
    };
}
