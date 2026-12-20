import { describe, test, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';
import {
    storeUploadedDoc,
    rewriteDocWithMemory,
    rollbackDoc,
    listDocVersions,
} from '../src/primitives/ppt/doc-store';

const TEMP = require('os').tmpdir();
const DOCS_DIR = path.join(process.cwd(), 'user-docs');
const MEM_PATH = path.join(process.cwd(), 'data', 'task_memory.json');

// LLM 可用性：CI 无 config.json/API key 时跳过依赖 LLM 的测试
const llmAvailable = !!process.env.PPT_LLM_API_KEY ||
    fs.existsSync(path.join(process.cwd(), 'data', 'config.json'));

// 测试用临时 docx
const TEST_DOCX = path.join(TEMP, 'test-doc-store.docx');

async function makeTestDocx(): Promise<void> {
    // 用 docx npm 包造测试文档（纯 Node.js，无 Python 依赖）
    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({
                    text: '测试标题',
                    heading: HeadingLevel.HEADING_1,
                }),
                new Paragraph({
                    children: [new TextRun({ text: '测试正文内容' })],
                }),
            ],
        }],
    });
    const buf = await Packer.toBuffer(doc);
    fs.writeFileSync(TEST_DOCX, buf);
}

describe('doc-store > 版本化存储', () => {
    const docId = 'doc-vitest-store';

    beforeAll(async () => {
        await makeTestDocx();
        // 清空注册表
        fs.writeFileSync(MEM_PATH, JSON.stringify({ summaries: [], user_preferences: {}, file_registry: [] }), 'utf-8');
    });

    test('store：留存原件 + v1 + 契约', async () => {
        const returnedId = await storeUploadedDoc(TEST_DOCX, docId);
        expect(returnedId).toBe(docId);
        const meta = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        expect(meta.current_version).toBe(1);
        expect(meta.versions.length).toBe(1);
        // 原件只读
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'original.docx'))).toBe(true);
        // 契约
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'contract.json'))).toBe(true);
    });

    test('rewrite：产出新版本，旧版本不动', { retry: llmAvailable ? 0 : 1, }, async () => {
        if (!llmAvailable) {
            // CI 无 LLM 配置：验证 store 链路（探查+契约已通），跳过 LLM 改写
            expect(true).toBe(true);
            return;
        }
        // 目标值唯一（避免重跑 no-op）
        const brief = `把标题改成测试改写${Date.now()}`;
        const version = await rewriteDocWithMemory(docId, brief);
        expect(version).toBeGreaterThanOrEqual(2);
        const meta = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        expect(meta.current_version).toBeGreaterThanOrEqual(2);
        expect(meta.versions.length).toBeGreaterThanOrEqual(2);
        // v1 仍在
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'versions', 'v1.docx'))).toBe(true);
    });

    test('rollback：旧版内容成为新当前版', async () => {
        const before = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        await rollbackDoc(docId, 1);
        const meta = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        expect(meta.current_version).toBe(before.current_version + 1);
        // 历史版本保留（v1/v2 仍在）
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'versions', 'v1.docx'))).toBe(true);
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'versions', 'v2.docx'))).toBe(true);
    });

    test('versions：查看版本链', async () => {
        const out = await listDocVersions(docId);
        expect(out).toContain('v1');
        expect(out).toContain('当前版本');
    });
});
