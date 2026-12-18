import { Router, Request, Response } from 'express';
import { param } from 'express-validator';
import { tokenMiddleware, handleValidationErrors } from '../utils/middleware';
import { getAllSessions, createSession, deleteSession, updateSession } from '../utils/session';
import { logger } from '../utils/logger';

const router = Router();

router.get('/', tokenMiddleware, (_req: Request, res: Response) => {
    const sessions = getAllSessions().map(s => ({
        id: s.id,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        title: s.title || '新会话',
    }));
    res.json({ sessions });
});

router.post('/', tokenMiddleware, (_req: Request, res: Response) => {
    const session = createSession();
    res.json({ session });
});

router.put('/:id', tokenMiddleware, param('id').isUUID().withMessage('无效的会话 ID 格式'), handleValidationErrors, (req: Request, res: Response) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const { title } = req.body;
        if (!title || typeof title !== 'string' || title.trim().length === 0) {
            res.status(400).json({ error: '会话名称不能为空' });
            return;
        }
        const updated = updateSession(id, { title: title.trim().slice(0, 100) });
        if (!updated) {
            res.status(404).json({ error: '会话不存在' });
            return;
        }
        res.json({ success: true, session: updated });
    } catch (error) {
        logger.error('Failed to rename session:', error);
        res.status(500).json({ error: '重命名失败' });
    }
});

router.delete('/:id', tokenMiddleware, param('id').isUUID().withMessage('无效的会话 ID 格式'), handleValidationErrors, (req: Request, res: Response) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const deleted = deleteSession(id);
        if (!deleted) {
            res.status(404).json({ error: '会话不存在' });
            return;
        }
        res.json({ success: true });
    } catch (error) {
        logger.error('Failed to delete session:', error);
        res.status(500).json({ error: '删除会话失败' });
    }
});

export default router;
