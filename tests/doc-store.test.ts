import { describe, test, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
const py = promisify(execFile);

const TEMP = path.join(process.cwd(), '.temp');
const DOC_STORE = path.join(process.cwd(), 'scripts', 'doc-store.py');
const DOCS_DIR = path.join(process.cwd(), 'user-docs');
const MEM_PATH = path.join(process.cwd(), 'data', 'task_memory.json');

// 测试用临时 docx
const TEST_DOCX = path.join(TEMP, 'test-doc-store.docx');

function makeTestDocx(): void {
    // 用 python-docx 造测试文档
    execFile('py', ['-3.10', '-c', `
from docx import Document
doc = Document()
doc.add_heading('测试标题', level=1)
doc.add_paragraph('测试正文内容')
doc.save(r'${TEST_DOCX.replace(/\\/g, '\\\\')}')
`], () => {});
}

describe('doc-store > 版本化存储', () => {
    const docId = 'doc-vitest-store';

    beforeAll(() => {
        makeTestDocx();
        // 清空注册表
        fs.writeFileSync(MEM_PATH, JSON.stringify({ summaries: [], user_preferences: {}, file_registry: [] }), 'utf-8');
    });

    test('store：留存原件 + v1 + 契约', async () => {
        const { stdout } = await py('py', ['-3.10', DOC_STORE, 'store', TEST_DOCX, docId]);
        expect(stdout).toContain('已留存');
        const meta = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        expect(meta.current_version).toBe(1);
        expect(meta.versions.length).toBe(1);
        // 原件只读
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'original.docx'))).toBe(true);
        // 契约
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'contract.json'))).toBe(true);
    });

    test('rewrite：产出新版本，旧版本不动', async () => {
        const briefPath = path.join(TEMP, 'vitest-brief.txt');
        // 目标值唯一（避免重跑 no-op）
        fs.writeFileSync(briefPath, `把标题改成测试改写${Date.now()}`, 'utf-8');
        const { stdout } = await py('py', ['-3.10', DOC_STORE, 'rewrite', docId, briefPath]);
        expect(stdout).toContain('已生成');
        const meta = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        expect(meta.current_version).toBeGreaterThanOrEqual(2);
        expect(meta.versions.length).toBeGreaterThanOrEqual(2);
        // v1 仍在
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'versions', 'v1.docx'))).toBe(true);
    });

    test('rollback：旧版内容成为新当前版', async () => {
        const before = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        const { stdout } = await py('py', ['-3.10', DOC_STORE, 'rollback', docId, '1']);
        expect(stdout).toContain('已回滚');
        const meta = JSON.parse(fs.readFileSync(path.join(DOCS_DIR, docId, 'meta.json'), 'utf-8'));
        expect(meta.current_version).toBe(before.current_version + 1);
        // 历史版本保留（v1/v2 仍在）
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'versions', 'v1.docx'))).toBe(true);
        expect(fs.existsSync(path.join(DOCS_DIR, docId, 'versions', 'v2.docx'))).toBe(true);
    });

    test('versions：查看版本链', async () => {
        const { stdout } = await py('py', ['-3.10', DOC_STORE, 'versions', docId]);
        expect(stdout).toContain('v1');
        expect(stdout).toContain('当前版本');
    });
});
