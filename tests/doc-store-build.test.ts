/**
 * doc-store build 四格式单元测试（第一轮审查 bug 的重灾区，零覆盖）
 * 直接造已知文档 + 契约 + edits → buildDoc → 验证输出内容真的变了
 */
import { describe, test, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { Document, Packer, Paragraph, HeadingLevel, TextRun, Table, TableRow, TableCell, WidthType } from 'docx';
import { buildDoc } from '../src/primitives/ppt/doc-store';

const TEMP = path.join(os.tmpdir(), 'qc-build-test');
fs.mkdirSync(TEMP, { recursive: true });

// ===== docx =====
async function makeDocx(file: string): Promise<string> {
    const p = path.join(TEMP, file);
    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({ text: '原标题', heading: HeadingLevel.HEADING_1 }),
                new Paragraph({ children: [new TextRun({ text: '原正文' })] }),
                new Table({
                    rows: [
                        new TableRow({ children: [new TableCell({ children: [new Paragraph('表头1')] }), new TableCell({ children: [new Paragraph('表头2')] })] }),
                        new TableRow({ children: [new TableCell({ children: [new Paragraph('单元格A')] }), new TableCell({ children: [new Paragraph('单元格B')] })] }),
                    ],
                    width: { size: 100, type: WidthType.PERCENTAGE },
                }),
            ],
        }],
    });
    fs.writeFileSync(p, await Packer.toBuffer(doc));
    return p;
}

/** 读 docx 全部 <w:t> 文本 */
async function readDocxText(p: string): Promise<string[]> {
    const zip = await JSZip.loadAsync(fs.readFileSync(p));
    const xml = await zip.file('word/document.xml')!.async('string');
    return [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]);
}

describe('buildDoc > docx', () => {
    test('段落文本替换 + 多 run 清空', async () => {
        const template = await makeDocx('build.docx');
        // 契约：slot p0=段落0（标题），p1=段落1（正文）
        const contract = {
            pages: [{ slide_number: 1, text_slots: [
                { slot_id: 'p0', address: { kind: 'paragraph', index: 0, run: 0 } },
                { slot_id: 'p1', address: { kind: 'paragraph', index: 1, run: 0 } },
            ]}],
        };
        const editsPath = path.join(TEMP, 'edits.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [
            { slide: 1, slot_id: 'p0', new_text: '新标题' },
            { slide: 1, slot_id: 'p1', new_text: '新正文' },
        ]}), 'utf-8');
        const outPath = path.join(TEMP, 'out.docx');
        const result = await buildDoc(template, editsPath, outPath, contract);
        expect(result.replaced).toBe(2);
        const texts = await readDocxText(outPath);
        expect(texts).toContain('新标题');
        expect(texts).toContain('新正文');
        expect(texts).not.toContain('原标题');
        expect(texts).not.toContain('原正文');
    });

    test('表格单元格替换', async () => {
        const template = await makeDocx('build-table.docx');
        // 契约：表格单元格（table 0, row 1, col 0）
        const contract = {
            pages: [{ slide_number: 1, text_slots: [
                { slot_id: 'p0', address: { kind: 'table', table: 0, row: 1, col: 0, para: 0, run: 0 } },
            ]}],
        };
        const editsPath = path.join(TEMP, 'edits-table.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [
            { slide: 1, slot_id: 'p0', new_text: '改后单元格' },
        ]}), 'utf-8');
        const outPath = path.join(TEMP, 'out-table.docx');
        const result = await buildDoc(template, editsPath, outPath, contract);
        expect(result.replaced).toBe(1);
        const texts = await readDocxText(outPath);
        expect(texts).toContain('改后单元格');
        expect(texts).not.toContain('单元格A');
    });

    test('slot 不在契约 → 跳过（replaced 不计数）', async () => {
        const template = await makeDocx('build-skip.docx');
        const contract = { pages: [{ slide_number: 1, text_slots: [] }] };
        const editsPath = path.join(TEMP, 'edits-skip.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [
            { slide: 1, slot_id: '不存在', new_text: 'x' },
        ]}), 'utf-8');
        const outPath = path.join(TEMP, 'out-skip.docx');
        const result = await buildDoc(template, editsPath, outPath, contract);
        expect(result.replaced).toBe(0);
    });
});

// ===== pptx =====
async function makePptx(file: string, slides: number): Promise<string> {
    const p = path.join(TEMP, file);
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>');
    zip.file('ppt/presentation.xml', '<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>');
    for (let i = 1; i <= slides; i++) {
        zip.file(`ppt/slides/slide${i}.xml`, `<?xml version="1.0"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="${i + 1}" name="Shape${i}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="zh-CN" sz="2400"/><a:t>第${i}页标题</a:t></a:r></a:p></p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:sld>`);
    }
    fs.writeFileSync(p, await zip.generateAsync({ type: 'nodebuffer' }));
    return p;
}

/** 读 pptx 第 N 页文本 */
async function readPptxText(p: string, slideNum: number): Promise<string[]> {
    const zip = await JSZip.loadAsync(fs.readFileSync(p));
    const xml = await zip.file(`ppt/slides/slide${slideNum}.xml`)!.async('string');
    return [...xml.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map(m => m[1]);
}

describe('buildDoc > pptx', () => {
    test('按 shape_id + slide 定位替换文本', async () => {
        const template = await makePptx('build.pptx', 2);
        // 契约：slide 1 shape_id=2（cNvPr id），slide 2 shape_id=3
        const contract = {
            pages: [
                { slide_number: 1, text_slots: [{ slot_id: 's1_0', address: { shape_id: '2', slide: 1, paragraph: 0, run: 0 } }] },
                { slide_number: 2, text_slots: [{ slot_id: 's2_0', address: { shape_id: '3', slide: 2, paragraph: 0, run: 0 } }] },
            ],
        };
        const editsPath = path.join(TEMP, 'edits-pptx.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [
            { slide: 1, slot_id: 's1_0', new_text: '第一页新标题' },
            { slide: 2, slot_id: 's2_0', new_text: '第二页新标题' },
        ]}), 'utf-8');
        const outPath = path.join(TEMP, 'out.pptx');
        const result = await buildDoc(template, editsPath, outPath, contract);
        expect(result.replaced).toBe(2);
        expect((await readPptxText(outPath, 1))).toContain('第一页新标题');
        expect((await readPptxText(outPath, 2))).toContain('第二页新标题');
        expect((await readPptxText(outPath, 1))).not.toContain('第1页标题');
    });

    test('≥10 页 slide 数字排序（防字典序错位）', async () => {
        const template = await makePptx('build-10.pptx', 10);
        // 契约：slide 10 的 shape_id=11
        const contract = {
            pages: [{ slide_number: 10, text_slots: [{ slot_id: 's10_0', address: { shape_id: '11', slide: 10, paragraph: 0, run: 0 } }] }],
        };
        const editsPath = path.join(TEMP, 'edits-10.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [
            { slide: 10, slot_id: 's10_0', new_text: '第十页新标题' },
        ]}), 'utf-8');
        const outPath = path.join(TEMP, 'out-10.pptx');
        await buildDoc(template, editsPath, outPath, contract);
        // 第 10 页应改到 slide10.xml（数字排序），不是 slide2.xml（字典序会错位）
        expect((await readPptxText(outPath, 10))).toContain('第十页新标题');
        expect((await readPptxText(outPath, 2))).not.toContain('第十页新标题');
    });

    test('shape_id 找不到 → 跳过', async () => {
        const template = await makePptx('build-miss.pptx', 1);
        const contract = { pages: [{ slide_number: 1, text_slots: [{ slot_id: 's1_0', address: { shape_id: '999', slide: 1, paragraph: 0, run: 0 } }] }] };
        const editsPath = path.join(TEMP, 'edits-miss.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [{ slide: 1, slot_id: 's1_0', new_text: 'x' }] }), 'utf-8');
        const outPath = path.join(TEMP, 'out-miss.pptx');
        const result = await buildDoc(template, editsPath, outPath, contract);
        expect(result.replaced).toBe(0);
    });
});

// ===== xlsx =====
async function makeXlsx(file: string, extraSheet = false): Promise<string> {
    const p = path.join(TEMP, file);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('数据');
    ws.addRow(['姓名', '分数']);
    ws.addRow(['张三', 95]);
    if (extraSheet) {
        const ws2 = wb.addWorksheet('第二表');
        ws2.addRow(['x', 'y']);
    }
    await wb.xlsx.writeFile(p);
    return p;
}

describe('buildDoc > xlsx', () => {
    test('单元格替换（sheet 索引）', async () => {
        const template = await makeXlsx('build.xlsx');
        // 契约：sheet=1（ExcelJS eachSheet 1-based），row=1 col=0（0-based）
        const contract = {
            pages: [{ slide_number: 1, text_slots: [
                { slot_id: 'p0', address: { kind: 'cell', sheet: 1, row: 1, col: 0 } },
            ]}],
        };
        const editsPath = path.join(TEMP, 'edits-xlsx.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [
            { slide: 1, slot_id: 'p0', new_text: '李四' },
        ]}), 'utf-8');
        const outPath = path.join(TEMP, 'out.xlsx');
        const result = await buildDoc(template, editsPath, outPath, contract);
        expect(result.replaced).toBe(1);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(outPath);
        expect(String(wb.getWorksheet(1).getCell(2, 1).value)).toBe('李四');
    });

    test('第二张表替换（sheet=2）', async () => {
        const template = await makeXlsx('build-2sheets.xlsx', true);
        const contract = {
            pages: [{ slide_number: 1, text_slots: [
                { slot_id: 'p0', address: { kind: 'cell', sheet: 2, row: 0, col: 0 } },
            ]}],
        };
        const editsPath = path.join(TEMP, 'edits-2sheets.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [
            { slide: 1, slot_id: 'p0', new_text: '第二表值' },
        ]}), 'utf-8');
        const outPath = path.join(TEMP, 'out-2sheets.xlsx');
        const result = await buildDoc(template, editsPath, outPath, contract);
        expect(result.replaced).toBe(1);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(outPath);
        expect(String(wb.getWorksheet(2).getCell(1, 1).value)).toBe('第二表值');
    });
});

// ===== pdf =====
describe('buildDoc > pdf', () => {
    test('PDF 改写明确抛错（不支持精确定位）', async () => {
        const p = path.join(TEMP, 'build.pdf');
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        pdfDoc.addPage([400, 300]).drawText('Hello', { x: 50, y: 250, size: 20, font });
        fs.writeFileSync(p, await pdfDoc.save());

        const contract = { pages: [{ slide_number: 1, text_slots: [] }] };
        const editsPath = path.join(TEMP, 'edits-pdf.json');
        fs.writeFileSync(editsPath, JSON.stringify({ edits: [{ slide: 1, slot_id: 'p0', new_text: 'x' }] }), 'utf-8');
        const outPath = path.join(TEMP, 'out.pdf');
        await expect(buildDoc(p, editsPath, outPath, contract)).rejects.toThrow('PDF 改写暂不支持');
    });
});
