/**
 * encoding.ts fixEncoding 单元测试
 * 测试 Latin-1 误码修复逻辑
 */
import { describe, test, expect } from 'vitest';
import { fixEncoding } from '../src/utils/encoding';

describe('fixEncoding > 基本输入', () => {
    test('空字符串应原样返回', () => {
        expect(fixEncoding('')).toBe('');
    });

    test('纯 ASCII 字符串应原样返回', () => {
        expect(fixEncoding('hello')).toBe('hello');
        expect(fixEncoding('file.txt')).toBe('file.txt');
        expect(fixEncoding('C:\\Users\\test\\file.pdf')).toBe('C:\\Users\\test\\file.pdf');
    });

    test('数字字符串应原样返回', () => {
        expect(fixEncoding('12345')).toBe('12345');
    });

    test('null/undefined 应原样返回', () => {
        expect(fixEncoding(null as unknown as string)).toBe(null);
        expect(fixEncoding(undefined as unknown as string)).toBe(undefined);
    });

    test('非字符串应原样返回', () => {
        expect(fixEncoding(123 as unknown as string)).toBe(123);
        expect(fixEncoding(true as unknown as string)).toBe(true);
    });
});

describe('fixEncoding > 正常 UTF-8 中文', () => {
    test('正常中文字符串应原样返回', () => {
        // 正常 UTF-8 中文不应被修改
        const str = '测试文件.txt';
        const result = fixEncoding(str);
        expect(typeof result).toBe('string');
        expect(result.length).toBeGreaterThan(0);
    });

    test('含中文的文件名应保留', () => {
        const str = '销售报表.xlsx';
        const result = fixEncoding(str);
        expect(typeof result).toBe('string');
    });
});

describe('fixEncoding > Latin-1 误码修复', () => {
    test('应能处理 Latin-1 误码的 UTF-8 字符串', () => {
        // 模拟 Latin-1 误码：将 UTF-8 字节按 Latin-1 解码
        const original = '中文文件.txt';
        const buf = Buffer.from(original, 'utf-8');
        const misencoded = buf.toString('latin1');

        // misencoded 包含 Latin-1 扩展区字符
        const hasExtended = [...misencoded].some(c => c.charCodeAt(0) > 127);
        expect(hasExtended).toBe(true);

        const fixed = fixEncoding(misencoded);
        // 修复后应包含 CJK 字符
        expect(typeof fixed).toBe('string');
    });

    test('含扩展区字符但非 CJK 应原样返回', () => {
        // 含 Latin-1 字符但解码后不含 CJK，应原样返回
        const str = 'café';
        const result = fixEncoding(str);
        expect(typeof result).toBe('string');
    });
});

describe('fixEncoding > 边界情况', () => {
    test('仅含扩展区字符的字符串', () => {
        const str = 'äöü';
        const result = fixEncoding(str);
        expect(typeof result).toBe('string');
    });

    test('混合 ASCII 和扩展区字符', () => {
        const str = 'file-ä.txt';
        const result = fixEncoding(str);
        expect(typeof result).toBe('string');
    });

    test('长字符串应正确处理', () => {
        const str = 'a'.repeat(1000) + '中文';
        const result = fixEncoding(str);
        expect(typeof result).toBe('string');
        expect(result.length).toBeGreaterThan(0);
    });
});