import { describe, test, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
const py = promisify(execFile);

const TEMP = path.join(process.cwd(), '.temp');

describe('template-engine > 留存文档契约', () => {
    test('loadTemplateContract：留存文档', async () => {
        const { loadTemplateContract, listTemplates } = await import('../src/primitives/ppt/template-engine');
        // 用 listTemplates 里任一留存文档（doc-store.test.ts 造的，或已有）
        const docs = listTemplates();
        if (docs.length === 0) {
            // 没有留存文档时跳过（依赖 doc-store.test.ts 的 beforeAll）
            return;
        }
        const contract = loadTemplateContract(docs[0].slug);
        expect(contract.slug).toBeTruthy();
        expect(contract.pages.length).toBeGreaterThan(0);
    });

    test('loadTemplateContract：不存在抛错', async () => {
        const { loadTemplateContract } = await import('../src/primitives/ppt/template-engine');
        expect(() => loadTemplateContract('nonexistent-doc')).toThrow();
    });

    test('listTemplates：返回留存文档列表', async () => {
        const { listTemplates } = await import('../src/primitives/ppt/template-engine');
        const templates = listTemplates();
        expect(Array.isArray(templates)).toBe(true);
        if (templates.length > 0) {
            expect(templates[0].slug).toBeTruthy();
        }
    });
});

describe('template-engine > 探查契约（四格式）', () => {
    test('docx 探查：段落文字位', async () => {
        const docxPath = path.join(TEMP, 'test-probe.docx');
        await py('py', ['-3.10', '-c', `
from docx import Document
doc = Document()
doc.add_heading('测试标题', level=1)
doc.add_paragraph('测试正文')
doc.save(r'${docxPath.replace(/\\/g, '\\\\')}')
`]);
        const outPath = path.join(TEMP, 'test-probe.docx.detail.base.json');
        await py('py', ['-3.10', path.join(process.cwd(), 'scripts', 'probe-docx.py'), docxPath, outPath]);
        const contract = JSON.parse(fs.readFileSync(outPath, 'utf-8'));
        expect(contract.pages[0].text_slots.length).toBe(2);
        expect(contract.pages[0].text_slots[0].role).toBe('title');
        expect(contract.pages[0].text_slots[0].address.kind).toBe('paragraph');
    });

    test('xlsx 探查：单元格文字位', async () => {
        const xlsxPath = path.join(TEMP, 'test-probe.xlsx');
        await py('py', ['-3.10', '-c', `
from openpyxl import Workbook
wb = Workbook()
ws = wb.active
ws.append(['阶段', '负责人'])
ws.append(['需求调研', '张三'])
wb.save(r'${xlsxPath.replace(/\\/g, '\\\\')}')
`]);
        const outPath = path.join(TEMP, 'test-probe.xlsx.detail.base.json');
        await py('py', ['-3.10', path.join(process.cwd(), 'scripts', 'probe-xlsx.py'), xlsxPath, outPath]);
        const contract = JSON.parse(fs.readFileSync(outPath, 'utf-8'));
        expect(contract.pages[0].text_slots.length).toBe(4);
        expect(contract.pages[0].text_slots[0].role).toBe('title'); // 表头
        expect(contract.pages[0].text_slots[0].address.kind).toBe('cell');
    });

    test('pdf 探查：文本块', async () => {
        const pdfPath = path.join(TEMP, 'test-probe.pdf');
        await py('py', ['-3.10', '-c', `
import fitz
doc = fitz.open()
page = doc.new_page()
page.insert_text((72, 72), '测试标题', fontsize=20, fontname='china-s')
page.insert_text((72, 100), '测试正文', fontsize=11, fontname='china-s')
doc.save(r'${pdfPath.replace(/\\/g, '\\\\')}')
`]);
        const outPath = path.join(TEMP, 'test-probe.pdf.detail.base.json');
        await py('py', ['-3.10', path.join(process.cwd(), 'scripts', 'probe-pdf.py'), pdfPath, outPath]);
        const contract = JSON.parse(fs.readFileSync(outPath, 'utf-8'));
        expect(contract.pages[0].text_slots.length).toBe(2);
        expect(contract.pages[0].text_slots[0].role).toBe('title');
    });
});
