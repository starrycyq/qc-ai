import { describe, test, expect } from 'vitest';
import { parseIdentifiers, buildIntent } from '../src/utils/identifier';

describe('identifier > parseIdentifiers 代码块解析', () => {
    test('应该解析 backend 代码块', () => {
        const text = '<backend>const x = 1;</backend>';
        const result = parseIdentifiers(text);
        expect(result.codeBlocks).toHaveLength(1);
        expect(result.codeBlocks[0].type).toBe('backend');
        expect(result.codeBlocks[0].code).toBe('const x = 1;');
        expect(result.hasExecutableCode).toBe(true);
        expect(result.stopReason).toBe('backend');
    });

    test('应该解析多个代码块', () => {
        const text = '<backend>code1</backend>\n<frontend>code2</frontend>';
        const result = parseIdentifiers(text);
        expect(result.codeBlocks).toHaveLength(2);
        expect(result.codeBlocks[0].type).toBe('backend');
        expect(result.codeBlocks[1].type).toBe('frontend');
    });

    test('应该按优先级排序代码块', () => {
        const text = '<patch>p</patch>\n<frontend>f</frontend>\n<backend>b</backend>';
        const result = parseIdentifiers(text);
        expect(result.codeBlocks[0].type).toBe('backend');
        expect(result.codeBlocks[1].type).toBe('frontend');
        expect(result.codeBlocks[2].type).toBe('patch');
    });

    test('应该处理无代码块的文本', () => {
        const result = parseIdentifiers('普通文本没有代码块');
        expect(result.codeBlocks).toHaveLength(0);
        expect(result.hasExecutableCode).toBe(false);
    });
});

describe('identifier > parseIdentifiers 意图解析', () => {
    test('应该解析带参数的意图', () => {
        const text = '<intent action="create_file" format="excel" confidence="0.95"><task>生成报表</task></intent>';
        const result = parseIdentifiers(text);
        expect(result.intent).toBeDefined();
        expect(result.intent!.action).toBe('create_file');
        expect(result.intent!.format).toBe('excel');
        expect(result.intent!.confidence).toBe(0.95);
        expect(result.intent!.params.task).toBe('生成报表');
    });

    test('应该解析自闭合意图', () => {
        const text = '<intent action="chat" confidence="0.9" />';
        const result = parseIdentifiers(text);
        expect(result.intent).toBeDefined();
        expect(result.intent!.action).toBe('chat');
        expect(result.intent!.confidence).toBe(0.9);
    });
});

describe('identifier > buildIntent', () => {
    test('应该构建意图标识符字符串', () => {
        const result = buildIntent('create_file', { task: '生成报表' }, 'excel', 0.95);
        expect(result).toContain('action="create_file"');
        expect(result).toContain('format="excel"');
        expect(result).toContain('confidence="0.95"');
        expect(result).toContain('生成报表');
    });

    test('应该处理无 format 的意图', () => {
        const result = buildIntent('chat', { task: '你好' }, undefined, 0.9);
        expect(result).toContain('action="chat"');
        expect(result).not.toContain('format=');
    });
});