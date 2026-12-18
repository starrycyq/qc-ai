/**
 * P3-4: Service Worker (public/sw.js) 缓存逻辑单元测试
 * 通过 mock Web API（self、caches、location、fetch）在沙箱中加载 sw.js
 * 测试 network-first 策略、缓存版本控制
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';

const SW_PATH = path.join(process.cwd(), 'public', 'sw.js');

// ===== Mock 基础设施 =====

class MockCache {
    store = new Map<string, Response>();

    async put(request: { url: string }, response: Response): Promise<void> {
        const cloned = response.clone();
        this.store.set(request.url, cloned);
    }

    async match(request: { url: string }): Promise<Response | undefined> {
        return this.store.get(request.url);
    }

    async addAll(_urls: string[]): Promise<void> {
    }

    async delete(request: { url: string } | string): Promise<boolean> {
        const key = typeof request === 'string' ? request : request.url;
        return this.store.delete(key);
    }
}

class MockCaches {
    caches = new Map<string, MockCache>();

    async keys(): Promise<string[]> {
        return Array.from(this.caches.keys());
    }

    async open(name: string): Promise<MockCache> {
        if (!this.caches.has(name)) {
            this.caches.set(name, new MockCache());
        }
        return this.caches.get(name)!;
    }

    async match(request: { url: string }): Promise<Response | undefined> {
        for (const cache of this.caches.values()) {
            const match = await cache.match(request);
            if (match) return match;
        }
        return undefined;
    }

    async delete(name: string): Promise<boolean> {
        return this.caches.delete(name);
    }
}

class MockClients {
    claimed = false;
    async claim(): Promise<void> {
        this.claimed = true;
    }
}

class MockServiceWorker extends EventTarget {
    skipWaitingCalled = false;
    clients = new MockClients();

    skipWaiting(): void {
        this.skipWaitingCalled = true;
    }
}

interface FetchEventInit {
    request: { method: string; url: string };
}

class MockFetchEvent extends Event {
    request: { method: string; url: string };
    respondWithPromise: Promise<Response> | null = null;

    constructor(type: string, init: FetchEventInit) {
        super(type);
        this.request = init.request;
    }

    respondWith(promise: Promise<Response>): void {
        this.respondWithPromise = promise;
    }
}

class MockExtendableEvent extends Event {
    waitUntilPromise: Promise<unknown> | null = null;

    constructor(type: string) {
        super(type);
    }

    waitUntil(promise: Promise<unknown>): void {
        this.waitUntilPromise = promise;
    }
}

// ===== 测试环境 =====
let swCode: string;
let originalLocation: unknown;

beforeAll(() => {
    swCode = fs.readFileSync(SW_PATH, 'utf-8');
    originalLocation = (globalThis as Record<string, unknown>).location;
});

afterAll(() => {
    if (originalLocation === undefined) {
        delete (globalThis as Record<string, unknown>).location;
    } else {
        (globalThis as Record<string, unknown>).location = originalLocation;
    }
});

/**
 * 在沙箱中加载 sw.js，返回 mock 对象和事件触发方法
 */
function loadSW(options: {
    origin?: string;
    fetchImpl?: (request: { url: string; method: string }) => Promise<Response>;
} = {}): {
    self: MockServiceWorker;
    caches: MockCaches;
    triggerInstall: () => Promise<void>;
    triggerActivate: () => Promise<void>;
    triggerFetch: (request: { method: string; url: string }) => Promise<{ handled: boolean; response?: Response }>;
} {
    const origin = options.origin || 'http://localhost:3000';
    const mockSelf = new MockServiceWorker();
    const mockCaches = new MockCaches();
    const mockLocation = { origin };
    const mockFetch = options.fetchImpl || (() => Promise.resolve(new Response('default', { status: 200 })));

    // 在沙箱中执行 sw.js
    const fn = new Function(
        'self', 'caches', 'location', 'fetch', 'Response', 'URL', 'Promise', 'Event', 'EventTarget',
        swCode
    );
    fn(mockSelf, mockCaches, mockLocation, mockFetch, Response, URL, Promise, Event, EventTarget);

    const triggerInstall = async (): Promise<void> => {
        const event = new MockExtendableEvent('install');
        mockSelf.dispatchEvent(event);
        if (event.waitUntilPromise) await event.waitUntilPromise;
    };

    const triggerActivate = async (): Promise<void> => {
        const event = new MockExtendableEvent('activate');
        mockSelf.dispatchEvent(event);
        if (event.waitUntilPromise) await event.waitUntilPromise;
    };

    const triggerFetch = async (request: { method: string; url: string }): Promise<{ handled: boolean; response?: Response }> => {
        const event = new MockFetchEvent('fetch', { request });
        mockSelf.dispatchEvent(event);
        if (event.respondWithPromise) {
            const response = await event.respondWithPromise;
            return { handled: true, response };
        }
        return { handled: false };
    };

    return { self: mockSelf, caches: mockCaches, triggerInstall, triggerActivate, triggerFetch };
}

// ===== 测试 =====

describe('SW > install 事件', () => {
    test('应调用 skipWaiting', async () => {
        const { self, triggerInstall } = loadSW();
        await triggerInstall();
        expect(self.skipWaitingCalled).toBe(true);
    });
});

describe('SW > activate 事件 - 缓存版本控制', () => {
    test('应删除旧版本缓存', async () => {
        const { caches, triggerActivate } = loadSW();
        // 预置旧版本缓存
        await caches.open('qc-static-v1');
        await caches.open('qc-dynamic-v1');
        // 预置当前版本缓存
        await caches.open('qc-static-v3');
        await caches.open('qc-dynamic-v3');

        const keysBefore = await caches.keys();
        expect(keysBefore).toContain('qc-static-v1');
        expect(keysBefore).toContain('qc-dynamic-v1');

        await triggerActivate();

        const keysAfter = await caches.keys();
        expect(keysAfter).not.toContain('qc-static-v1');
        expect(keysAfter).not.toContain('qc-dynamic-v1');
        expect(keysAfter).toContain('qc-static-v3');
        expect(keysAfter).toContain('qc-dynamic-v3');
    });

    test('应保留非 qc 前缀的缓存', async () => {
        const { caches, triggerActivate } = loadSW();
        await caches.open('other-cache');
        await caches.open('qc-static-v1');

        await triggerActivate();

        const keysAfter = await caches.keys();
        expect(keysAfter).toContain('other-cache');
        expect(keysAfter).not.toContain('qc-static-v1');
    });

    test('无旧缓存时应正常执行', async () => {
        const { caches, triggerActivate } = loadSW();
        await triggerActivate();
        const keys = await caches.keys();
        expect(keys).toEqual([]);
    });

    test('应调用 clients.claim', async () => {
        const { self, triggerActivate } = loadSW();
        await triggerActivate();
        expect(self.clients.claimed).toBe(true);
    });
});

describe('SW > fetch 事件 - network-first 策略', () => {
    test('同源 GET 请求应优先使用网络', async () => {
        let fetchCalled = false;
        const { triggerFetch } = loadSW({
            fetchImpl: async () => {
                fetchCalled = true;
                return new Response('network-content', { status: 200 });
            },
        });

        const result = await triggerFetch({ method: 'GET', url: 'http://localhost:3000/index.html' });
        expect(result.handled).toBe(true);
        expect(fetchCalled).toBe(true);
        expect(result.response).toBeDefined();
        expect(result.response!.status).toBe(200);
        const text = await result.response!.text();
        expect(text).toBe('network-content');
    });

    test('网络成功应缓存响应到 dynamic cache', async () => {
        const { caches, triggerFetch } = loadSW({
            fetchImpl: async () => new Response('cached-content', { status: 200 }),
        });

        await triggerFetch({ method: 'GET', url: 'http://localhost:3000/app.js' });

        const dynamicCache = await caches.open('qc-dynamic-v3');
        const cached = await dynamicCache.match({ url: 'http://localhost:3000/app.js' });
        expect(cached).toBeDefined();
        const text = await cached!.text();
        expect(text).toBe('cached-content');
    });

    test('网络失败应回退到缓存', async () => {
        const { caches, triggerFetch } = loadSW({
            fetchImpl: async () => { throw new Error('Network error'); },
        });

        // 预置缓存
        const dynamicCache = await caches.open('qc-dynamic-v3');
        await dynamicCache.put(
            { url: 'http://localhost:3000/cached.html' },
            new Response('cached-fallback', { status: 200 })
        );

        const result = await triggerFetch({ method: 'GET', url: 'http://localhost:3000/cached.html' });
        expect(result.handled).toBe(true);
        expect(result.response).toBeDefined();
        const text = await result.response!.text();
        expect(text).toBe('cached-fallback');
    });

    test('网络失败且无缓存应返回 503 离线响应', async () => {
        const { triggerFetch } = loadSW({
            fetchImpl: async () => { throw new Error('Network error'); },
        });

        const result = await triggerFetch({ method: 'GET', url: 'http://localhost:3000/no-cache.html' });
        expect(result.handled).toBe(true);
        expect(result.response).toBeDefined();
        expect(result.response!.status).toBe(503);
        const text = await result.response!.text();
        expect(text).toBe('离线');
    });

    test('非 GET 请求不应被拦截', async () => {
        let fetchCalled = false;
        const { triggerFetch } = loadSW({
            fetchImpl: async () => {
                fetchCalled = true;
                return new Response('post', { status: 200 });
            },
        });

        const result = await triggerFetch({ method: 'POST', url: 'http://localhost:3000/api/data' });
        expect(result.handled).toBe(false);
        expect(fetchCalled).toBe(false);
    });

    test('/api/chat 路径不应被拦截', async () => {
        let fetchCalled = false;
        const { triggerFetch } = loadSW({
            fetchImpl: async () => {
                fetchCalled = true;
                return new Response('chat', { status: 200 });
            },
        });

        const result = await triggerFetch({ method: 'GET', url: 'http://localhost:3000/api/chat/events' });
        expect(result.handled).toBe(false);
        expect(fetchCalled).toBe(false);
    });

    test('/api/ 路径不应被拦截', async () => {
        let fetchCalled = false;
        const { triggerFetch } = loadSW({
            fetchImpl: async () => {
                fetchCalled = true;
                return new Response('api', { status: 200 });
            },
        });

        const result = await triggerFetch({ method: 'GET', url: 'http://localhost:3000/api/config' });
        expect(result.handled).toBe(false);
        expect(fetchCalled).toBe(false);
    });

    test('WebSocket 协议不应被拦截', async () => {
        let fetchCalled = false;
        const { triggerFetch } = loadSW({
            fetchImpl: async () => {
                fetchCalled = true;
                return new Response('ws', { status: 200 });
            },
        });

        const result = await triggerFetch({ method: 'GET', url: 'ws://localhost:3000/ws' });
        expect(result.handled).toBe(false);
        expect(fetchCalled).toBe(false);
    });

    test('非 200 响应不应被缓存', async () => {
        const { caches, triggerFetch } = loadSW({
            fetchImpl: async () => new Response('error', { status: 500 }),
        });

        await triggerFetch({ method: 'GET', url: 'http://localhost:3000/error-page' });

        const dynamicCache = await caches.open('qc-dynamic-v3');
        const cached = await dynamicCache.match({ url: 'http://localhost:3000/error-page' });
        expect(cached).toBeUndefined();
    });
});

describe('SW > 缓存版本常量', () => {
    test('应使用 v3 版本前缀', async () => {
        const { caches, triggerActivate } = loadSW();
        // 预置 v1 和 v4 缓存
        await caches.open('qc-static-v1');
        await caches.open('qc-static-v4');
        await caches.open('qc-dynamic-v1');

        await triggerActivate();

        const keys = await caches.keys();
        // v1 应被删除，v4 也应被删除（非当前版本）
        expect(keys).not.toContain('qc-static-v1');
        expect(keys).not.toContain('qc-dynamic-v1');
        expect(keys).not.toContain('qc-static-v4');
    });
});
