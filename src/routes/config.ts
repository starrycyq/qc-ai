/**
 * 配置相关 API 路由
 */

import { Router, Request, Response } from 'express';
import { body } from 'express-validator';
import OpenAI from 'openai';
import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';
import { localOnlyMiddleware, handleValidationErrors } from '../utils/middleware';
import { getConfig, saveConfig } from '../utils/store';
import { logger } from '../utils/logger';
import { broadcastSSE } from '../utils/sse';

const router = Router();

// 代理配置（测试连接走系统代理；localhost 不走代理）
const PROXY = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy || '';
if (PROXY) {
    process.env.NO_PROXY = process.env.NO_PROXY ? `${process.env.NO_PROXY},localhost,127.0.0.1,::1` : 'localhost,127.0.0.1,::1';
    setGlobalDispatcher(new EnvHttpProxyAgent());
}

const configValidation = [
    body('model').optional().trim().isLength({ max: 100 }),
    body('apiKey').optional().trim().isLength({ max: 500 }),
    body('baseUrl').optional().trim().isURL().isLength({ max: 500 }),
    body('maxContextMessages').optional().isInt({ min: 1, max: 100 }),
    body('provider').optional().trim().isLength({ max: 50 }),
];

router.get('/', localOnlyMiddleware, async (_req: Request, res: Response) => {
    try {
        const config = await getConfig();
        res.json(config);
    } catch (error) {
        logger.error('Failed to get config:', error);
        res.status(500).json({ error: '获取配置失败' });
    }
});

router.post('/', localOnlyMiddleware, configValidation, handleValidationErrors, async (req: Request, res: Response) => {
    try {
        const config = await saveConfig(req.body);
        const safeConfig = { ...config, apiKey: config.apiKey ? '****' : undefined };
        broadcastSSE({ type: 'config_update', config: safeConfig });
        res.json({ success: true, config });
    } catch (error) {
        logger.error('Failed to save config:', error);
        res.status(500).json({ error: '保存配置失败' });
    }
});

/**
 * 测试 AI API 连接
 * 发送一个简单的请求验证 API Key 和地址是否可用
 */
router.post('/test', localOnlyMiddleware, async (req: Request, res: Response) => {
    try {
        const { apiKey, baseUrl, model } = req.body;

        if (!apiKey || !baseUrl) {
            res.status(400).json({ error: '缺少 API Key 或 API 地址' });
            return;
        }

        logger.info('Testing API connection', { baseUrl, model });

        // Node.js openai SDK + undici ProxyAgent 走系统代理
        const client = new OpenAI({ apiKey, baseURL: baseUrl, timeout: 15000 });
        await client.chat.completions.create({
            model: model || 'glm-4.7-flash',
            messages: [{ role: 'user', content: 'Hi' }],
            max_tokens: 1,
        });

        const msg = model ? `连接成功，模型 "${model}" 可用` : '连接成功';
        res.json({ success: true, message: msg });
    } catch (error) {
        const msg = error instanceof Error ? error.message : '未知错误';
        logger.warn('API connection test failed:', msg);
        res.status(400).json({ success: false, message: `连接失败: ${msg}` });
    }
});

export default router;
