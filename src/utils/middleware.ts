/**
 * Express 中间件模块
 * 包含认证、验证、错误处理等中间件
 */

import { Request, Response, NextFunction } from 'express';
import { validationResult } from 'express-validator';
import crypto from 'crypto';
import { logger } from './logger';

export const ACCESS_TOKEN = process.env.ACCESS_TOKEN || generateToken();

function generateToken(): string {
    const token = crypto.randomBytes(32).toString('hex');
    logger.info(`Generated access token: ${token.slice(0, 8)}...`);
    return token;
}

/**
 * 检查 IP 是否为本地/局域网地址
 */
export function isLocalIP(ip: string): boolean {
    // 处理 IPv6 映射的 IPv4 地址 (::ffff:192.168.x.x)
    const normalizedIp = ip.startsWith('::ffff:') ? ip.slice(7) : ip;

    return (
        normalizedIp === '127.0.0.1' ||
        normalizedIp === '::1' ||
        normalizedIp.startsWith('192.168.') ||
        normalizedIp.startsWith('10.') ||
        (normalizedIp.startsWith('172.') && (() => {
            const secondOctet = parseInt(normalizedIp.split('.')[1], 10);
            return secondOctet >= 16 && secondOctet <= 31;
        })()) ||
        normalizedIp.startsWith('fe80::') ||
        ip.startsWith('fe80::') ||
        // IPv6 ULA (fc00::/7) — 私有地址
        normalizedIp.startsWith('fc') ||
        normalizedIp.startsWith('fd') ||
        ip.startsWith('fc') ||
        ip.startsWith('fd')
    );
}

export function getAccessToken(): string {
    return ACCESS_TOKEN;
}

/**
 * 本地访问中间件
 * 仅允许本地 IP 和局域网 IP 访问
 */
export function localOnlyMiddleware(req: Request, res: Response, next: NextFunction): void {
    const ip = req.ip || req.socket.remoteAddress || '';

    if (isLocalIP(ip)) {
        next();
    } else {
        logger.warn(`Blocked non-local access to sensitive API`, { ip });
        res.status(403).json({ error: '此 API 仅允许本地访问' });
    }
}

/**
 * 令牌验证中间件
 * 本地访问直接放行，远程访问根据配置决定是否需要 token
 */
export function tokenMiddleware(req: Request, res: Response, next: NextFunction): void {
    const ip = req.ip || req.socket.remoteAddress || '';

    // 本地访问直接放行
    if (isLocalIP(ip)) {
        next();
        return;
    }

    // 检查是否启用了访问认证
    const authEnabled = process.env.REQUIRE_AUTH !== 'false';
    if (!authEnabled) {
        next();
        return;
    }

    const authHeader = req.headers.authorization;
    const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const token = headerToken || (req.query.token as string);

    if (!token) {
        logger.warn(`Missing token in remote access`, { ip });
        res.status(401).json({ error: '缺少访问令牌' });
        return;
    }

    if (token !== ACCESS_TOKEN) {
        logger.warn(`Invalid token in remote access`, { ip, token: token.slice(0, 4) + '...' });
        res.status(403).json({ error: '无效的访问令牌' });
        return;
    }

    next();
}

/**
 * 验证错误处理中间件
 */
export function handleValidationErrors(req: Request, res: Response, next: NextFunction): void {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        res.status(400).json({
            error: '参数验证失败',
            details: errors.array().map(e => ({
                field: 'path' in e ? e.path : 'unknown',
                message: e.msg,
            })),
        });
        return;
    }
    next();
}

