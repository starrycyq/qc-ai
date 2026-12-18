/**
 * 代码执行相关 API 路由
 */

import { Router, Request, Response } from 'express';
import { body } from 'express-validator';
import rateLimit from 'express-rate-limit';
import { handleValidationErrors, tokenMiddleware } from '../utils/middleware';
import { executeBackendCode, setProgressCallback } from '../utils/executor';
import { logger } from '../utils/logger';
import { broadcastToMobile } from '../utils/websocket';
import { config } from '../config';

const router = Router();

// 执行速率限制：10 次/分钟
const executeLimiter = rateLimit({
    windowMs: config.executeRateLimit.windowMs,
    max: config.executeRateLimit.max,
    message: { error: '代码执行请求过于频繁，请稍后再试' },
    standardHeaders: true,
    legacyHeaders: false,
});

const executeValidation = [
    body('code').trim().notEmpty().withMessage('代码不能为空').isLength({ max: 100000 }).withMessage('代码长度超过限制'),
    body('type').optional(),
    body('pushToMobile').optional().isBoolean(),
];

router.post('/', executeLimiter, tokenMiddleware, executeValidation, handleValidationErrors, async (req: Request, res: Response): Promise<void> => {
    // 为每次执行生成唯一 ID，避免进度回调冲突
    const executionId = `exec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setProgressCallback(executionId, (progress) => {
        broadcastToMobile({
            type: 'execution_progress',
            ...progress,
        });
    });

    try {
        const { code, type, pushToMobile } = req.body;

        logger.info('Executing code', { type, codeLength: code.length, ip: req.ip });

        const result = await executeBackendCode(code, type, executionId);

        if (pushToMobile && result.success && result.files) {
            broadcastToMobile({
                type: 'file_generated',
                files: result.files,
                downloadUrl: result.downloadUrl,
                logs: result.logs,
                timestamp: new Date().toISOString(),
            });
        }

        res.json(result);
    } catch (error) {
        logger.error('Execute API error:', error);
        const errorMessage = error instanceof Error ? error.message : '执行失败';
        res.status(500).json({ success: false, error: errorMessage });
    } finally {
        // 无论成功失败都清理进度回调，避免 Map 泄漏
        setProgressCallback(executionId, null);
    }
});

export default router;
