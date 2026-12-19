/**
 * 配置相关 API 路由
 */

import { Router, Request, Response } from 'express';
import { body } from 'express-validator';
import { localOnlyMiddleware, handleValidationErrors } from '../utils/middleware';
import { getConfig, saveConfig } from '../utils/store';
import { logger } from '../utils/logger';
import { broadcastSSE } from '../utils/sse';

const router = Router();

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

        // 走 Python urllib（自动走系统代理），与 LLM 调用路径一致
        const { execFile } = require('child_process') as typeof import('child_process');
        const { promisify } = require('util') as typeof import('util');
        const execFileAsync = promisify(execFile);
        const pyScript = [
            'import json,urllib.request',
            '_p=urllib.request.getproxies()',
            'if _p: urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler(_p)))',
            `req=urllib.request.Request("${baseUrl}/chat/completions",`,
            '  data=json.dumps({"model":"' + (model || 'glm-4.7-flash') + '","messages":[{"role":"user","content":"Hi"}],"max_tokens":1}).encode(),',
            '  headers={"Authorization":"Bearer ' + apiKey + '","Content-Type":"application/json"})',
            'with urllib.request.urlopen(req,timeout=15) as r:',
            '  print("ok")',
        ].join('\n');

        await execFileAsync('python', ['-c', pyScript], { maxBuffer: 1024 * 1024 });

        const msg = model ? `连接成功，模型 "${model}" 可用` : '连接成功';
        res.json({ success: true, message: msg });
    } catch (error) {
        const msg = error instanceof Error ? error.message : '未知错误';
        logger.warn('API connection test failed:', msg);
        res.status(400).json({ success: false, message: `连接失败: ${msg}` });
    }
});

export default router;
