import { describe, test, expect } from 'vitest';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { validateFilePath, isValidExtension, maskSensitiveData, DANGEROUS_PATTERNS } from '../src/utils/security';

describe('security > validateFilePath', () => {
    // 平台无关的临时基目录，避免硬编码 /tmp/test（Windows 上不存在）
    const BASE_DIR = path.join(os.tmpdir(), 'myapi-security-test');
    fs.mkdirSync(BASE_DIR, { recursive: true });

    test('应该允许有效的文件名', () => {
        const result = validateFilePath('test.txt', BASE_DIR);
        expect(result.valid).toBe(true);
        expect(result.basename).toBe('test.txt');
    });

    test('应该拒绝路径遍历攻击', () => {
        const result = validateFilePath('../../etc/passwd', BASE_DIR);
        // 即使清理了特殊字符，路径遍历仍应被检测
        expect(result.valid).toBe(false);
        expect(result.error).toContain('path traversal');
    });

    test('应该拒绝空文件名', () => {
        const result = validateFilePath('', BASE_DIR);
        expect(result.valid).toBe(false);
    });

    test('应该清理特殊字符', () => {
        const result = validateFilePath('test<script>.txt', BASE_DIR);
        expect(result.valid).toBe(true);
        expect(result.basename).toBe('testscript.txt');
    });

    test('应该处理相对路径', () => {
        const result = validateFilePath('test/file.txt', BASE_DIR);
        expect(result.valid).toBe(true);
    });

    test('应该拒绝子目录遍历逃逸 a/../../b', () => {
        // a/../../b 规范化后逃逸到 baseDir 的父目录，必须被 path.relative 检测
        const result = validateFilePath('a/../../b', BASE_DIR);
        expect(result.valid).toBe(false);
        expect(result.error).toContain('path traversal');
    });

    test('应该拒绝深层子目录遍历 a/../../../etc/passwd', () => {
        const result = validateFilePath('a/../../../etc/passwd', BASE_DIR);
        expect(result.valid).toBe(false);
        expect(result.error).toContain('path traversal');
    });

    test('应该允许子目录内合法回退 a/../b（不逃逸出 baseDir）', () => {
        // a/../b 规范化后仍位于 baseDir 内，不应误报为遍历
        const result = validateFilePath('a/../b', BASE_DIR);
        expect(result.valid).toBe(true);
    });

    test('应该拒绝 Unicode 转义构造的遍历（\\u002e 解析为 .）', () => {
        // \u002e 是 . 的 Unicode 转义，JS 解析后等价于 ../../etc/passwd
        const malicious = '\u002e\u002e/\u002e\u002e/etc/passwd';
        expect(malicious).toBe('../../etc/passwd'); // 确认 JS 已将其解析为遍历序列
        const result = validateFilePath(malicious, BASE_DIR);
        expect(result.valid).toBe(false);
        expect(result.error).toContain('path traversal');
    });

    test('应该正确处理全角点（不构成遍历，不应误报）', () => {
        // 全角点 U+FF0E 不是 ASCII 点，path 不视为遍历，应被允许
        const result = validateFilePath('．．/etc/passwd', BASE_DIR);
        expect(result.valid).toBe(true);
    });
});

describe('security > isValidExtension', () => {
    test('应该允许 Excel 文件', () => {
        expect(isValidExtension('.xlsx')).toBe(true);
        expect(isValidExtension('.xls')).toBe(true);
        expect(isValidExtension('.csv')).toBe(true);
    });

    test('应该允许 PDF 文件', () => {
        expect(isValidExtension('.pdf')).toBe(true);
    });

    test('应该允许图片文件', () => {
        expect(isValidExtension('.png')).toBe(true);
        expect(isValidExtension('.jpg')).toBe(true);
        expect(isValidExtension('.jpeg')).toBe(true);
        expect(isValidExtension('.gif')).toBe(true);
        expect(isValidExtension('.webp')).toBe(true);
        expect(isValidExtension('.svg')).toBe(true);
    });

    test('应该允许压缩文件', () => {
        expect(isValidExtension('.zip')).toBe(true);
    });

    test('应该拒绝可执行文件', () => {
        expect(isValidExtension('.exe')).toBe(false);
        expect(isValidExtension('.sh')).toBe(false);
        expect(isValidExtension('.bat')).toBe(false);
        expect(isValidExtension('.cmd')).toBe(false);
    });

    test('应该拒绝脚本文件', () => {
        expect(isValidExtension('.js')).toBe(false);
        expect(isValidExtension('.ts')).toBe(false);
        expect(isValidExtension('.py')).toBe(false);
    });
});

describe('security > maskSensitiveData', () => {
    test('应该脱敏 apiKey', () => {
        const data = { apiKey: 'sk-12345678901234567890' };
        const masked = maskSensitiveData(data);
        expect(masked.apiKey).toContain('****');
        expect(masked.apiKey).not.toBe(data.apiKey);
    });

    test('应该脱敏 password', () => {
        const data = { password: 'secret123' };
        const masked = maskSensitiveData(data);
        // 长度 > 8 的字符串显示前4位 + **** + 后4位
        expect(masked.password).toContain('****');
        expect(masked.password).not.toBe(data.password);
    });

    test('应该脱敏 token', () => {
        const data = { token: 'abc123def456' };
        const masked = maskSensitiveData(data);
        expect(masked.token).toContain('****');
    });

    test('应该脱敏嵌套对象', () => {
        const data = {
            user: {
                name: 'test',
                credentials: {
                    apiKey: 'sk-12345678901234567890',
                }
            }
        };
        const masked = maskSensitiveData(data) as { user: { name: string; credentials: { apiKey: string } } };
        expect(masked.user.name).toBe('test');
        expect(masked.user.credentials.apiKey).toContain('****');
    });

    test('应该保留非敏感数据', () => {
        const data = { name: 'test', count: 42, active: true };
        const masked = maskSensitiveData(data);
        expect(masked.name).toBe('test');
        expect(masked.count).toBe(42);
        expect(masked.active).toBe(true);
    });

    test('应该处理空值', () => {
        const data = { value: null, undefined: undefined };
        const masked = maskSensitiveData(data);
        expect(masked.value).toBeNull();
    });

    test('应该处理短字符串不脱敏', () => {
        const data = { key: 'abc' };
        const masked = maskSensitiveData(data);
        expect(masked.key).toBe('****');
    });
});

describe('security > DANGEROUS_PATTERNS', () => {
    test('应该包含 eval 检测', () => {
        const evalPattern = DANGEROUS_PATTERNS.find(p => p.name === 'eval()');
        expect(evalPattern).toBeDefined();
        expect(evalPattern!.pattern.test('eval("code")')).toBe(true);
        expect(evalPattern!.pattern.test('eval ("code")')).toBe(true);
    });

    test('应该包含 child_process 检测', () => {
        const cpPattern = DANGEROUS_PATTERNS.find(p => p.name === 'child_process');
        expect(cpPattern).toBeDefined();
        expect(cpPattern!.pattern.test("require('child_process')")).toBe(true);
        expect(cpPattern!.pattern.test('require("child_process")')).toBe(true);
    });

    test('应该包含 process.exit 检测', () => {
        const exitPattern = DANGEROUS_PATTERNS.find(p => p.name === 'process.exit');
        expect(exitPattern).toBeDefined();
        expect(exitPattern!.pattern.test('process.exit(1)')).toBe(true);
    });

    test('应该包含 prototype pollution 检测', () => {
        const protoPattern = DANGEROUS_PATTERNS.find(p => p.name === 'prototype pollution');
        expect(protoPattern).toBeDefined();
        expect(protoPattern!.pattern.test('__proto__')).toBe(true);
    });

    test('应该不误报正常代码', () => {
        const evalPattern = DANGEROUS_PATTERNS.find(p => p.name === 'eval()');
        expect(evalPattern!.pattern.test('evaluation')).toBe(false);
        expect(evalPattern!.pattern.test('evalValue')).toBe(false);
    });
});
