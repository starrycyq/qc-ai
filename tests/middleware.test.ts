import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import type { Request, Response } from 'express';
import { isLocalIP, getAccessToken, tokenMiddleware } from '../src/utils/middleware';

describe('middleware > isLocalIP', () => {
    test('应该识别 localhost IPv4', () => {
        expect(isLocalIP('127.0.0.1')).toBe(true);
    });

    test('应该识别 localhost IPv6', () => {
        expect(isLocalIP('::1')).toBe(true);
        expect(isLocalIP('::ffff:127.0.0.1')).toBe(true);
    });

    test('应该识别局域网 192.168.x.x', () => {
        expect(isLocalIP('192.168.1.100')).toBe(true);
        expect(isLocalIP('192.168.0.1')).toBe(true);
        expect(isLocalIP('192.168.255.255')).toBe(true);
    });

    test('应该识别局域网 10.x.x.x', () => {
        expect(isLocalIP('10.0.0.1')).toBe(true);
        expect(isLocalIP('10.255.255.255')).toBe(true);
    });

    test('应该识别局域网 172.16-31.x.x', () => {
        expect(isLocalIP('172.16.0.1')).toBe(true);
        expect(isLocalIP('172.31.255.255')).toBe(true);
    });

    test('应该识别链路本地 IPv6', () => {
        expect(isLocalIP('fe80::1')).toBe(true);
        expect(isLocalIP('fe80::abc123')).toBe(true);
    });

    test('应该拒绝公网 IP', () => {
        expect(isLocalIP('8.8.8.8')).toBe(false);
        expect(isLocalIP('1.1.1.1')).toBe(false);
        expect(isLocalIP('203.0.113.1')).toBe(false);
    });

    test('应该拒绝非局域网 172.x.x.x', () => {
        expect(isLocalIP('172.0.0.1')).toBe(false);
        expect(isLocalIP('172.32.0.1')).toBe(false);
        expect(isLocalIP('172.15.0.1')).toBe(false);
    });

    test('应该拒绝空字符串', () => {
        expect(isLocalIP('')).toBe(false);
    });
});

describe('middleware > getAccessToken', () => {
    test('应该返回非空 token', () => {
        const token = getAccessToken();
        expect(token).toBeDefined();
        expect(typeof token).toBe('string');
        expect(token.length).toBeGreaterThan(0);
    });

    test('应该返回相同的 token', () => {
        const token1 = getAccessToken();
        const token2 = getAccessToken();
        expect(token1).toBe(token2);
    });
});

// ---- tokenMiddleware 测试辅助：构造 mock req/res ----
function createMockReq(ip: string, opts: { authHeader?: string; queryToken?: string } = {}): Request {
    return {
        ip,
        headers: opts.authHeader ? { authorization: opts.authHeader } : {},
        query: opts.queryToken ? { token: opts.queryToken } : {},
        socket: { remoteAddress: ip },
    } as unknown as Request;
}

interface MockRes {
    statusCode: number;
    body: unknown;
    status: (code: number) => MockRes;
    json: (data: unknown) => MockRes;
}

function createMockRes(): MockRes {
    const res: MockRes = {
        statusCode: 200,
        body: null,
        status(code: number) { this.statusCode = code; return this; },
        json(data: unknown) { this.body = data; return this; },
    };
    return res;
}

describe('middleware > tokenMiddleware', () => {
    const remoteIp = '8.8.8.8'; // 公网 IP，isLocalIP 返回 false
    let originalRequireAuth: string | undefined;

    beforeAll(() => {
        originalRequireAuth = process.env.REQUIRE_AUTH;
        process.env.REQUIRE_AUTH = 'true'; // 确保认证启用
    });

    afterAll(() => {
        if (originalRequireAuth === undefined) delete process.env.REQUIRE_AUTH;
        else process.env.REQUIRE_AUTH = originalRequireAuth;
    });

    test('远程访问无 token 应返回 401', () => {
        const req = createMockReq(remoteIp);
        const res = createMockRes();
        let nextCalled = false;
        tokenMiddleware(req, res as unknown as Response, () => { nextCalled = true; });
        expect(nextCalled).toBe(false);
        expect(res.statusCode).toBe(401);
        expect((res.body as { error: string }).error).toContain('令牌');
    });

    test('远程访问错误 Bearer token 应返回 403', () => {
        const req = createMockReq(remoteIp, { authHeader: 'Bearer wrong-token' });
        const res = createMockRes();
        let nextCalled = false;
        tokenMiddleware(req, res as unknown as Response, () => { nextCalled = true; });
        expect(nextCalled).toBe(false);
        expect(res.statusCode).toBe(403);
        expect((res.body as { error: string }).error).toContain('无效');
    });

    test('远程访问错误 query token 应返回 403', () => {
        const req = createMockReq(remoteIp, { queryToken: 'wrong-token' });
        const res = createMockRes();
        let nextCalled = false;
        tokenMiddleware(req, res as unknown as Response, () => { nextCalled = true; });
        expect(nextCalled).toBe(false);
        expect(res.statusCode).toBe(403);
        expect((res.body as { error: string }).error).toContain('无效');
    });

    test('远程访问正确 Bearer token 应放行', () => {
        const token = getAccessToken();
        const req = createMockReq(remoteIp, { authHeader: `Bearer ${token}` });
        const res = createMockRes();
        let nextCalled = false;
        tokenMiddleware(req, res as unknown as Response, () => { nextCalled = true; });
        expect(nextCalled).toBe(true);
        expect(res.statusCode).toBe(200);
    });

    test('本地访问无需 token 应直接放行', () => {
        const req = createMockReq('127.0.0.1');
        const res = createMockRes();
        let nextCalled = false;
        tokenMiddleware(req, res as unknown as Response, () => { nextCalled = true; });
        expect(nextCalled).toBe(true);
    });
});
