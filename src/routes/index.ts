import { Router } from 'express';
import chatRoutes from './chat';
import configRoutes from './config';
import executeRoutes from './execute';
import fileRoutes from './files';
import sessionRoutes from './sessions';
import networkRoutes from './network';
import monitoringRoutes from './monitoring';
import historyRoutes from './history';
import shareRoutes from './share';
import imageRoutes from './image';

const router = Router();

router.use('/chat', chatRoutes);
router.use('/config', configRoutes);
router.use('/execute', executeRoutes);
router.use('/sessions', sessionRoutes);
router.use('/network', networkRoutes);
router.use('/monitoring', monitoringRoutes);
router.use('/history', historyRoutes);
router.use('/share', shareRoutes);
router.use('/image', imageRoutes);
router.use('/', fileRoutes);

export { networkRoutes };
export default router;
