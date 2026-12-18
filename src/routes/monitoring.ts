import { Router, Request, Response } from 'express';
import { localOnlyMiddleware } from '../utils/middleware';
import { monitoringService } from '../utils/monitoring';

const router = Router();

router.get('/stats', localOnlyMiddleware, (_req: Request, res: Response) => {
    res.json(monitoringService.getStats());
});

router.get('/errors', localOnlyMiddleware, (req: Request, res: Response) => {
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 200);
    res.json(monitoringService.getErrorLogs(limit));
});

router.get('/performance', localOnlyMiddleware, (_req: Request, res: Response) => {
    res.json(monitoringService.getPerformanceHistory());
});

router.get('/health', localOnlyMiddleware, (_req: Request, res: Response) => {
    res.json(monitoringService.getSystemHealth());
});

router.post('/clear', localOnlyMiddleware, (req: Request, res: Response) => {
    const { type } = req.body || {};
    if (type === 'stats') {
        monitoringService.clearStats();
    } else if (type === 'errors') {
        monitoringService.clearErrorLogs();
    } else if (type === 'performance') {
        monitoringService.clearPerformanceHistory();
    } else {
        monitoringService.clearStats();
    }
    res.json({ success: true, message: '监控数据已清除' });
});

export default router;
