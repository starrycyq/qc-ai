/**
 * 图片生成 API 路由
 * 基于 ModelScope 异步图片生成 API
 */
import { Router, Request, Response } from 'express';
import { body } from 'express-validator';
import rateLimit from 'express-rate-limit';
import { tokenMiddleware, handleValidationErrors } from '../utils/middleware';
import { getConfig } from '../utils/store';
import { logger } from '../utils/logger';

const router = Router();

const IMAGE_MODELS = [
    { id: 'Tongyi-MAI/Z-Image-Turbo', name: '通义极速', description: '速度快，推荐首选' },
    { id: 'Tongyi-MAI/Z-Image', name: '通义标准', description: '质量高' },
    { id: 'Qwen/Qwen-Image', name: 'Qwen Image', description: '质量稳定' },
    { id: 'Qwen/Qwen-Image-2512', name: 'Qwen Image 2512', description: '新版本' },
];

const generateValidation = [
    body('prompt').trim().notEmpty().isLength({ max: 2000 }).withMessage('提示词不能为空或过长'),
    body('model').optional().isIn(IMAGE_MODELS.map(m => m.id)).withMessage('不支持的模型'),
];

router.get('/models', tokenMiddleware, (_req: Request, res: Response) => {
    res.json({ models: IMAGE_MODELS });
});

// 图片生成速率限制：5 次/分钟
const imageLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    message: { error: '图片生成请求过于频繁，请稍后再试' },
    standardHeaders: true,
    legacyHeaders: false,
});

router.post('/generate', imageLimiter, tokenMiddleware, generateValidation, handleValidationErrors, async (req: Request, res: Response): Promise<void> => {
    try {
        const { prompt, model } = req.body;
        const fileConfig = await getConfig();
        const apiKey = fileConfig.apiKey;
        const baseUrl = fileConfig.baseUrl || 'https://api-inference.modelscope.cn/v1';
        const imageModel = model || 'Tongyi-MAI/Z-Image-Turbo';

        if (!apiKey) {
            res.status(400).json({ error: '未配置 API Key' });
            return;
        }

        logger.info('Image generation request', { model: imageModel, prompt: prompt.slice(0, 100) });

        const submitUrl = `${baseUrl}/images/generations`;
        const submitResp = await fetch(submitUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'X-ModelScope-Async-Mode': 'true',
            },
            body: JSON.stringify({ model: imageModel, prompt }),
        });

        const submitData = await submitResp.json() as {
            task_id?: string;
            task_status?: string;
            output_images?: string[];
            error?: { message?: string } | string;
        };

        if (!submitResp.ok) {
            const errMsg = typeof submitData.error === 'object' ? submitData.error?.message : submitData.error;
            logger.error('Image submit failed:', errMsg);
            res.status(submitResp.status).json({ error: errMsg || '提交失败' });
            return;
        }

        const taskId = submitData.task_id;
        if (!taskId) {
            res.status(500).json({ error: '未获取到 task_id' });
            return;
        }

        if (submitData.task_status === 'SUCCEED' && submitData.output_images?.length) {
            res.json({
                success: true,
                imageUrl: submitData.output_images[0],
                taskId,
            });
            return;
        }

        const taskUrl = `${baseUrl}/tasks/${taskId}`;
        const maxPolls = 60;
        const pollInterval = 3000;

        for (let i = 0; i < maxPolls; i++) {
            await new Promise(r => setTimeout(r, pollInterval));

            const pollResp = await fetch(taskUrl, {
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'X-ModelScope-Task-Type': 'image_generation',
                },
            });

            const pollData = await pollResp.json() as {
                task_status?: string;
                output_images?: string[];
            };

            const status = pollData.task_status?.toUpperCase();

            if (status === 'SUCCEED' && pollData.output_images?.length) {
                logger.info('Image generation succeeded', { taskId, polls: i + 1 });
                res.json({
                    success: true,
                    imageUrl: pollData.output_images[0],
                    taskId,
                });
                return;
            }

            if (status === 'FAILED') {
                res.status(500).json({ error: '图片生成失败' });
                return;
            }
        }

        res.status(504).json({ error: '图片生成超时' });
    } catch (error) {
        logger.error('Image generation error:', error);
        res.status(500).json({ error: error instanceof Error ? error.message : '未知错误' });
    }
});

export default router;
