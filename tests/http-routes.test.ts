/**
 * P3-2: 真实 HTTP 路由测试
 * 启动 Express 应用在测试端口，发送真实 HTTP 请求验证路由行为
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { startApp, cleanupTmp, getDataDir } from './helpers/app';

let server: Awaited<ReturnType<typeof startApp>>;

beforeAll(async () => {
    server = await startApp();
});

afterAll(async () => {
    await server.close();
    cleanupTmp();
});

beforeEach(() => {
    // 每个测试前重置 config 文件，消除测试间共享状态
    try {
        fs.writeFileSync(path.join(getDataDir(), 'config.json'), '{}', 'utf-8');
    } catch { /* ignore */ }
});

async function fetchJson(pathname: string, init?: RequestInit): Promise<{ status: number; body: unknown; headers: Headers }> {
    const res = await fetch(`${server.baseUrl}${pathname}`, init);
    const text = await res.text();
    let body: unknown = text;
    try { body = JSON.parse(text); } catch { /* keep text */ }
    return { status: res.status, body, headers: res.headers };
}

function json(method: string, body?: unknown): RequestInit {
    return {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    };
}

// ===== /health =====
describe('HTTP > GET /health', () => {
    test('应返回 200 和健康状态', async () => {
        const { status, body } = await fetchJson('/health');
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        expect(b.status).toBe('ok');
        expect(typeof b.timestamp).toBe('string');
        expect(typeof b.uptime).toBe('number');
        expect(b.version).toBe('2.1.0');
    });
});

// ===== /api/health 不存在 =====
describe('HTTP > GET /api/health (不存在)', () => {
    test('应返回 404', async () => {
        const { status } = await fetchJson('/api/health');
        expect(status).toBe(404);
    });
});

// ===== /api/config =====
describe('HTTP > GET /api/config', () => {
    test('应返回 200 和配置对象', async () => {
        const { status, body } = await fetchJson('/api/config');
        expect(status).toBe(200);
        expect(typeof body).toBe('object');
    });

    test('初始应返回空对象', async () => {
        fs.writeFileSync(path.join(getDataDir(), 'config.json'), '{}', 'utf-8');
        const { status, body } = await fetchJson('/api/config');
        expect(status).toBe(200);
        expect(body).toEqual({});
    });
});

describe('HTTP > POST /api/config', () => {
    test('应保存配置并返回 success', async () => {
        const { status, body } = await fetchJson('/api/config', json('POST', {
            model: 'glm-4-flash',
            apiKey: 'sk-test-123',
            baseUrl: 'https://api.test.com/v1',
            provider: 'zhipu',
        }));
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        expect(b.success).toBe(true);
        expect((b.config as Record<string, unknown>).model).toBe('glm-4-flash');
    });

    test('保存后 GET 应返回相同配置', async () => {
        await fetchJson('/api/config', json('POST', { model: 'test-model-xyz', apiKey: 'key-xyz' }));
        const { body } = await fetchJson('/api/config');
        const b = body as Record<string, unknown>;
        expect(b.model).toBe('test-model-xyz');
        expect(b.apiKey).toBe('key-xyz');
    });

    test('无效 baseUrl 应返回 400', async () => {
        const { status, body } = await fetchJson('/api/config', json('POST', {
            baseUrl: 'not-a-url',
        }));
        expect(status).toBe(400);
        const b = body as Record<string, unknown>;
        expect(b.error).toBeDefined();
    });

    test('maxContextMessages 超出范围应返回 400', async () => {
        const { status } = await fetchJson('/api/config', json('POST', {
            maxContextMessages: 999,
        }));
        expect(status).toBe(400);
    });

    test('部分更新应合并而非覆盖', async () => {
        await fetchJson('/api/config', json('POST', { model: 'merge-model', apiKey: 'merge-key' }));
        await fetchJson('/api/config', json('POST', { provider: 'merge-provider' }));
        const { body } = await fetchJson('/api/config');
        const b = body as Record<string, unknown>;
        expect(b.model).toBe('merge-model');
        expect(b.apiKey).toBe('merge-key');
        expect(b.provider).toBe('merge-provider');
    });
});

// ===== /api/sessions =====
describe('HTTP > GET /api/sessions', () => {
    test('应返回 200 和 sessions 数组', async () => {
        const { status, body } = await fetchJson('/api/sessions');
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        expect(Array.isArray(b.sessions)).toBe(true);
    });
});

describe('HTTP > POST /api/sessions', () => {
    test('应创建会话并返回 session 对象', async () => {
        const { status, body } = await fetchJson('/api/sessions', json('POST'));
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        const session = b.session as Record<string, unknown>;
        expect(session.id).toBeDefined();
        expect(typeof session.id).toBe('string');
        expect(session.createdAt).toBeDefined();
        expect(session.updatedAt).toBeDefined();
        expect(session.title).toBe('新会话');
    });

    test('创建后应出现在会话列表中', async () => {
        const createRes = await fetchJson('/api/sessions', json('POST'));
        const createdId = (createRes.body as { session: { id: string } }).session.id;
        const listRes = await fetchJson('/api/sessions');
        const sessions = (listRes.body as { sessions: Array<{ id: string }> }).sessions;
        expect(sessions.some(s => s.id === createdId)).toBe(true);
    });
});

describe('HTTP > PUT /api/sessions/:id', () => {
    test('应更新会话标题', async () => {
        const createRes = await fetchJson('/api/sessions', json('POST'));
        const id = (createRes.body as { session: { id: string } }).session.id;
        const { status, body } = await fetchJson(`/api/sessions/${id}`, json('PUT', { title: '新标题' }));
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        expect(b.success).toBe(true);
        expect((b.session as Record<string, unknown>).title).toBe('新标题');
    });

    test('空标题应返回 400', async () => {
        const createRes = await fetchJson('/api/sessions', json('POST'));
        const id = (createRes.body as { session: { id: string } }).session.id;
        const { status, body } = await fetchJson(`/api/sessions/${id}`, json('PUT', { title: '' }));
        expect(status).toBe(400);
        expect((body as Record<string, unknown>).error).toBeDefined();
    });

    test('不存在的会话应返回 404', async () => {
        const { status } = await fetchJson('/api/sessions/00000000-0000-0000-0000-000000000000', json('PUT', { title: 'x' }));
        expect(status).toBe(404);
    });
});

describe('HTTP > DELETE /api/sessions/:id', () => {
    test('应删除已存在的会话', async () => {
        const createRes = await fetchJson('/api/sessions', json('POST'));
        const id = (createRes.body as { session: { id: string } }).session.id;
        const { status, body } = await fetchJson(`/api/sessions/${id}`, json('DELETE'));
        expect(status).toBe(200);
        expect((body as Record<string, unknown>).success).toBe(true);
    });

    test('删除后不应出现在列表中', async () => {
        const createRes = await fetchJson('/api/sessions', json('POST'));
        const id = (createRes.body as { session: { id: string } }).session.id;
        await fetchJson(`/api/sessions/${id}`, json('DELETE'));
        const listRes = await fetchJson('/api/sessions');
        const sessions = (listRes.body as { sessions: Array<{ id: string }> }).sessions;
        expect(sessions.some(s => s.id === id)).toBe(false);
    });
});

// ===== /api/share/list =====
describe('HTTP > GET /api/share/list', () => {
    test('应返回 200 和 shares 数组', async () => {
        const { status, body } = await fetchJson('/api/share/list');
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        expect(Array.isArray(b.shares)).toBe(true);
    });
});

describe('HTTP > POST /api/share', () => {
    test('缺少 filePath 应返回 400', async () => {
        const { status, body } = await fetchJson('/api/share', json('POST', {}));
        expect(status).toBe(400);
        expect((body as Record<string, unknown>).error).toBeDefined();
    });

    test('不存在的文件路径应返回 400', async () => {
        const { status, body } = await fetchJson('/api/share', json('POST', {
            filePath: '/nonexistent/path/file.txt',
        }));
        expect(status).toBe(400);
        expect((body as Record<string, unknown>).error).toBeDefined();
    });

    test('expiresIn 超出范围应返回 400', async () => {
        const { status } = await fetchJson('/api/share', json('POST', {
            filePath: '/some/file.txt',
            expiresIn: 10, // 小于 60
        }));
        expect(status).toBe(400);
    });
});

describe('HTTP > GET /api/share/:id', () => {
    test('不存在的分享应返回 404', async () => {
        const { status, body } = await fetchJson('/api/share/nonexistent-id');
        expect(status).toBe(404);
        expect((body as Record<string, unknown>).error).toBeDefined();
    });
});

// ===== /api/shares (用户提到的路径，实际不存在) =====
describe('HTTP > GET /api/shares (不存在)', () => {
    test('应返回 404', async () => {
        const { status } = await fetchJson('/api/shares');
        expect(status).toBe(404);
    });
});

// ===== OPTIONS 预检 =====
describe('HTTP > CORS 预检', () => {
    test('OPTIONS 请求应返回 204', async () => {
        const res = await fetch(`${server.baseUrl}/api/config`, { method: 'OPTIONS' });
        expect(res.status).toBe(204);
    });
});

// ===== 未知路由 =====
describe('HTTP > 未知路由', () => {
    test('应返回 404', async () => {
        const { status } = await fetchJson('/api/unknown-route-xyz');
        expect(status).toBe(404);
    });
});

// ===== /api/monitoring =====
describe('HTTP > GET /api/monitoring/stats', () => {
    test('应返回 200 和统计对象', async () => {
        const { status, body } = await fetchJson('/api/monitoring/stats');
        expect(status).toBe(200);
        expect(typeof body).toBe('object');
        expect((body as Record<string, unknown>).totalExecutions).toBeDefined();
    });
});

describe('HTTP > GET /api/monitoring/errors', () => {
    test('应返回 200 和错误日志数组', async () => {
        const { status, body } = await fetchJson('/api/monitoring/errors');
        expect(status).toBe(200);
        expect(Array.isArray(body)).toBe(true);
    });

    test('应支持 limit 参数', async () => {
        const { status, body } = await fetchJson('/api/monitoring/errors?limit=5');
        expect(status).toBe(200);
        expect(Array.isArray(body)).toBe(true);
    });
});

describe('HTTP > GET /api/monitoring/performance', () => {
    test('应返回 200 和性能历史数组', async () => {
        const { status, body } = await fetchJson('/api/monitoring/performance');
        expect(status).toBe(200);
        expect(Array.isArray(body)).toBe(true);
    });
});

describe('HTTP > GET /api/monitoring/health', () => {
    test('应返回 200 和系统健康状态', async () => {
        const { status, body } = await fetchJson('/api/monitoring/health');
        expect(status).toBe(200);
        const b = body as Record<string, unknown>;
        expect(b.status).toBeDefined();
        expect(['healthy', 'warning', 'critical']).toContain(b.status);
    });
});

describe('HTTP > POST /api/monitoring/clear', () => {
    test('清除 stats 应返回 success', async () => {
        const { status, body } = await fetchJson('/api/monitoring/clear', json('POST', { type: 'stats' }));
        expect(status).toBe(200);
        expect((body as Record<string, unknown>).success).toBe(true);
    });

    test('清除 errors 应返回 success', async () => {
        const { status, body } = await fetchJson('/api/monitoring/clear', json('POST', { type: 'errors' }));
        expect(status).toBe(200);
        expect((body as Record<string, unknown>).success).toBe(true);
    });

    test('清除 performance 应返回 success', async () => {
        const { status, body } = await fetchJson('/api/monitoring/clear', json('POST', { type: 'performance' }));
        expect(status).toBe(200);
        expect((body as Record<string, unknown>).success).toBe(true);
    });

    test('未知 type 应默认清除 stats', async () => {
        const { status, body } = await fetchJson('/api/monitoring/clear', json('POST', { type: 'unknown' }));
        expect(status).toBe(200);
        expect((body as Record<string, unknown>).success).toBe(true);
    });
});

// ===== /api/history =====
describe('HTTP > GET /api/history', () => {
    test('应返回 200 和历史数组', async () => {
        const { status, body } = await fetchJson('/api/history');
        expect(status).toBe(200);
        expect(Array.isArray(body)).toBe(true);
    });

    test('应支持 limit 和 offset 参数', async () => {
        const { status, body } = await fetchJson('/api/history?limit=10&offset=0');
        expect(status).toBe(200);
        expect(Array.isArray(body)).toBe(true);
    });
});

describe('HTTP > GET /api/history/search', () => {
    test('缺少 q 参数应返回 400', async () => {
        const { status, body } = await fetchJson('/api/history/search');
        expect(status).toBe(400);
        expect((body as Record<string, unknown>).error).toBeDefined();
    });

    test('带 q 参数应返回 200 和数组', async () => {
        const { status, body } = await fetchJson('/api/history/search?q=test');
        expect(status).toBe(200);
        expect(Array.isArray(body)).toBe(true);
    });
});

describe('HTTP > GET /api/history/stats', () => {
    test('应返回 200 和统计对象', async () => {
        const { status, body } = await fetchJson('/api/history/stats');
        expect(status).toBe(200);
        expect(typeof body).toBe('object');
    });
});

describe('HTTP > GET /api/history/:id', () => {
    test('不存在的 ID 应返回 404', async () => {
        const { status, body } = await fetchJson('/api/history/nonexistent-id-xyz');
        expect(status).toBe(404);
        expect((body as Record<string, unknown>).error).toBeDefined();
    });
});

describe('HTTP > DELETE /api/history/:id', () => {
    test('不存在的 ID 应返回 404', async () => {
        const { status } = await fetchJson('/api/history/nonexistent-id-xyz', json('DELETE'));
        expect(status).toBe(404);
    });
});

describe('HTTP > DELETE /api/history', () => {
    test('应返回 success', async () => {
        const { status, body } = await fetchJson('/api/history', json('DELETE'));
        expect(status).toBe(200);
        expect((body as Record<string, unknown>).success).toBe(true);
    });
});

// ===== /api/share 真实文件分享流程 =====
describe('HTTP > /api/share 完整分享流程', () => {
    test('应能创建、获取、删除分享', async () => {
        // 创建临时测试文件
        const testFile = path.join(process.cwd(), 'output', 'test-share-file.txt');
        fs.writeFileSync(testFile, 'test content', 'utf-8');

        try {
            // 创建分享
            const createRes = await fetchJson('/api/share', json('POST', { filePath: testFile, expiresIn: 3600 }));
            expect(createRes.status).toBe(200);
            const created = createRes.body as Record<string, unknown>;
            expect(created.shareId).toBeDefined();
            expect(created.fileName).toBe('test-share-file.txt');
            expect(created.downloadUrl).toBeDefined();
            expect(created.qrCodeUrl).toBeDefined();
            const shareId = created.shareId as string;

            // 获取分享详情
            const getRes = await fetchJson(`/api/share/${shareId}`);
            expect(getRes.status).toBe(200);
            const share = getRes.body as Record<string, unknown>;
            expect(share.id).toBe(shareId);
            expect(share.fileName).toBe('test-share-file.txt');

            // 获取分享列表
            const listRes = await fetchJson('/api/share/list');
            expect(listRes.status).toBe(200);
            const shares = (listRes.body as { shares: Array<{ id: string }> }).shares;
            expect(shares.some(s => s.id === shareId)).toBe(true);

            // 删除分享
            const delRes = await fetchJson(`/api/share/${shareId}`, json('DELETE'));
            expect(delRes.status).toBe(200);
            expect((delRes.body as Record<string, unknown>).success).toBe(true);

            // 删除后获取应 404
            const afterDel = await fetchJson(`/api/share/${shareId}`);
            expect(afterDel.status).toBe(404);
        } finally {
            try { fs.unlinkSync(testFile); } catch { /* ignore */ }
        }
    });

    test('分享不存在文件的 QR 码应返回 404', async () => {
        const { status } = await fetchJson('/api/share/nonexistent/qr');
        expect(status).toBe(404);
    });

    test('删除不存在的分享应返回 404', async () => {
        const { status } = await fetchJson('/api/share/nonexistent-id', json('DELETE'));
        expect(status).toBe(404);
    });
});

// ===== /api/share/download 和 QR =====
describe('HTTP > /api/share download 与 QR', () => {
    test('应能下载分享文件', async () => {
        // 创建临时测试文件
        const testFile = path.join(process.cwd(), 'output', 'download-test.txt');
        fs.writeFileSync(testFile, 'download content', 'utf-8');

        try {
            // 创建分享
            const createRes = await fetchJson('/api/share', json('POST', { filePath: testFile, expiresIn: 3600 }));
            const shareId = (createRes.body as Record<string, unknown>).shareId as string;

            // 下载文件
            const res = await fetch(`${server.baseUrl}/api/share/download/${shareId}`);
            expect(res.status).toBe(200);
            const text = await res.text();
            expect(text).toBe('download content');
            expect(res.headers.get('content-type')).toBe('application/octet-stream');
        } finally {
            try { fs.unlinkSync(testFile); } catch { /* ignore */ }
        }
    });

    test('下载不存在的分享应返回 404', async () => {
        const { status } = await fetchJson('/api/share/download/nonexistent-id');
        expect(status).toBe(404);
    });

    test('应能获取分享 QR 码', async () => {
        const testFile = path.join(process.cwd(), 'output', 'qr-test.txt');
        fs.writeFileSync(testFile, 'qr content', 'utf-8');

        try {
            const createRes = await fetchJson('/api/share', json('POST', { filePath: testFile, expiresIn: 3600 }));
            const shareId = (createRes.body as Record<string, unknown>).shareId as string;

            const qrRes = await fetchJson(`/api/share/${shareId}/qr`);
            expect(qrRes.status).toBe(200);
            const qr = qrRes.body as Record<string, unknown>;
            expect(qr.shareId).toBe(shareId);
            expect(qr.qrCodeUrl).toBeDefined();
            expect(qr.downloadUrl).toBeDefined();
        } finally {
            try { fs.unlinkSync(testFile); } catch { /* ignore */ }
        }
    });

    test('不存在的分享 QR 应返回 404', async () => {
        const { status } = await fetchJson('/api/share/nonexistent/qr');
        expect(status).toBe(404);
    });
});
