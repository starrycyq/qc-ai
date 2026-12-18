/**
 * P3-4: SSE 流式传输单元测试
 * 测试 addSSEClient、broadcastSSE、连接处理
 */
import { describe, test, expect, afterEach } from 'vitest';
import { EventEmitter } from 'events';
import type { Response } from 'express';
import { addSSEClient, broadcastSSE } from '../src/utils/sse';

/**
 * Mock Express Response：基于 EventEmitter 以支持 'close'/'error' 事件
 */
class MockSSEResponse extends EventEmitter {
    headers: Record<string, string> = {};
    chunks: string[] = [];
    headersFlushed = false;
    ended = false;

    setHeader(name: string, value: string): this {
        this.headers[name] = value;
        return this;
    }
    getHeader(name: string): string | undefined {
        return this.headers[name];
    }
    flushHeaders(): void {
        this.headersFlushed = true;
    }
    write(chunk: string): boolean {
        this.chunks.push(chunk);
        return true;
    }
    end(): void {
        this.ended = true;
        this.emit('close');
    }
}

interface TrackedClient {
    res: MockSSEResponse;
    cleanup: () => void;
}

const clients: TrackedClient[] = [];

function createClient(): TrackedClient {
    const res = new MockSSEResponse();
    addSSEClient(res as unknown as Response);
    const cleanup = () => {
        // 触发 close 事件以清理 keepAlive 定时器并从 sseClients 移除
        res.emit('close');
    };
    clients.push({ res, cleanup });
    return { res, cleanup };
}

afterEach(() => {
    // 清理所有客户端：触发 close 移除定时器与 sseClients 条目
    for (const c of clients) {
        try { c.cleanup(); } catch { /* ignore */ }
    }
    clients.length = 0;
});

describe('SSE > addSSEClient', () => {
    test('应设置正确的 SSE 响应头', () => {
        const { res } = createClient();
        expect(res.headers['Content-Type']).toBe('text/event-stream');
        expect(res.headers['Cache-Control']).toBe('no-cache');
        expect(res.headers['Connection']).toBe('keep-alive');
        expect(res.headers['X-Accel-Buffering']).toBe('no');
    });

    test('应立即刷新响应头', () => {
        const { res } = createClient();
        expect(res.headersFlushed).toBe(true);
    });

    test('应发送 connected 初始消息', () => {
        const { res } = createClient();
        expect(res.chunks.length).toBeGreaterThanOrEqual(1);
        const firstChunk = res.chunks[0];
        expect(firstChunk).toContain('data: ');
        expect(firstChunk).toContain('"type":"connected"');
        expect(firstChunk.endsWith('\n\n')).toBe(true);
    });

    test('初始消息应为合法 SSE 格式', () => {
        const { res } = createClient();
        const firstChunk = res.chunks[0];
        // 解析 data: 后的 JSON
        const jsonStr = firstChunk.replace(/^data: /, '').replace(/\n\n$/, '');
        const parsed = JSON.parse(jsonStr);
        expect(parsed.type).toBe('connected');
    });
});

describe('SSE > broadcastSSE', () => {
    test('应向已连接客户端广播消息', () => {
        const { res } = createClient();
        const initialCount = res.chunks.length;

        broadcastSSE({ type: 'test', content: 'hello' });

        expect(res.chunks.length).toBe(initialCount + 1);
        const lastChunk = res.chunks[res.chunks.length - 1];
        expect(lastChunk).toContain('"type":"test"');
        expect(lastChunk).toContain('"content":"hello"');
    });

    test('应向多个客户端广播消息', () => {
        const c1 = createClient();
        const c2 = createClient();
        const c3 = createClient();

        const before1 = c1.res.chunks.length;
        const before2 = c2.res.chunks.length;
        const before3 = c3.res.chunks.length;

        broadcastSSE({ type: 'broadcast', data: 42 });

        expect(c1.res.chunks.length).toBe(before1 + 1);
        expect(c2.res.chunks.length).toBe(before2 + 1);
        expect(c3.res.chunks.length).toBe(before3 + 1);

        const last = c1.res.chunks[c1.res.chunks.length - 1];
        expect(last).toContain('"type":"broadcast"');
        expect(last).toContain('"data":42');
    });

    test('广播消息应为合法 SSE 格式', () => {
        const { res } = createClient();
        broadcastSSE({ type: 'config_update', config: { model: 'test' } });
        const lastChunk = res.chunks[res.chunks.length - 1];
        expect(lastChunk.startsWith('data: ')).toBe(true);
        expect(lastChunk.endsWith('\n\n')).toBe(true);
        const jsonStr = lastChunk.replace(/^data: /, '').replace(/\n\n$/, '');
        const parsed = JSON.parse(jsonStr);
        expect(parsed.type).toBe('config_update');
        expect(parsed.config.model).toBe('test');
    });

    test('空对象广播应正常发送', () => {
        const { res } = createClient();
        broadcastSSE({});
        const lastChunk = res.chunks[res.chunks.length - 1];
        expect(lastChunk.startsWith('data: ')).toBe(true);
        const jsonStr = lastChunk.replace(/^data: /, '').replace(/\n\n$/, '');
        const parsed = JSON.parse(jsonStr);
        expect(parsed).toEqual({});
    });

    test('嵌套对象应正确序列化', () => {
        const { res } = createClient();
        broadcastSSE({ type: 'nested', data: { a: { b: { c: 1 } } } });
        const lastChunk = res.chunks[res.chunks.length - 1];
        const jsonStr = lastChunk.replace(/^data: /, '').replace(/\n\n$/, '');
        const parsed = JSON.parse(jsonStr);
        expect(parsed.data.a.b.c).toBe(1);
    });
});

describe('SSE > 连接关闭处理', () => {
    test('客户端 close 事件后不再接收广播', () => {
        const { res, cleanup } = createClient();
        cleanup(); // 触发 close，移除客户端

        const beforeCount = res.chunks.length;
        broadcastSSE({ type: 'after-close' });

        // close 后不应再收到新消息
        expect(res.chunks.length).toBe(beforeCount);
    });

    test('客户端 error 事件后不再接收广播', () => {
        const { res } = createClient();
        // error 事件也会触发清理（reqOnClose 注册了 error 回调）
        res.emit('error', new Error('test error'));

        const beforeCount = res.chunks.length;
        broadcastSSE({ type: 'after-error' });

        expect(res.chunks.length).toBe(beforeCount);
        // 标记为已清理，避免 afterEach 重复触发
        clients.forEach(c => { try { c.res.emit('close'); } catch { /* ignore */ } });
    });

    test('部分客户端关闭后其他客户端仍应接收广播', () => {
        const c1 = createClient();
        const c2 = createClient();
        c1.cleanup(); // 关闭 c1

        const before2 = c2.res.chunks.length;
        broadcastSSE({ type: 'still-alive' });

        // c2 仍应收到消息
        expect(c2.res.chunks.length).toBe(before2 + 1);
        // c1 不应收到
        const c1Last = c1.res.chunks[c1.res.chunks.length - 1];
        expect(c1Last).not.toContain('"type":"still-alive"');
    });
});