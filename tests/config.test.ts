/**
 * P3-4: config.ts parseEnvInt 单元测试
 * 测试各种输入：有效、无效、超出范围、空
 */
import { describe, test, expect } from 'vitest';
import { parseEnvInt, config } from '../src/config';

describe('parseEnvInt > 有效输入', () => {
    test('应正确解析数字字符串', () => {
        expect(parseEnvInt('0', 100)).toBe(0);
        expect(parseEnvInt('1', 100)).toBe(1);
        expect(parseEnvInt('42', 100)).toBe(42);
        expect(parseEnvInt('3000', 100)).toBe(3000);
        expect(parseEnvInt('65535', 100)).toBe(65535);
    });

    test('应正确解析大数字', () => {
        expect(parseEnvInt('1000000', 100)).toBe(1000000);
        expect(parseEnvInt('99999999', 100)).toBe(99999999);
    });
});

describe('parseEnvInt > 无效输入', () => {
    test('非数字字符串应返回默认值', () => {
        expect(parseEnvInt('abc', 100)).toBe(100);
        expect(parseEnvInt('hello', 50)).toBe(50);
        expect(parseEnvInt('12abc', 100)).toBe(100);
    });

    test('负数应返回默认值（正则只允许数字）', () => {
        expect(parseEnvInt('-1', 100)).toBe(100);
        expect(parseEnvInt('-100', 50)).toBe(50);
    });

    test('浮点数应返回默认值（正则只允许整数）', () => {
        expect(parseEnvInt('3.14', 100)).toBe(100);
        expect(parseEnvInt('1.5', 50)).toBe(50);
    });

    test('含空格的字符串应返回默认值', () => {
        expect(parseEnvInt(' 100', 50)).toBe(50);
        expect(parseEnvInt('100 ', 50)).toBe(50);
        expect(parseEnvInt('1 0 0', 50)).toBe(50);
    });

    test('十六进制格式应返回默认值', () => {
        expect(parseEnvInt('0x10', 100)).toBe(100);
        expect(parseEnvInt('0xff', 100)).toBe(100);
    });

    test('科学计数法应返回默认值', () => {
        expect(parseEnvInt('1e3', 100)).toBe(100);
        expect(parseEnvInt('1E5', 100)).toBe(100);
    });
});

describe('parseEnvInt > 空输入', () => {
    test('undefined 应返回默认值', () => {
        expect(parseEnvInt(undefined, 100)).toBe(100);
        expect(parseEnvInt(undefined, 42)).toBe(42);
    });

    test('空字符串应返回默认值', () => {
        expect(parseEnvInt('', 100)).toBe(100);
        expect(parseEnvInt('', 7)).toBe(7);
    });
});

describe('parseEnvInt > 范围限制 (min)', () => {
    test('小于 min 应返回 min', () => {
        expect(parseEnvInt('0', 100, 1)).toBe(1);
        expect(parseEnvInt('5', 100, 10)).toBe(10);
        expect(parseEnvInt('99', 100, 100)).toBe(100);
    });

    test('等于 min 应返回 min', () => {
        expect(parseEnvInt('10', 100, 10)).toBe(10);
        expect(parseEnvInt('1', 100, 1)).toBe(1);
    });

    test('大于 min 应返回实际值', () => {
        expect(parseEnvInt('15', 100, 10)).toBe(15);
        expect(parseEnvInt('200', 100, 10)).toBe(200);
    });
});

describe('parseEnvInt > 范围限制 (max)', () => {
    test('大于 max 应返回 max', () => {
        expect(parseEnvInt('200', 100, undefined, 150)).toBe(150);
        expect(parseEnvInt('10000', 100, undefined, 1000)).toBe(1000);
    });

    test('等于 max 应返回 max', () => {
        expect(parseEnvInt('150', 100, undefined, 150)).toBe(150);
        expect(parseEnvInt('1000', 100, undefined, 1000)).toBe(1000);
    });

    test('小于 max 应返回实际值', () => {
        expect(parseEnvInt('100', 100, undefined, 150)).toBe(100);
        expect(parseEnvInt('50', 100, undefined, 150)).toBe(50);
    });
});

describe('parseEnvInt > 范围限制 (min 和 max)', () => {
    test('小于 min 应返回 min', () => {
        expect(parseEnvInt('0', 100, 10, 1000)).toBe(10);
        expect(parseEnvInt('5', 100, 10, 1000)).toBe(10);
    });

    test('大于 max 应返回 max', () => {
        expect(parseEnvInt('5000', 100, 10, 1000)).toBe(1000);
        expect(parseEnvInt('99999', 100, 10, 1000)).toBe(1000);
    });

    test('在范围内应返回实际值', () => {
        expect(parseEnvInt('100', 100, 10, 1000)).toBe(100);
        expect(parseEnvInt('500', 100, 10, 1000)).toBe(500);
        expect(parseEnvInt('999', 100, 10, 1000)).toBe(999);
    });

    test('边界值应正确处理', () => {
        expect(parseEnvInt('10', 100, 10, 1000)).toBe(10);
        expect(parseEnvInt('1000', 100, 10, 1000)).toBe(1000);
    });
});

describe('parseEnvInt > 默认值与范围交互', () => {
    test('非数字输入直接返回 defaultValue，不经过 min/max 裁剪', () => {
        // 非数字字符串在正则校验阶段直接返回 defaultValue
        expect(parseEnvInt('abc', 500, 10, 100)).toBe(500);
        expect(parseEnvInt('12x', 500, 10, 100)).toBe(500);
    });

    test('undefined/空字符串使用 defaultValue 解析后再经 min/max 裁剪', () => {
        // undefined / '' 会用 defaultValue 作为解析输入，然后应用 min/max
        expect(parseEnvInt(undefined, 500, 10, 100)).toBe(100); // 500 > max(100) -> 100
        expect(parseEnvInt('', 500, 10, 100)).toBe(100);
        expect(parseEnvInt(undefined, 5, 10, 100)).toBe(10); // 5 < min(10) -> 10
        expect(parseEnvInt('', 50, 10, 100)).toBe(50); // 在范围内
    });
});

describe('config > 配置对象', () => {
    test('应包含服务器配置', () => {
        expect(typeof config.port).toBe('number');
        expect(config.port).toBeGreaterThanOrEqual(1);
        expect(config.port).toBeLessThanOrEqual(65535);
        expect(typeof config.nodeEnv).toBe('string');
        expect(typeof config.logLevel).toBe('string');
    });

    test('应包含速率限制配置', () => {
        expect(typeof config.rateLimit.windowMs).toBe('number');
        expect(config.rateLimit.windowMs).toBeGreaterThan(0);
        expect(typeof config.rateLimit.max).toBe('number');
        expect(config.rateLimit.max).toBeGreaterThanOrEqual(1);
    });

    test('应包含执行速率限制配置', () => {
        expect(typeof config.executeRateLimit.windowMs).toBe('number');
        expect(config.executeRateLimit.windowMs).toBeGreaterThan(0);
        expect(config.executeRateLimit.max).toBeGreaterThanOrEqual(1);
    });

    test('应包含执行配置且在范围内', () => {
        expect(config.execution.timeoutMs).toBeGreaterThanOrEqual(1000);
        expect(config.execution.timeoutMs).toBeLessThanOrEqual(300000);
        expect(config.execution.maxMemoryMb).toBeGreaterThanOrEqual(16);
        expect(config.execution.maxMemoryMb).toBeLessThanOrEqual(1024);
        expect(config.execution.maxCodeLength).toBeGreaterThanOrEqual(1000);
        expect(config.execution.maxCodeLength).toBeLessThanOrEqual(1000000);
    });

    test('应包含聊天配置且在范围内', () => {
        expect(config.chat.maxHistory).toBeGreaterThanOrEqual(10);
        expect(config.chat.maxHistory).toBeLessThanOrEqual(100000);
        expect(config.chat.maxContextMessages).toBeGreaterThanOrEqual(1);
        expect(config.chat.maxContextMessages).toBeLessThanOrEqual(100);
    });

    test('应包含快照配置且在范围内', () => {
        expect(config.snapshot.retentionDays).toBeGreaterThanOrEqual(1);
        expect(config.snapshot.retentionDays).toBeLessThanOrEqual(365);
        expect(config.snapshot.maxSnapshots).toBeGreaterThanOrEqual(10);
        expect(config.snapshot.maxSnapshots).toBeLessThanOrEqual(10000);
    });

    test('应包含路径配置', () => {
        expect(config.paths).toBeDefined();
        expect(typeof config.paths).toBe('object');
    });
});
