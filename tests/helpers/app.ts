/**
 * 测试辅助：构建用于 HTTP 路由测试的 Express 应用
 * 在独立临时目录中运行，避免污染真实 data/ 目录
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import type { Express } from 'express';

// 在导入被测模块前切换到独立临时目录
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'myapi-http-'));
const ORIGINAL_CWD = process.cwd();
process.chdir(TMP_ROOT);

// 动态 import 以确保 DATA_DIR 指向临时目录
const express = (await import('express')).default;
const apiRoutes = (await import('../../src/routes')).default;
const { getDataDir } = await import('../../src/utils/store');
const { initShareManager } = await import('../../src/utils/file-share');
const { startSessionCleanup } = await import('../../src/utils/session');

export interface TestServer {
    app: Express;
    server: http.Server;
    baseUrl: string;
    port: number;
    close: () => Promise<void>;
    tmpRoot: string;
}

/**
 * 构建测试用 Express app（不挂载 helmet/静态文件等非必要中间件）
 */
export function buildApp(): Express {
    const app = express();

    // CORS 中间件（与 index.ts 一致）
    app.use((req, res, next) => {
        const origin = req.headers.origin;
        if (origin) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Access-Control-Allow-Credentials', 'true');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        }
        if (req.method === 'OPTIONS') {
            res.status(204).end();
            return;
        }
        next();
    });

    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // /health 路由（与 index.ts 一致）
    app.get('/health', (_req, res) => {
        res.json({
            status: 'ok',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
            version: '2.1.0',
        });
    });

    // 挂载 /api 路由
    app.use('/api', apiRoutes);

    // 错误处理
    app.use((_err: Error, _req: unknown, res: http.ServerResponse, _next: unknown) => {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: '服务器内部错误' }));
    });

    return app;
}

/**
 * 启动测试服务器在随机端口
 */
export async function startApp(): Promise<TestServer> {
    // 确保数据目录存在
    fs.mkdirSync(getDataDir(), { recursive: true });

    // 初始化分享管理器（加载已有分享、启动清理定时器）
    try { initShareManager(); } catch { /* 已初始化则忽略 */ }
    try { startSessionCleanup(); } catch { /* 已启动则忽略 */ }

    const app = buildApp();
    const server = http.createServer(app);

    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            resolve({
                app,
                server,
                baseUrl: `http://127.0.0.1:${port}`,
                port,
                tmpRoot: TMP_ROOT,
                close: () => new Promise<void>((res) => server.close(() => res())),
            });
        });
    });
}

/**
 * 恢复工作目录并清理临时目录
 */
export function cleanupTmp(): void {
    try { process.chdir(ORIGINAL_CWD); } catch { /* ignore */ }
    try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
}

export { TMP_ROOT, getDataDir };
