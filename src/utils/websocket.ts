/**
 * WebSocket 工具模块
 * 用于向移动端推送消息
 */

import { WebSocket, WebSocketServer } from 'ws';
import crypto from 'crypto';
import { logger } from './logger';

let wss: WebSocketServer | null = null;
const mobileClients: Set<WebSocket> = new Set();

export function initWebSocket(server: import('http').Server, accessToken?: string): void {
    wss = new WebSocketServer({ server, maxPayload: 1024 * 1024 });

    // Ping 心跳：30 秒一次，清理死连接
    const pingInterval = setInterval(() => {
        wss?.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN) {
                client.ping();
            }
        });
    }, 30000);
    pingInterval.unref();

    wss.on('connection', (ws: WebSocket, req) => {
        const ip = req.socket.remoteAddress;

        // 验证 token（如果设置了 accessToken）
        if (accessToken) {
            const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
            const token = url.searchParams.get('token');
            if (!token || !safeCompare(token, accessToken)) {
                logger.warn('WebSocket authentication failed', { ip });
                ws.close(1008, 'Unauthorized');
                return;
            }
        }

        logger.info('WebSocket client connected', { ip });

        ws.on('message', (data: Buffer) => {
            try {
                const message = JSON.parse(data.toString());
                handleWebSocketMessage(ws, message);
            } catch (error) {
                logger.error('Failed to parse WebSocket message:', error);
            }
        });

        ws.on('close', () => {
            mobileClients.delete(ws);
            logger.info('WebSocket client disconnected');
        });

        ws.on('error', (error) => {
            logger.error('WebSocket error:', error);
            mobileClients.delete(ws);
        });
    });
}

function handleWebSocketMessage(ws: WebSocket, message: { type: string; [key: string]: unknown }): void {
    switch (message.type) {
        case 'register':
            mobileClients.add(ws);
            logger.info('Mobile client registered');
            ws.send(JSON.stringify({ type: 'registered', success: true }));
            break;
        case 'ping':
            ws.send(JSON.stringify({ type: 'pong' }));
            break;
        default:
            logger.warn('Unknown WebSocket message type:', message.type);
    }
}

function safeCompare(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

export function broadcastToMobile(message: { type: string; [key: string]: unknown }): void {
    const data = JSON.stringify(message);

    // 清理已关闭的连接
    for (const client of mobileClients) {
        if (client.readyState !== WebSocket.OPEN) {
            mobileClients.delete(client);
        }
    }

    mobileClients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(data);
        }
    });
}


export function closeWebSocket(): void {
    if (wss) {
        wss.close();
        wss = null;
    }
    mobileClients.clear();
}
