import { describe, test, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

import { docListContext, memoryFactsContext, docExt } from '../src/agents/decision';

describe('decision-agent > 文档清单上下文', () => {
    const MEM_PATH = path.join(process.cwd(), 'data', 'task_memory.json');

    beforeEach(() => {
        const docs = [
            { doc_id: 'doc-test-1', name: '季度汇报.pptx', description: '季度汇报文档', path: 'user-docs/doc-test-1' },
            { doc_id: 'doc-test-2', name: '产品方案.docx', description: '产品方案文档', path: 'user-docs/doc-test-2' },
            { doc_id: 'doc-test-3', name: '进度表.xlsx', description: '项目进度表', path: 'user-docs/doc-test-3' },
        ];
        fs.writeFileSync(MEM_PATH, JSON.stringify({ summaries: [], user_preferences: {}, file_registry: docs }), 'utf-8');
    });

    test('文档清单应列出所有文档带类型标签', () => {
        const ctx = docListContext();
        expect(ctx).toContain('doc-test-1');
        expect(ctx).toContain('doc-test-2');
        expect(ctx).toContain('doc-test-3');
        expect(ctx).toContain('PPT 文件');
        expect(ctx).toContain('Word 文档');
        expect(ctx).toContain('Excel 表格');
    });

    test('文档清单空时应提示无文档', () => {
        fs.writeFileSync(MEM_PATH, JSON.stringify({ summaries: [], user_preferences: {}, file_registry: [] }), 'utf-8');
        const ctx = docListContext();
        expect(ctx).toContain('没有留存文档');
    });

    test('记忆事实应列出记住的内容', () => {
        fs.writeFileSync(MEM_PATH, JSON.stringify({
            summaries: [{ intent: '记住', description: '这个文档叫季度汇报' }],
            user_preferences: {},
            file_registry: [],
        }), 'utf-8');
        const facts = memoryFactsContext();
        expect(facts).toContain('季度汇报');
    });
});

describe('decision-agent > 文档扩展名推断', () => {
    const MEM_PATH = path.join(process.cwd(), 'data', 'task_memory.json');

    beforeEach(() => {
        fs.writeFileSync(MEM_PATH, JSON.stringify({
            summaries: [],
            user_preferences: {},
            file_registry: [
                { doc_id: 'doc-pptx', name: 'test.pptx' },
                { doc_id: 'doc-docx', name: 'test.docx' },
                { doc_id: 'doc-xlsx', name: 'test.xlsx' },
                { doc_id: 'doc-pdf', name: 'test.pdf' },
            ],
        }), 'utf-8');
    });

    test('pptx 文件应返回 pptx', () => {
        expect(docExt('doc-pptx')).toBe('pptx');
    });

    test('docx 文件应返回 docx', () => {
        expect(docExt('doc-docx')).toBe('docx');
    });

    test('xlsx 文件应返回 xlsx', () => {
        expect(docExt('doc-xlsx')).toBe('xlsx');
    });

    test('pdf 文件应返回 pdf', () => {
        expect(docExt('doc-pdf')).toBe('pdf');
    });
});
