/**
 * config /test 路由测试（Node.js openai SDK 路径，mock openai）
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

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
        fs.writeFileSync(path.join(getDataDir(), 'config.json'), '{}', 'utf-8');
    } catch { /* ignore */ }
});

describe('config /test 路由', () => {
    test('有效配置 → success（openai SDK 路径）', async () => {
        mockCreate.mockResolvedValue({
            choices: [{ message: { content: 'ok' } }],
        });
        const res = await fetch(`${server.baseUrl}/api/config/test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey: 'sk-test', baseUrl: 'https://api.example.com/v1', model: 'test-model' }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.success).toBe(true);
        expect(body.message).toContain('test-model');
    });

    test('API 调用失败 → 400 + 错误信息', async () => {
        mockCreate.mockRejectedValue(new Error('API down'));
        const res = await fetch(`${server.baseUrl}/api/config/test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey: 'sk-test', baseUrl: 'https://api.example.com/v1' }),
        });
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.success).toBe(false);
        expect(body.message).toContain('API down');
    });

    test('缺少 apiKey/baseUrl → 400', async () => {
        const res = await fetch(`${server.baseUrl}/api/config/test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey: '' }),
        });
        expect(res.status).toBe(400);
    });
});
