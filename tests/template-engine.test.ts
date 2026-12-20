import { describe, test, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { storeUploadedDoc, loadTemplateContract, listTemplates, DOCS_ROOT } from '../src/primitives/ppt/doc-store';

const TEMP = require('os').tmpdir();

// 自包含的留存文档（避免依赖其他测试文件的副作用）
const SELF_DOC_ID = 'doc-self-contract';
beforeAll(async () => {
    const docxPath = path.join(TEMP, 'test-self.docx');
    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({ text: '测试标题', heading: HeadingLevel.HEADING_1 }),
                new Paragraph({ children: [new TextRun({ text: '测试正文' })] }),
            ],
        }],
    });
    fs.writeFileSync(docxPath, await Packer.toBuffer(doc));
    await storeUploadedDoc(docxPath, SELF_DOC_ID);
});

// LLM 可用性：CI 无 config.json/API key 时跳过依赖 LLM 的测试
const llmAvailable = !!process.env.PPT_LLM_API_KEY ||
    fs.existsSync(path.join(process.cwd(), 'data', 'config.json'));

describe('template-engine > 留存文档契约', () => {
    test('loadTemplateContract：留存文档', () => {
        const contract = loadTemplateContract(SELF_DOC_ID);
        expect(contract.slug).toBeTruthy();
        expect(contract.pages.length).toBeGreaterThan(0);
    });

    test('loadTemplateContract：不存在抛错', () => {
        expect(() => loadTemplateContract('nonexistent-doc')).toThrow();
    });

    test('listTemplates：返回留存文档列表', async () => {
        const templates = await listTemplates();
        expect(Array.isArray(templates)).toBe(true);
        // 自造的留存文档应出现在列表（按 doc_id 或源文件名匹配）
        expect(templates.some((t: any) => t.slug === SELF_DOC_ID || t.name === 'test-self.docx')).toBe(true);
    });
});

describe('template-engine > 探查契约（四格式）', () => {
    test('docx 探查：段落文字位', async () => {
        const docxPath = path.join(TEMP, 'test-probe.docx');
        const doc = new Document({
            sections: [{
                children: [
                    new Paragraph({ text: '测试标题', heading: HeadingLevel.HEADING_1 }),
                    new Paragraph({ children: [new TextRun({ text: '测试正文' })] }),
                ],
            }],
        });
        fs.writeFileSync(docxPath, await Packer.toBuffer(doc));

        const docId = 'doc-probe-docx';
        await storeUploadedDoc(docxPath, docId);
        const contract = loadTemplateContract(docId);
        expect(contract.pages[0].text_slots.length).toBeGreaterThanOrEqual(2);
        // 标题应被识别（heading 样式）
        expect(contract.pages[0].text_slots.some((s: any) => s.role === 'title')).toBe(true);
        expect(contract.pages[0].text_slots[0].address.kind).toBe('paragraph');
        // 清理
        fs.rmSync(path.join(DOCS_ROOT, docId), { recursive: true, force: true });
    });

    test('xlsx 探查：单元格文字位', async () => {
        const xlsxPath = path.join(TEMP, 'test-probe.xlsx');
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('测试');
        ws.addRow(['阶段', '负责人']);
        ws.addRow(['需求调研', '张三']);
        await wb.xlsx.writeFile(xlsxPath);

        const docId = 'doc-probe-xlsx';
        await storeUploadedDoc(xlsxPath, docId);
        const contract = loadTemplateContract(docId);
        expect(contract.pages[0].text_slots.length).toBe(4);
        expect(contract.pages[0].text_slots[0].role).toBe('title'); // 表头
        expect(contract.pages[0].text_slots[0].address.kind).toBe('cell');
        // 清理
        fs.rmSync(path.join(DOCS_ROOT, docId), { recursive: true, force: true });
    });

    test('pdf 探查：页面槽位（pdf-lib 无文本提取，页面级）', async () => {
        const pdfPath = path.join(TEMP, 'test-probe.pdf');
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const page = pdfDoc.addPage([400, 300]);
        // pdf-lib StandardFonts 不支持中文，用 ASCII 文本
        page.drawText('Test Title', { x: 50, y: 250, size: 20, font });
        page.drawText('Test Body', { x: 50, y: 220, size: 11, font });
        fs.writeFileSync(pdfPath, await pdfDoc.save());

        const docId = 'doc-probe-pdf';
        await storeUploadedDoc(pdfPath, docId);
        const contract = loadTemplateContract(docId);
        // PDF 探查为页面级槽位（pdf-lib 无文本提取）
        expect(contract.pages[0].text_slots.length).toBeGreaterThanOrEqual(1);
        // 清理
        fs.rmSync(path.join(DOCS_ROOT, docId), { recursive: true, force: true });
    });
});
