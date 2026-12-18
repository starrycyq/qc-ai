import { Response } from 'express';

const sseClients: Set<Response> = new Set();

export function addSSEClient(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
        try {
            res.write(`data: ${JSON.stringify({ type: 'ping' })}\n\n`);
        } catch {
            clearInterval(keepAlive);
            sseClients.delete(res);
        }
    }, 30000);

    reqOnClose(res, () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
    });
}

function reqOnClose(res: Response, cb: () => void): void {
    res.on('close', cb);
    res.on('error', cb);
}

export function broadcastSSE(data: Record<string, unknown>): void {
    const message = `data: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
        try {
            client.write(message);
        } catch {
            sseClients.delete(client);
        }
    }
}

