/**
 * session.ts 单元测试
 * 覆盖会话增删查、消息追加、最近上下文、过期清理
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-session-'));
const ORIGINAL_CWD = process.cwd();
process.chdir(TMP_ROOT);

const sessionApi = await import('../src/utils/session');

beforeAll(() => {
    fs.mkdirSync(path.join(TMP_ROOT, 'data'), { recursive: true });
});

afterAll(() => {
    try { process.chdir(ORIGINAL_CWD); } catch { /* ignore */ }
    try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
});

beforeEach(() => {
    // 清空所有会话
    for (const s of sessionApi.getAllSessions()) {
        sessionApi.deleteSession(s.id);
    }
});

describe('session > 会话 CRUD', () => {
    test('createSession 应返回带 id 的新会话', () => {
        const s = sessionApi.createSession();
        expect(s.id).toBeDefined();
        expect(s.title).toBe('新会话');
        expect(s.createdAt).toBeDefined();
    });

    test('getSession 应命中已创建会话', () => {
        const s = sessionApi.createSession();
        expect(sessionApi.getSession(s.id)?.id).toBe(s.id);
    });

    test('getSession 未命中应返回 undefined', () => {
        expect(sessionApi.getSession('nonexistent')).toBeUndefined();
    });

    test('getAllSessions 应按 updatedAt 倒序', () => {
        const a = sessionApi.createSession();
        const b = sessionApi.createSession();
        const all = sessionApi.getAllSessions();
        const idxA = all.findIndex(s => s.id === a.id);
        const idxB = all.findIndex(s => s.id === b.id);
        // b 后创建，updatedAt 更新，应在前
        expect(idxB).toBeLessThan(idxA);
    });

    test('updateSession 应更新字段', () => {
        const s = sessionApi.createSession();
        const updated = sessionApi.updateSession(s.id, { title: '改标题' });
        expect(updated?.title).toBe('改标题');
        expect(sessionApi.getSession(s.id)?.title).toBe('改标题');
    });

    test('updateSession 不存在应返回 undefined', () => {
        expect(sessionApi.updateSession('nope', { title: 'x' })).toBeUndefined();
    });

    test('deleteSession 应删除会话', () => {
        const s = sessionApi.createSession();
        expect(sessionApi.deleteSession(s.id)).toBe(true);
        expect(sessionApi.getSession(s.id)).toBeUndefined();
    });
});

describe('session > 消息', () => {
    test('addMessage 应追加消息并可查询', () => {
        const s = sessionApi.createSession();
        sessionApi.addMessage(s.id, 'user', '你好');
        sessionApi.addMessage(s.id, 'assistant', '你好啊');
        const msgs = sessionApi.getMessages(s.id);
        expect(msgs).toHaveLength(2);
        expect(msgs[0].role).toBe('user');
        expect(msgs[1].role).toBe('assistant');
    });

    test('getMessages 应支持 limit', () => {
        const s = sessionApi.createSession();
        for (let i = 0; i < 5; i++) sessionApi.addMessage(s.id, 'user', `m${i}`);
        expect(sessionApi.getMessages(s.id, 2)).toHaveLength(2);
    });

    test('超过 100 条消息应截断保留最近 100', () => {
        const s = sessionApi.createSession();
        for (let i = 0; i < 105; i++) sessionApi.addMessage(s.id, 'user', `m${i}`);
        expect(sessionApi.getMessages(s.id)).toHaveLength(100);
    });
});

describe('session > getRecentContext', () => {
    test('应按 maxChars 截取最近消息', () => {
        const s = sessionApi.createSession();
        sessionApi.addMessage(s.id, 'user', '短消息1');
        sessionApi.addMessage(s.id, 'user', '短消息2');
        sessionApi.addMessage(s.id, 'user', '短消息3');
        const ctx = sessionApi.getRecentContext(s.id, 10); // 很小限制
        // 应只包含能放下的最近消息
        expect(ctx.length).toBeLessThanOrEqual(3);
        // 最近的应在结果中
        expect(ctx[ctx.length - 1].content).toBe('短消息3');
    });

    test('空会话应返回空数组', () => {
        const s = sessionApi.createSession();
        expect(sessionApi.getRecentContext(s.id)).toEqual([]);
    });
});

describe('session > cleanupExpiredSessions', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    test('应清理超过 24 小时未更新的会话', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
        const s = sessionApi.createSession();

        // 推进 25 小时
        vi.setSystemTime(new Date('2026-01-02T01:00:00Z'));
        const cleaned = sessionApi.cleanupExpiredSessions();
        expect(cleaned).toBeGreaterThanOrEqual(1);
        expect(sessionApi.getSession(s.id)).toBeUndefined();
    });
});
