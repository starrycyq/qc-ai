/**
 * 路由错误分支补充测试
 * 覆盖 parse / execute / chat / network / files 的验证与错误分支（不依赖 LLM）
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { startApp, cleanupTmp } from './helpers/app';
import { initNetworkRoutes } from '../src/routes/network';

let server: Awaited<ReturnType<typeof startApp>>;

beforeAll(async () => {
    server = await startApp();
    // 注入网络路由依赖，使 /api/network 可正常响应
    initNetworkRoutes({
        getCurrentQRUrl: () => 'http://127.0.0.1:3000',
        setCurrentQRUrl: () => { /* noop */ },
        getIpv4Url: () => 'http://127.0.0.1:3000',
        getIpv6Url: () => null,
        getToken: () => 'test-token',
        getPort: () => 3000,
        getRawIpv4: () => '127.0.0.1',
        getRawIpv6: () => null,
    });
});

afterAll(async () => {
    await server.close();
    cleanupTmp();
});

async function fetchJson(pathname: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
    const res = await fetch(`${server.baseUrl}${pathname}`, init);
    const text = await res.text();
    let body: unknown = text;
    try { body = JSON.parse(text); } catch { /* keep text */ }
    return { status: res.status, body };
}

function json(method: string, body?: unknown): RequestInit {
    return {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    };
}

// ===== /api/execute =====
describe('HTTP > POST /api/execute 错误分支', () => {
    test('缺少 code 应返回 400', async () => {
        const { status } = await fetchJson('/api/execute', json('POST', {}));
        expect(status).toBe(400);
    });
});

// ===== /api/chat =====
describe('HTTP > POST /api/chat 错误分支', () => {
    test('空 message 应返回 400', async () => {
        const { status } = await fetchJson('/api/chat', json('POST', { message: '' }));
        expect(status).toBe(400);
    });

    test('GET /api/chat/:sessionId 应返回 200 与消息数组', async () => {
        const { status, body } = await fetchJson('/api/chat/550e8400-e29b-41d4-a716-446655440000');
        expect(status).toBe(200);
        expect(Array.isArray((body as Record<string, unknown>).messages)).toBe(true);
    });
});

// ===== /api/network =====
describe('HTTP > /api/network', () => {
    test('初始化后 GET 应返回 200 与网络信息', async () => {
        const { status, body } = await fetchJson('/api/network');
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        expect(b.port).toBe(3000);
        expect(b.token).toBe('test-token');
        expect(b.qrImageV4).toBeDefined();
    });

    test('switch 缺少 url 应返回 400', async () => {
        const { status } = await fetchJson('/api/network/switch', json('POST', {}));
        expect(status).toBe(400);
    });

    test('switch 无效 url 应返回 400', async () => {
        const { status } = await fetchJson('/api/network/switch', json('POST', { url: 'http://invalid' }));
        expect(status).toBe(400);
    });

    test('switch 有效 url 应返回成功', async () => {
        const { status, body } = await fetchJson('/api/network/switch', json('POST', { url: 'http://127.0.0.1:3000' }));
        expect(status).toBe(200);
        expect((body as Record<string, unknown>).success).toBe(true);
    });
});

// ===== /api/download 与预览 =====
describe('HTTP > /api/download 与预览错误分支', () => {
    test('下载不存在的文件应返回 404', async () => {
        const { status } = await fetchJson('/api/download/not-exist.xlsx');
        expect(status).toBe(404);
    });

    test('图片预览不存在应返回 404', async () => {
        const { status } = await fetchJson('/api/preview/image/not-exist.png');
        expect(status).toBe(404);
    });

    test('Excel 预览不存在应返回 404', async () => {
        const { status } = await fetchJson('/api/preview/excel/not-exist.xlsx');
        expect(status).toBe(404);
    });

    test('PDF 预览不存在应返回 404', async () => {
        const { status } = await fetchJson('/api/preview/pdf/not-exist.pdf');
        expect(status).toBe(404);
    });
});

// ===== /api/output =====
describe('HTTP > /api/output', () => {
    test('应返回 200 和文件列表', async () => {
        const { status, body } = await fetchJson('/api/output');
        expect(status).toBe(200);
        expect(Array.isArray((body as Record<string, unknown>).files)).toBe(true);
    });

    test('POST /api/output/clean 应返回成功', async () => {
        const { status } = await fetchJson('/api/output/clean', json('POST'));
        expect(status).toBe(200);
    });
});
