/**
 * buildPptFromTemplate 校验失败路径 + validateEdits 覆盖
 * mock LLM 返回坏 edits → 验证抛错（不走构建）
 */
import { describe, test, expect, beforeAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }));
vi.mock('openai', () => ({
    default: class {
        constructor() {}
        chat = { completions: { create: mockCreate } };
    },
}));

import { storeUploadedDoc, DOCS_ROOT } from '../src/primitives/ppt/doc-store';
import { buildPptFromTemplate } from '../src/primitives/ppt/template-engine';

const TEMP = path.join(os.tmpdir(), 'qc-buildtpl-test');
fs.mkdirSync(TEMP, { recursive: true });

const DOC_ID = 'doc-buildtpl';

beforeAll(async () => {
    // 造留存文档（契约 + v1）
    const docPath = path.join(TEMP, 'tpl.docx');
    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({ text: '标题位', heading: HeadingLevel.HEADING_1 }),
                new Paragraph({ children: [new TextRun({ text: '正文位' })] }),
            ],
        }],
    });
    fs.writeFileSync(docPath, await Packer.toBuffer(doc));
    await storeUploadedDoc(docPath, DOC_ID);
});

/** 让 mock LLM 返回指定 edits JSON */
function mockEdits(edits: unknown): void {
    mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ edits }) } }],
    });
}

describe('buildPptFromTemplate > edits 校验失败', () => {
    test('引用不存在的槽 → 抛错', async () => {
        mockEdits([{ slide: 1, slot_id: '不存在的槽', new_text: 'x' }]);
        await expect(buildPptFromTemplate(DOC_ID, '简报')).rejects.toThrow('edits 校验失败');
        await expect(buildPptFromTemplate(DOC_ID, '简报')).rejects.toThrow('不存在的槽');
    });

    test('动 NO-EDIT 装饰槽 → 抛错', async () => {
        // 造一个含装饰序号（editable=false）的文档
        const docId2 = 'doc-buildtpl-decor';
        const docPath2 = path.join(TEMP, 'decor.docx');
        // 用 docx 造大字纯数字段落（probeDocx 会判为装饰序号）
        const doc = new Document({
            sections: [{
                children: [
                    new Paragraph({ children: [new TextRun({ text: '42', size: 32 })] }),
                ],
            }],
        });
        fs.writeFileSync(docPath2, await Packer.toBuffer(doc));
        await storeUploadedDoc(docPath2, docId2);
        const contract = JSON.parse(fs.readFileSync(path.join(DOCS_ROOT, docId2, 'contract.json'), 'utf-8'));
        const decorSlot = contract.pages[0].text_slots.find((s: any) => s.editable === false);
        expect(decorSlot).toBeTruthy();
        mockEdits([{ slide: 1, slot_id: decorSlot.slot_id, new_text: '改装饰' }]);
        await expect(buildPptFromTemplate(docId2, '简报')).rejects.toThrow('NO-EDIT');
        // 清理
        fs.rmSync(path.join(DOCS_ROOT, docId2), { recursive: true, force: true });
    });

    test('v1 文件不存在 → 抛错（校验通过后）', async () => {
        // mock 返回合法 edits（匹配真实槽），但删掉 v1 文件
        const contract = JSON.parse(fs.readFileSync(path.join(DOCS_ROOT, DOC_ID, 'contract.json'), 'utf-8'));
        const validEdits = contract.pages[0].text_slots
            .filter((s: any) => s.editable !== false)
            .slice(0, 1)
            .map((s: any) => ({ slide: 1, slot_id: s.slot_id, new_text: 'x' }));
        mockEdits(validEdits);
        const v1Path = path.join(DOCS_ROOT, DOC_ID, 'versions', 'v1.docx');
        fs.rmSync(v1Path, { force: true });
        await expect(buildPptFromTemplate(DOC_ID, '简报')).rejects.toThrow('v1 不存在');
        // 恢复 v1（重新 store）
        const docPath = path.join(TEMP, 'tpl.docx');
        await storeUploadedDoc(docPath, DOC_ID);
    });
});

describe('buildPptFromTemplate > 成功路径', () => {
    test('合法 edits → 生成文件', async () => {
        const contract = JSON.parse(fs.readFileSync(path.join(DOCS_ROOT, DOC_ID, 'contract.json'), 'utf-8'));
        const validEdits = contract.pages[0].text_slots
            .filter((s: any) => s.editable !== false)
            .slice(0, 1)
            .map((s: any) => ({ slide: 1, slot_id: s.slot_id, new_text: '生成的内容' }));
        mockEdits(validEdits);
        const outDir = path.join(TEMP, 'out');
        fs.mkdirSync(outDir, { recursive: true });
        const result = await buildPptFromTemplate(DOC_ID, '简报', outDir);
        expect(result.editCount).toBe(1);
        expect(fs.existsSync(result.outputPath)).toBe(true);
    });
});
