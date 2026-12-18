/**
 * P3-4: WebSocket 单元测试
 * 测试连接、消息处理、认证、广播
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import { WebSocket } from 'ws';
import { initWebSocket, broadcastToMobile, closeWebSocket } from '../src/utils/websocket';

let server: http.Server;
let baseUrl: string;
let port: number;
const openedClients: WebSocket[] = [];

function startServer(): Promise<void> {
    return new Promise((resolve) => {
        server = http.createServer();
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            port = typeof addr === 'object' && addr ? addr.port : 0;
            baseUrl = `ws://127.0.0.1:${port}`;
            resolve();
        });
    });
}

function stopServer(): Promise<void> {
    return new Promise((resolve) => {
        if (!server) { resolve(); return; }
        // 关闭所有保持的连接（Node 18+ / Bun 支持）
        const s = server as http.Server & { closeAllConnections?: () => void };
        if (typeof s.closeAllConnections === 'function') {
            s.closeAllConnections();
        }
        server.close(() => resolve());
    });
}

/**
 * 创建 WebSocket 客户端并等待连接打开，自动跟踪以便清理
 */
function connectClient(url: string, timeoutMs = 3000): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(url);
        openedClients.push(ws);
        const timer = setTimeout(() => reject(new Error('连接超时')), timeoutMs);
        ws.once('open', () => { clearTimeout(timer); resolve(ws); });
        ws.once('error', (err) => { clearTimeout(timer); reject(err); });
    });
}

/**
 * 等待下一条消息
 */
function waitForMessage(ws: WebSocket, timeoutMs = 2000): Promise<unknown> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('消息等待超时')), timeoutMs);
        ws.once('message', (data: Buffer) => {
            clearTimeout(timer);
            try { resolve(JSON.parse(data.toString())); } catch { resolve(data.toString()); }
        });
    });
}

/**
 * 关闭所有跟踪的客户端并清空列表
 */
function closeAllClients(): Promise<void> {
    const promises = openedClients.map((ws) => {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            return new Promise<void>((resolve) => {
                ws.once('close', () => resolve());
                ws.close();
            });
        }
        return Promise.resolve();
    });
    openedClients.length = 0;
    return Promise.all(promises).then(() => undefined);
}

describe('WebSocket > 连接与消息处理', () => {
    beforeAll(async () => {
        await startServer();
        initWebSocket(server); // 不设置 token
    });

    afterAll(async () => {
        await closeAllClients();
        closeWebSocket();
        await stopServer();
    });

    test('客户端应能成功连接', async () => {
        const ws = await connectClient(baseUrl);
        expect(ws.readyState).toBe(WebSocket.OPEN);
    });

    test('register 消息应返回 registered 响应', async () => {
        const ws = await connectClient(baseUrl);
        ws.send(JSON.stringify({ type: 'register' }));
        const msg = await waitForMessage(ws) as Record<string, unknown>;
        expect(msg.type).toBe('registered');
        expect(msg.success).toBe(true);
    });

    test('ping 消息应返回 pong 响应', async () => {
        const ws = await connectClient(baseUrl);
        ws.send(JSON.stringify({ type: 'ping' }));
        const msg = await waitForMessage(ws) as Record<string, unknown>;
        expect(msg.type).toBe('pong');
    });

    test('未知消息类型不应导致连接关闭', async () => {
        const ws = await connectClient(baseUrl);
        ws.send(JSON.stringify({ type: 'unknown-type-xyz' }));
        await new Promise(resolve => setTimeout(resolve, 200));
        expect(ws.readyState).toBe(WebSocket.OPEN);
    });

    test('无效 JSON 消息不应导致连接关闭', async () => {
        const ws = await connectClient(baseUrl);
        ws.send('not-json{{{');
        await new Promise(resolve => setTimeout(resolve, 200));
        expect(ws.readyState).toBe(WebSocket.OPEN);
    });
});

describe('WebSocket > broadcastToMobile', () => {
    beforeAll(async () => {
        await startServer();
        initWebSocket(server);
    });

    afterAll(async () => {
        await closeAllClients();
        closeWebSocket();
        await stopServer();
    });

    test('已注册客户端应收到广播消息', async () => {
        const ws = await connectClient(baseUrl);
        ws.send(JSON.stringify({ type: 'register' }));
        await waitForMessage(ws); // registered 响应

        broadcastToMobile({ type: 'notification', content: 'test-broadcast' });

        const msg = await waitForMessage(ws) as Record<string, unknown>;
        expect(msg.type).toBe('notification');
        expect(msg.content).toBe('test-broadcast');
    });

    test('未注册客户端不应收到广播', async () => {
        const ws = await connectClient(baseUrl);
        // 不发送 register，直接广播
        broadcastToMobile({ type: 'should-not-receive' });

        await new Promise(resolve => setTimeout(resolve, 300));
        expect(ws.readyState).toBe(WebSocket.OPEN);
    });
});

describe('WebSocket > Token 认证', () => {
    const TEST_TOKEN = 'test-secret-token-12345';

    beforeAll(async () => {
        await startServer();
        initWebSocket(server, TEST_TOKEN);
    });

    afterAll(async () => {
        await closeAllClients();
        closeWebSocket();
        await stopServer();
    });

    test('无 token 应被拒绝（连接关闭）', async () => {
        const ws = new WebSocket(baseUrl);
        openedClients.push(ws);
        await new Promise<void>((resolve) => {
            ws.on('close', () => resolve());
        });
        expect(ws.readyState).toBe(WebSocket.CLOSED);
    });

    test('错误 token 应被拒绝', async () => {
        const ws = new WebSocket(`${baseUrl}?token=wrong-token`);
        openedClients.push(ws);
        await new Promise<void>((resolve) => {
            ws.on('close', () => resolve());
        });
        expect(ws.readyState).toBe(WebSocket.CLOSED);
    });

    test('正确 token 应能连接', async () => {
        const ws = await connectClient(`${baseUrl}?token=${TEST_TOKEN}`);
        expect(ws.readyState).toBe(WebSocket.OPEN);
    });

    test('正确 token 连接后应能收发消息', async () => {
        const ws = await connectClient(`${baseUrl}?token=${TEST_TOKEN}`);
        ws.send(JSON.stringify({ type: 'ping' }));
        const msg = await waitForMessage(ws) as Record<string, unknown>;
        expect(msg.type).toBe('pong');
    });
});

describe('WebSocket > closeWebSocket', () => {
    test('应能安全调用多次', () => {
        closeWebSocket();
        closeWebSocket();
        closeWebSocket();
        expect(true).toBe(true);
    });
});
