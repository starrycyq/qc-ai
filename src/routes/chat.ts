/**
 * 聊天相关 API 路由
 * 使用 Agent 架构处理用户请求
 */

import { Router, Request, Response } from 'express';
import { body, query, param } from 'express-validator';
import { tokenMiddleware, handleValidationErrors } from '../utils/middleware';
import { createSession, getSession, addMessage, getMessages, getRecentContext, updateSession } from '../utils/session';
import { logger } from '../utils/logger';
import { addSSEClient } from '../utils/sse';
import { decideAndExecute } from '../agents/decision';

const router = Router();

const chatValidation = [
    body('message').trim().notEmpty().isLength({ max: 10000 }).withMessage('消息不能为空或过长'),
    body('stream').optional().isBoolean(),
    body('sessionId').optional().isUUID(),
];

// ===== SSE 事件端点 =====
router.get('/events', (_req: Request, res: Response) => {
    addSSEClient(res);
});

// ===== 主聊天路由 =====
router.post('/', tokenMiddleware, chatValidation, handleValidationErrors, async (req: Request, res: Response): Promise<void> => {
    try {
        const { message, stream, sessionId } = req.body;

        // 获取或创建会话
        let session = sessionId ? getSession(sessionId) : null;
        if (!session) {
            session = createSession();
        }

        // 添加用户消息
        addMessage(session.id, 'user', message);

        // 第一条消息设为会话标题
        const msgs = getMessages(session.id);
        if (msgs.length <= 1) {
            const title = message.length > 50 ? message.slice(0, 50) + '...' : message;
            updateSession(session.id, { title });
        }

        // 获取最近上下文
        const recentMessages = getRecentContext(session.id, 2000);
        const history = recentMessages.map(m => ({ role: m.role, content: m.content }));

        // 使用 Agent 架构处理
        if (stream) {
            // 流式响应
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');

            try {
                const result = await decideAndExecute(message, history);

                // 发送最终回复
                if (result.reply) {
                    res.write(`data: ${JSON.stringify({ chunk: result.reply, full: result.reply })}\n\n`);
                }

                // 发送文件信息
                if (result.files.length > 0) {
                    res.write(`data: ${JSON.stringify({ files: result.files })}\n\n`);
                }

                // 发送完成信号
                res.write(`data: ${JSON.stringify({ done: true, sessionId: session.id })}\n\n`);

                // 保存助手消息
                addMessage(session.id, 'assistant', result.reply);

            } catch (error) {
                const errorMsg = error instanceof Error ? error.message : '处理失败';
                res.write(`data: ${JSON.stringify({ error: errorMsg })}\n\n`);
            }

            res.end();

        } else {
            // 非流式响应
            const result = await decideAndExecute(message, history);

            // 保存助手消息
            addMessage(session.id, 'assistant', result.reply);

            res.json({
                success: true,
                reply: result.reply,
                sessionId: session.id,
                files: result.files,
            });
        }

    } catch (error) {
        logger.error('Chat API error:', error);
        const errorMessage = error instanceof Error ? error.message : '未知错误';
        res.status(500).json({ error: errorMessage });
    }
});

// ===== 获取会话消息 =====
const listValidation = [
    param('sessionId').isUUID().withMessage('无效的会话 ID 格式'),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
];

router.get('/:sessionId', tokenMiddleware, listValidation, handleValidationErrors, async (req: Request, res: Response) => {
    try {
        const sessionId = req.params.sessionId as string;
        const limit = Math.min(parseInt(req.query.limit as string) || 100, 100);

        const messages = getMessages(sessionId, limit);
        res.json({ sessionId, messages });
    } catch (error) {
        logger.error('Failed to get messages:', error);
        res.status(500).json({ error: '获取消息失败' });
    }
});

export default router;
