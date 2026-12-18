/**
 * logger.ts 单元测试
 * 覆盖 createLogger / httpLogger 中间件
 */
import { describe, test, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-logger-'));
const ORIGINAL_CWD = process.cwd();
process.chdir(TMP_ROOT);

const { createLogger, httpLogger, logger } = await import('../src/utils/logger');

beforeAll(() => {
    fs.mkdirSync(path.join(TMP_ROOT, 'logs'), { recursive: true });
});

afterAll(() => {
    try { process.chdir(ORIGINAL_CWD); } catch { /* ignore */ }
    try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
});

describe('logger > createLogger', () => {
    test('应返回带标准方法的 logger 实例', () => {
        const log = createLogger('test-svc');
        expect(typeof log.info).toBe('function');
        expect(typeof log.warn).toBe('function');
        expect(typeof log.error).toBe('function');
        expect(typeof log.debug).toBe('function');
    });

    test('不同 service 应创建独立 logger', () => {
        const a = createLogger('svc-a');
        const b = createLogger('svc-b');
        expect(a).not.toBe(b);
    });

    test('默认 logger 应可用且不抛错', () => {
        expect(() => logger.info('测试消息', { k: 'v' })).not.toThrow();
        expect(() => logger.error('测试错误')).not.toThrow();
    });
});

describe('logger > httpLogger', () => {
    test('应返回中间件函数并调用 next', () => {
        const middleware = httpLogger('test-http');
        expect(typeof middleware).toBe('function');

        const next = vi.fn();
        const req = {
            method: 'GET',
            url: '/api/test',
            ip: '127.0.0.1',
            get: () => 'test-agent',
        };
        const res = {
            statusCode: 200,
            on: vi.fn(),
        };

        middleware(req as never, res as never, next);
        expect(next).toHaveBeenCalledTimes(1);
        // 应注册 finish 事件回调
        expect(res.on).toHaveBeenCalledWith('finish', expect.any(Function));
    });

    test('finish 回调触发时应记录请求且不抛错', () => {
        const middleware = httpLogger('test-http');
        const next = vi.fn();
        const finishCallbacks: Array<() => void> = [];
        const req = { method: 'POST', url: '/api/x', ip: '127.0.0.1', get: () => undefined };
        const res = { statusCode: 500, on: vi.fn((_event: string, cb: () => void) => finishCallbacks.push(cb)) };

        middleware(req as never, res as never, next);
        // 触发 finish 回调（模拟请求完成）
        expect(() => finishCallbacks.forEach(cb => cb())).not.toThrow();
    });
});
