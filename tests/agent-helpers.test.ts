/**
 * agent-helpers.ts 单元测试
 * 覆盖 extractJson / extractFilename / formatSize 纯函数
 */
import { describe, test, expect } from 'vitest';
import { extractJson, extractFilename, formatSize } from '../src/utils/agent-helpers';

describe('agent-helpers > extractJson', () => {
    test('应该优先提取 ```json 代码块内容', () => {
        const text = '前缀\n```json\n{"a":1,"b":"x"}\n```\n后缀';
        expect(extractJson(text)).toBe('{"a":1,"b":"x"}');
    });

    test('应该 trim 代码块内容', () => {
        const text = '```json\n   {"k":2}   \n```';
        expect(extractJson(text)).toBe('{"k":2}');
    });

    test('无代码块时应该退化为首个 { 到末尾 }', () => {
        const text = '说明文字 {"nested":{"v":1}} 结束';
        expect(extractJson(text)).toBe('{"nested":{"v":1}}');
    });

    test('应该处理多行 JSON 文本', () => {
        const text = '响应：{\n  "sheets": [\n    {"name": "S"}\n  ]\n}';
        const result = extractJson(text);
        expect(result).toContain('"sheets"');
        expect(result).toContain('"name": "S"');
    });

    test('无任何 JSON 结构时应返回 null', () => {
        expect(extractJson('纯文本无 JSON')).toBeNull();
    });

    test('只有 { 无 } 时应返回 null', () => {
        expect(extractJson('只有 { 开头')).toBeNull();
    });

    test('json 代码块优先于裸花括号', () => {
        const text = '{"outer":"ignored"} ```json {"inner":true} ```';
        expect(extractJson(text)).toBe('{"inner":true}');
    });
});

describe('agent-helpers > extractFilename', () => {
    test('应该提取带指定扩展名的引号内文件名', () => {
        expect(extractFilename('请修改 "报表.xlsx" 文件', 'xlsx?', 'xlsx')).toBe('报表.xlsx');
    });

    test('extPattern 应支持 ppt/pptx 这类可选字符', () => {
        expect(extractFilename('打开 "演示.pptx"', 'pptx?', 'pptx')).toBe('演示.pptx');
        expect(extractFilename('打开 "演示.ppt"', 'pptx?', 'pptx')).toBe('演示.ppt');
    });

    test('匹配应大小写不敏感', () => {
        expect(extractFilename('修改 "DATA.XLSX"', 'xlsx?', 'xlsx')).toBe('DATA.XLSX');
    });

    test('无扩展名匹配时应给引号内容补默认扩展名', () => {
        expect(extractFilename('处理 "我的文件"', 'xlsx?', 'xlsx')).toBe('我的文件.xlsx');
    });

    test('无任何引号时应返回 defaultName', () => {
        expect(extractFilename('生成一份报表', 'xlsx?', 'xlsx', '默认报表.xlsx')).toBe('默认报表.xlsx');
    });

    test('无引号且无 defaultName 应返回 null', () => {
        expect(extractFilename('生成一份报表', 'xlsx?', 'xlsx')).toBeNull();
    });

    test('带扩展名匹配优先于补扩展名', () => {
        // 引号内已含 .xlsx，应直接返回原值而非再补一层扩展名
        expect(extractFilename('"a.xlsx"', 'xlsx?', 'xlsx')).toBe('a.xlsx');
    });
});

describe('agent-helpers > formatSize', () => {
    test('小于 1KB 应以 B 为单位', () => {
        expect(formatSize(0)).toBe('0B');
        expect(formatSize(512)).toBe('512B');
        expect(formatSize(1023)).toBe('1023B');
    });

    test('1KB 到 1MB 之间应以 KB 为单位并保留 1 位小数', () => {
        expect(formatSize(1024)).toBe('1.0KB');
        expect(formatSize(2048)).toBe('2.0KB');
        expect(formatSize(1536)).toBe('1.5KB');
    });

    test('大于等于 1MB 应以 MB 为单位并保留 1 位小数', () => {
        expect(formatSize(1024 * 1024)).toBe('1.0MB');
        expect(formatSize(1024 * 1024 * 2)).toBe('2.0MB');
        expect(formatSize(1024 * 1024 * 1.5)).toBe('1.5MB');
    });

    test('边界值 1048576 应为 1.0MB 而非 KB', () => {
        expect(formatSize(1048576)).toBe('1.0MB');
    });
});
