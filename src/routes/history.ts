import { Router, Request, Response } from 'express';
import { localOnlyMiddleware } from '../utils/middleware';
import { executionHistory } from '../utils/execution-history';

const router = Router();

router.get('/', localOnlyMiddleware, (req: Request, res: Response) => {
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 200);
    const offset = Math.min(parseInt(req.query.offset as string) || 0, 10000);
    res.json(executionHistory.getHistory(limit, offset));
});

router.get('/search', localOnlyMiddleware, (req: Request, res: Response) => {
    const query = req.query.q as string;
    if (!query) {
        res.status(400).json({ error: '缺少搜索参数' });
        return;
    }
    res.json(executionHistory.searchExecutions(query));
});

router.get('/stats', localOnlyMiddleware, (_req: Request, res: Response) => {
    res.json(executionHistory.getStatistics());
});

router.get('/:id', localOnlyMiddleware, (req: Request, res: Response) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const item = executionHistory.getExecutionById(id);
    if (!item) {
        res.status(404).json({ error: '历史记录不存在' });
        return;
    }
    res.json(item);
});

router.delete('/:id', localOnlyMiddleware, (req: Request, res: Response) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const success = executionHistory.deleteExecution(id);
    if (!success) {
        res.status(404).json({ error: '历史记录不存在' });
        return;
    }
    res.json({ success: true, message: '历史记录已删除' });
});

router.delete('/', localOnlyMiddleware, (_req: Request, res: Response) => {
    executionHistory.clearHistory();
    res.json({ success: true, message: '历史记录已清空' });
});

export default router;
