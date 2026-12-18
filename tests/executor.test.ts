import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { validateFilePath, cleanOutputDir, setProgressCallback, executeBackendCode } from '../src/utils/executor';
import fs from 'fs';
import path from 'path';

const OUTPUT_DIR = path.join(process.cwd(), 'output');

beforeAll(async () => {
    if (!fs.existsSync(OUTPUT_DIR)) {
        fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    }
});

afterAll(async () => {
    await cleanOutputDir();
});

describe('executor > validateFilePath', () => {
    test('应该允许 output 目录内的路径', () => {
        const allowedFile = path.join('output', 'test.txt');
        expect(validateFilePath(allowedFile)).toBe(true);
        const subdirFile = path.join('output', 'subdir', 'file.xlsx');
        expect(validateFilePath(subdirFile)).toBe(true);
    });

    test('应该拒绝目录遍历攻击', () => {
        expect(validateFilePath('../../../etc/passwd')).toBe(false);
        expect(validateFilePath('..\\..\\windows\\system32')).toBe(false);
    });

    test('应该拒绝空路径', () => {
        expect(validateFilePath('')).toBe(false);
    });

    test('应该拒绝含特殊字符的路径', () => {
        expect(validateFilePath('<script>')).toBe(false);
        expect(validateFilePath('file|name')).toBe(false);
    });

    test('应该拒绝绝对路径', () => {
        expect(validateFilePath('/etc/passwd')).toBe(false);
        expect(validateFilePath('C:\\Windows\\System32')).toBe(false);
    });
});

describe('executor > setProgressCallback', () => {
    test('应该正确设置进度回调', () => {
        const callback = (progress: { step: number; total: number; message: string; percent: number }) => {
            void progress;
        };
        setProgressCallback('test-id', callback);
        setProgressCallback('test-id', null);
    });

    test('传 null 应该删除回调', () => {
        setProgressCallback('test-id-2', () => { });
        setProgressCallback('test-id-2', null);
    });
});

describe('executor > cleanOutputDir', () => {
    test('应该成功清理 output 目录', async () => {
        const testFile = path.join(OUTPUT_DIR, 'test-clean.txt');
        fs.writeFileSync(testFile, 'test');
        expect(fs.existsSync(testFile)).toBe(true);

        const result = await cleanOutputDir();
        expect(result.success).toBe(true);
        expect(fs.existsSync(testFile)).toBe(false);
    });

    test('目录不存在时也应该成功', async () => {
        const result = await cleanOutputDir();
        expect(result.success).toBe(true);
    });
});

describe('executor > executeBackendCode', () => {
    test('应该执行简单代码', async () => {
        const result = await executeBackendCode('console.log("hello"); return 1 + 1;');
        expect(result.success).toBe(true);
        expect(result.result).toBe(2);
        expect(result.logs.length).toBeGreaterThan(0);
        expect(result.logs[0].message).toBe('hello');
    });

    test('应该捕获执行错误', async () => {
        const result = await executeBackendCode('throw new Error("test error");');
        expect(result.success).toBe(false);
        expect(result.error).toContain('test error');
    });

    test('应该检测危险模式 - eval', async () => {
        const result = await executeBackendCode('eval("console.log(1)");');
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该检测危险模式 - child_process', async () => {
        const result = await executeBackendCode("require('child_process').exec('ls');");
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该检测危险模式 - process.exit', async () => {
        const result = await executeBackendCode('process.exit(1);');
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该检测危险模式 - new Function', async () => {
        const result = await executeBackendCode('new Function("return 1")();');
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该检测危险模式 - dynamic import', async () => {
        const result = await executeBackendCode('import("fs").then(() => {});');
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该拒绝未授权模块', async () => {
        const result = await executeBackendCode("const cp = require('os');");
        expect(result.success).toBe(false);
        expect(result.error).toContain('不在白名单中');
    });

    test('应该允许授权模块', async () => {
        const result = await executeBackendCode("const dayjs = require('dayjs'); return dayjs().format('YYYY');");
        expect(result.success).toBe(true);
        expect(typeof result.result).toBe('string');
    });

    test('应该处理代码长度超限', async () => {
        const longCode = 'a'.repeat(200000);
        const result = await executeBackendCode(longCode);
        expect(result.success).toBe(false);
        expect(result.error).toContain('代码长度超过限制');
    });

    test('应该支持 console.log', async () => {
        const result = await executeBackendCode('console.log("test log"); console.warn("test warn"); console.error("test error");');
        expect(result.success).toBe(true);
        expect(result.logs.length).toBe(3);
        expect(result.logs[0].type).toBe('log');
        expect(result.logs[1].type).toBe('warn');
        expect(result.logs[2].type).toBe('error');
    });

    test('应该生成执行历史记录', async () => {
        const result = await executeBackendCode('return "history test";');
        expect(result.success).toBe(true);
        expect(result.executionId).toBeDefined();
        expect(result.duration).toBeGreaterThanOrEqual(0);
    });

    test('应该检测危险模式 - child_process 双引号', async () => {
        // 现有测试使用单引号，此处验证双引号变体同样被 DANGEROUS_PATTERNS 捕获
        const result = await executeBackendCode('require("child_process").exec("ls");');
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该检测危险模式 - Unicode 转义 child_process（解析后命中正则）', async () => {
        // \u005f 是 _ 的 Unicode 转义；JS 解析后字符串为 require("child_process")
        // DANGEROUS_PATTERNS 的正则 /child_process/i 在解析后的代码上命中
        const code = 'require("child\u005fprocess").exec("ls");';
        expect(code).toBe('require("child_process").exec("ls");'); // 确认解析后还原
        const result = await executeBackendCode(code);
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该拒绝 Unicode 转义绕过尝试（字面反斜杠不还原）', async () => {
        // 攻击者在源码中写入字面 \u005f 试图绕过正则：
        // DANGEROUS_PATTERNS 不匹配字面 "child\u005fprocess"，
        // 但模块提取得到 "child\u005fprocess"（字面），不在白名单 → 仍被拒绝
        const code = 'require("child\\u005fprocess").exec("ls");';
        expect(code).toContain('\\u005f'); // 确认含字面反斜杠，未被解析
        const result = await executeBackendCode(code);
        expect(result.success).toBe(false);
        expect(result.error).toContain('不在白名单中');
    });

    test('应该检测危险模式 - __proto__ 污染执行', async () => {
        // 实际执行原型污染赋值，DANGEROUS_PATTERNS /__proto__/i 命中
        const result = await executeBackendCode('const obj = {}; obj.__proto__.polluted = true; return obj.polluted;');
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });

    test('应该检测危险模式 - __proto__ 直接赋值污染', async () => {
        const result = await executeBackendCode('({}).__proto__ = { polluted: true };');
        expect(result.success).toBe(false);
        expect(result.error).toContain('危险操作');
    });
});
