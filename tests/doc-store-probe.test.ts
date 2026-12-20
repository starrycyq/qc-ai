/**
 * doc-store probe 边界测试（角色识别 / 地址 / 排序 / 合并区域）
 * 通过 storeUploadedDoc 造文档 → 读 contract 验证
 */
import { describe, test, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { storeUploadedDoc, loadTemplateContract, DOCS_ROOT } from '../src/primitives/ppt/doc-store';

const TEMP = path.join(os.tmpdir(), 'qc-probe-test');
fs.mkdirSync(TEMP, { recursive: true });

async function makeDocx(file: string): Promise<string> {
    const p = path.join(TEMP, file);
    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({ text: '一级标题', heading: HeadingLevel.HEADING_1 }),
                new Paragraph({ children: [new TextRun({ text: '普通正文' })] }),
                new Paragraph({ children: [new TextRun({ text: '42', size: 28 })] }), // 大字纯数字 → 装饰序号
            ],
        }],
    });
    fs.writeFileSync(p, await Packer.toBuffer(doc));
    return p;
}

async function makePptx(file: string, slides: number): Promise<string> {
    const p = path.join(TEMP, file);
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>');
    zip.file('ppt/presentation.xml', '<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>');
    for (let i = 1; i <= slides; i++) {
        zip.file(`ppt/slides/slide${i}.xml`, `<?xml version="1.0"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="${i + 1}" name="S${i}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="zh-CN" sz="${i === 1 ? '3000' : '1400'}"/><a:t>第${i}页文字</a:t></a:r></a:p></p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:sld>`);
    }
    fs.writeFileSync(p, await zip.generateAsync({ type: 'nodebuffer' }));
    return p;
}

async function makeXlsx(file: string): Promise<string> {
    const p = path.join(TEMP, file);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('数据');
    // 合并区域 AA2:AA3（多字母列）
    ws.mergeCells('AA2:AA3');
    ws.getCell('AA2').value = '合并区标题';
    ws.getCell('A1').value = '表头';
    ws.getCell('A2').value = '数据行';
    await wb.xlsx.writeFile(p);
    return p;
}

describe('probe > docx 角色识别', () => {
    test('标题/正文/装饰序号', async () => {
        const docId = 'doc-probe-roles';
        const docPath = await makeDocx('probe.docx');
        await storeUploadedDoc(docPath, docId);
        const contract = loadTemplateContract(docId);
        const slots = contract.pages[0].text_slots;
        // 一级标题 → title
        expect(slots.some(s => s.role === 'title' && s.current_text === '一级标题')).toBe(true);
        // 普通正文 → body
        expect(slots.some(s => s.role === 'body' && s.current_text === '普通正文')).toBe(true);
        // 大字纯数字（42, size 28pt）→ 装饰序号，不可改
        const decor = slots.find(s => s.current_text === '42');
        expect(decor?.role).toBe('装饰序号');
        expect(decor?.editable).toBe(false);
    });
});

describe('probe > pptx 多页排序 + 角色', () => {
    test('≥10 页 slide 数字排序 + 字号角色', async () => {
        const docId = 'doc-probe-10pages';
        const docPath = await makePptx('probe-10.pptx', 10);
        await storeUploadedDoc(docPath, docId);
        const contract = loadTemplateContract(docId);
        const pages = contract.pages;
        expect(pages.length).toBe(10);
        // 第 1 页 sz=3000（30pt）→ 大标题；第 2 页 sz=1400（14pt）→ 正文
        expect(pages[0].text_slots[0].role).toBe('大标题');
        expect(pages[1].text_slots[0].role).toBe('正文');
        // 页码与文件对应（第 10 页文字）
        expect(pages[9].text_slots[0].current_text).toBe('第10页文字');
        // address 含 slide 字段（build 定位用）
        expect(pages[0].text_slots[0].address.slide).toBe(1);
        expect(pages[9].text_slots[0].address.slide).toBe(10);
    });

    test('shape_id 从 cNvPr 读取', async () => {
        const docId = 'doc-probe-shape';
        const docPath = await makePptx('probe-shape.pptx', 1);
        await storeUploadedDoc(docPath, docId);
        const contract = loadTemplateContract(docId);
        // cNvPr id=2（i=1 → id=i+1=2）
        expect(contract.pages[0].text_slots[0].address.shape_id).toBe('2');
    });
});

describe('probe > xlsx 表头 + 合并区域', () => {
    test('表头 title + 合并区域识别（多字母列）', async () => {
        const docId = 'doc-probe-xlsx2';
        const docPath = await makeXlsx('probe-merge.xlsx');
        await storeUploadedDoc(docPath, docId);
        const contract = loadTemplateContract(docId);
        const slots = contract.pages[0].text_slots;
        // 表头 → title
        const header = slots.find(s => s.current_text === '表头');
        expect(header?.role).toBe('title');
        // 合并区域 AA2 → merged=true（多字母列解析正确）
        const merged = slots.find(s => s.current_text === '合并区标题');
        expect(merged?.merged).toBe(true);
    });
});
