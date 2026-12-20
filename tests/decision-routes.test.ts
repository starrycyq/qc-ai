/**
 * decision 工具路由分支测试（mock LLM 输出特定 action → 验证各分支）
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

// vi.hoisted：mock 工厂与测试共享 mockCreate 引用
const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }));
vi.mock('openai', () => ({
    default: class {
        constructor() {}
        chat = { completions: { create: mockCreate } };
    },
}));

import { startApp, cleanupTmp, getDataDir } from './helpers/app';

const { startApp: start } = await import('./helpers/app');

let server: Awaited<ReturnType<typeof startApp>>;

beforeAll(async () => {
    server = await start();
});

afterAll(async () => {
    await server.close();
    cleanupTmp();
});

beforeEach(() => {
    try {
        fs.writeFileSync(path.join(getDataDir(), 'task_memory.json'),
            JSON.stringify({ summaries: [], user_preferences: {}, file_registry: [] }), 'utf-8');
        // decision 的 llmConfig 需要 config.json（提供 apiKey，LLM 已被 mock）
        fs.writeFileSync(path.join(getDataDir(), 'config.json'),
            JSON.stringify({ baseUrl: 'https://mock', apiKey: 'sk-test', model: 'mock-model' }), 'utf-8');
    } catch { /* ignore */ }
});

/** 让 mock LLM 返回指定 decision JSON（decision 期望 {tool, params}） */
function mockDecision(tool: string, params: Record<string, unknown> = {}): void {
    mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ tool, params }) } }],
    });
}

describe('decision 工具路由分支', () => {
    test('doc_upload 找不到文件 → 明确提示', async () => {
        mockDecision('doc_upload', { file_name: '不存在的文件.docx' });
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '上传不存在的文件.docx' }),
        });
        const body = await res.json();
        expect(body.reply).toContain('找不到');
    });

    test('doc_upload 成功留存 → 返回文档已留存', async () => {
        // 造一个真实文件放 output/（decision 在 cwd/output 找）
        const outputDir = path.join(process.cwd(), 'output');
        fs.mkdirSync(outputDir, { recursive: true });
        const filePath = path.join(outputDir, '路由测试.docx');
        if (!fs.existsSync(filePath)) {
            const JSZip = (await import('jszip')).default;
            const zip = new JSZip();
            zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
            zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
            zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>路由测试</w:t></w:r></w:p></w:body></w:document>');
            fs.writeFileSync(filePath, await zip.generateAsync({ type: 'nodebuffer' }));
        }
        mockDecision('doc_upload', { file_name: '路由测试.docx' });
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '上传路由测试.docx' }),
        });
        const body = await res.json();
        expect(body.reply).toContain('留存');
    });

    test('doc_rewrite 文档不存在 → 兜底提示', async () => {
        mockDecision('doc_rewrite', { doc_id: 'doc-not-exist', brief: '改标题' });
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '改写文档' }),
        });
        const body = await res.json();
        // rewriteDocWithMemory 抛错（文档不存在）→ 兜底
        expect(body.reply).toBeTruthy();
    });

    test('doc_rollback 版本 NaN → 兜底提示', async () => {
        mockDecision('doc_rollback', { doc_id: 'doc-x', version: 'abc' });
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '回滚' }),
        });
        const body = await res.json();
        expect(body.reply).toBeTruthy();
    });

    test('chat 纯对话 → 回复用户', async () => {
        mockDecision('chat', {});
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '你好' }),
        });
        const body = await res.json();
        expect(body.reply).toBeTruthy();
    });
});

describe('decision > LLM 输出异常兜底', () => {
    test('LLM 返回非 JSON 文本 → 兜底回复', async () => {
        mockCreate.mockResolvedValue({
            choices: [{ message: { content: '我不是 JSON，我是一段普通对话' } }],
        });
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '随便聊聊' }),
        });
        const body = await res.json();
        expect(body.reply).toContain('抱歉');
    });

    test('LLM 返回畸形 JSON → 兜底回复', async () => {
        mockCreate.mockResolvedValue({
            choices: [{ message: { content: '{"tool": "doc_upload", "params": ' } }], // 截断的 JSON
        });
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '上传文件' }),
        });
        const body = await res.json();
        expect(body.reply).toContain('抱歉');
    });

    test('LLM 返回空内容 → 兜底回复', async () => {
        mockCreate.mockResolvedValue({
            choices: [{ message: { content: '' } }],
        });
        const res = await fetch(`${server.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: '你好' }),
        });
        const body = await res.json();
        expect(body.reply).toContain('抱歉');
    });
});
