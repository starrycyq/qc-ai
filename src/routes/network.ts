import { Router, Request, Response } from 'express';
import QRCode from 'qrcode';
import { localOnlyMiddleware } from '../utils/middleware';
import { cache } from '../utils/cache';
import { logger } from '../utils/logger';

const router = Router();

// 这些变量由 index.ts 注入；未初始化时抛明确错误，避免 TypeError
const uninit = (): never => { throw new Error('initNetworkRoutes 未调用，网络路由未初始化'); };
let getCurrentQRUrl: () => string = uninit;
let setCurrentQRUrl: (url: string) => void = uninit;
let getIpv4Url: () => string | null = uninit;
let getIpv6Url: () => string | null = uninit;
let getToken: () => string = uninit;
let getPort: () => number = uninit;
let getRawIpv4: () => string | null = uninit;
let getRawIpv6: () => string | null = uninit;

async function getQRCodeDataUrl(url: string): Promise<string> {
    const cacheKey = `qrcode_${url}`;
    const cached = cache.get<string>(cacheKey);
    if (cached) return cached;
    const qr = await QRCode.toDataURL(url, { width: 200, margin: 1 });
    cache.set(cacheKey, qr);
    return qr;
}

export function initNetworkRoutes(deps: {
    getCurrentQRUrl: () => string;
    setCurrentQRUrl: (url: string) => void;
    getIpv4Url: () => string | null;
    getIpv6Url: () => string | null;
    getToken: () => string;
    getPort: () => number;
    getRawIpv4: () => string | null;
    getRawIpv6: () => string | null;
}) {
    getCurrentQRUrl = deps.getCurrentQRUrl;
    setCurrentQRUrl = deps.setCurrentQRUrl;
    getIpv4Url = deps.getIpv4Url;
    getIpv6Url = deps.getIpv6Url;
    getToken = deps.getToken;
    getPort = deps.getPort;
    getRawIpv4 = deps.getRawIpv4;
    getRawIpv6 = deps.getRawIpv6;
}

router.get('/', localOnlyMiddleware, async (_req: Request, res: Response) => {
    const token = getToken();
    const ipv4 = getIpv4Url();
    const ipv6 = getIpv6Url();

    const qrImageV4 = ipv4 ? await getQRCodeDataUrl(token ? `${ipv4}?token=${token}` : ipv4) : null;
    const qrImageV6 = ipv6 ? await getQRCodeDataUrl(token ? `${ipv6}?token=${token}` : ipv6) : null;

    res.json({
        ipv4: getRawIpv4(),
        ipv6: getRawIpv6(),
        port: getPort(),
        current: getCurrentQRUrl(),
        serverUrl: getCurrentQRUrl(),
        token,
        qrImageV4,
        qrImageV6,
    });
});

router.post('/switch', localOnlyMiddleware, (req: Request, res: Response) => {
    const { url } = req.body;
    if (!url || typeof url !== 'string') {
        res.status(400).json({ error: '请提供有效的 URL' });
        return;
    }
    const ipv4 = getIpv4Url();
    const ipv6 = getIpv6Url();
    if (url !== ipv4 && url !== ipv6) {
        res.status(400).json({ error: '无效的地址' });
        return;
    }
    setCurrentQRUrl(url);
    cache.delete(`qrcode_${url}`);
    logger.info('QR code URL switched', { url });
    res.json({ success: true, current: getCurrentQRUrl() });
});

export default router;
