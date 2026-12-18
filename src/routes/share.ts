/**
 * 文件分享 API 路由
 */

import { Router, Request, Response } from 'express';
import { body, param } from 'express-validator';
import QRCode from 'qrcode';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { localOnlyMiddleware, tokenMiddleware, handleValidationErrors } from '../utils/middleware';
import { createShare, getShare, deleteShare, getAllShares, tryDownload } from '../utils/file-share';
import { logger } from '../utils/logger';
import { fixEncoding } from '../utils/encoding';
import { OUTPUT_DIR } from '../utils/executor';
import { validateFilePath } from '../utils/security';
import { ShareResponse } from '../types/index';

const router = Router();

// 获取局域网IPv4地址
function getLocalIPv4(): string | null {
    const candidates: { addr: string; priority: number }[] = [];
    for (const name of Object.keys(os.networkInterfaces())) {
        for (const iface of os.networkInterfaces()[name]!) {
            if (iface.family === 'IPv4' && !iface.internal) {
                const addr = iface.address;
                // 过滤掉特殊的非局域网地址
                if (addr.startsWith('169.254.') || addr.startsWith('100.64.') || addr.startsWith('100.105.')) continue;
                // 优先级: 192.168.x.x 和 10.x.x.x 最高
                if (addr.startsWith('192.168.') || addr.startsWith('10.')) candidates.push({ addr, priority: 3 });
                else if (addr.startsWith('172.')) candidates.push({ addr, priority: 1 });
                else candidates.push({ addr, priority: 2 });
            }
        }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.priority - a.priority);
    return candidates[0].addr;
}

// 获取服务器地址的辅助函数
function getServerUrl(req: Request): string {
    const protocol = req.protocol;
    const host = req.get('host') || `localhost:${process.env.PORT || 3000}`;

    // 如果是localhost访问，优先使用局域网IPv4地址
    if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
        const localIPv4 = getLocalIPv4();
        if (localIPv4) {
            return `${protocol}://${localIPv4}:${process.env.PORT || 3000}`;
        }
    }

    return `${protocol}://${host}`;
}

// 创建分享验证
const createShareValidation = [
    body('filePath').notEmpty().withMessage('文件路径不能为空'),
    body('expiresIn').optional().isInt({ min: 60, max: 86400 }).withMessage('过期时间需在60-86400秒之间'),
    body('maxDownloads').optional().isInt({ min: 1 }).withMessage('最大下载次数需大于0'),
];

// 创建文件分享(通过文件路径)
router.post('/', localOnlyMiddleware, createShareValidation, handleValidationErrors, async (req: Request, res: Response): Promise<void> => {
    try {
        const { filePath, expiresIn, maxDownloads } = req.body;

        // 限制分享路径：仅允许 output/ 和 uploads/ 目录
        const resolvedPath = path.resolve(filePath);
        const uploadsDir = path.join(process.cwd(), 'data', 'uploads');
        if (!resolvedPath.startsWith(OUTPUT_DIR + path.sep) && !resolvedPath.startsWith(uploadsDir + path.sep) && resolvedPath !== OUTPUT_DIR && resolvedPath !== uploadsDir) {
            res.status(400).json({ error: '只能分享 output/ 或 uploads/ 目录内的文件' });
            return;
        }

        // 创建分享
        const share = createShare({ filePath, expiresIn, maxDownloads });

        // 获取服务器地址(使用局域网IP)
        const serverUrl = getServerUrl(req);
        const token = String(req.query.token || '');

        // 构建分享页面URL（QR码指向分享页，有下载按钮）
        const shareUrl = `${serverUrl}/share/${share.id}?token=${encodeURIComponent(token)}`;

        // 生成二维码
        const qrCodeUrl = await QRCode.toDataURL(shareUrl, {
            width: 300,
            margin: 2,
            color: {
                dark: '#000',
                light: '#fff',
            },
        });

        // 构建响应
        const response: ShareResponse = {
            shareId: share.id,
            fileName: fixEncoding(share.fileName),
            fileSize: share.fileSize,
            downloadUrl: shareUrl,
            expiresAt: share.expiresAt,
            qrCodeUrl,
        };

        logger.info('Share created via API', { shareId: share.id, fileName: share.fileName, shareUrl });
        res.json(response);
    } catch (error) {
        logger.error('Failed to create share:', error);
        const message = error instanceof Error ? error.message : '创建分享失败';
        res.status(400).json({ error: message });
    }
});

// 按输出目录文件名创建分享（复用已有分享）
const createByFileNameValidation = [
    body('fileName').notEmpty().withMessage('文件名不能为空'),
    body('expiresIn').optional().isInt({ min: 60, max: 86400 }).withMessage('过期时间需在60-86400秒之间'),
    body('maxDownloads').optional().isInt({ min: 1 }).withMessage('最大下载次数需大于0'),
];

router.post('/file', localOnlyMiddleware, createByFileNameValidation, handleValidationErrors, async (req: Request, res: Response): Promise<void> => {
    try {
        const { fileName, expiresIn, maxDownloads } = req.body;
        const validation = validateFilePath(fileName, OUTPUT_DIR);
        if (!validation.valid) {
            res.status(400).json({ error: '无效的文件名' });
            return;
        }
        const filePath = validation.path!;

        if (!fs.existsSync(filePath)) {
            res.status(404).json({ error: '文件不存在' });
            return;
        }

        // 查找是否已有该文件的活跃分享
        const existingShares = getAllShares();
        const existing = existingShares.find(s => s.filePath === filePath && s.expiresAt > new Date());
        if (existing) {
            const serverUrl = getServerUrl(req);
            const token = String(req.query.token || '');
            const shareUrl = `${serverUrl}/share/${existing.id}?token=${encodeURIComponent(token)}`;
            const qrCodeUrl = await QRCode.toDataURL(shareUrl, { width: 300, margin: 2, color: { dark: '#000', light: '#fff' } });
            const response: ShareResponse = {
                shareId: existing.id,
                fileName: fixEncoding(existing.fileName),
                fileSize: existing.fileSize,
                downloadUrl: shareUrl,
                expiresAt: existing.expiresAt,
                qrCodeUrl,
            };
            logger.info('Share reused', { shareId: existing.id, fileName: existing.fileName });
            res.json(response);
            return;
        }

        // 创建新分享
        const share = createShare({ filePath, expiresIn, maxDownloads });
        const serverUrl = getServerUrl(req);
        const token = String(req.query.token || '');
        const shareUrl = `${serverUrl}/share/${share.id}?token=${encodeURIComponent(token)}`;
        const qrCodeUrl = await QRCode.toDataURL(shareUrl, { width: 300, margin: 2, color: { dark: '#000', light: '#fff' } });
        const response: ShareResponse = {
            shareId: share.id,
            fileName: fixEncoding(share.fileName),
            fileSize: share.fileSize,
            downloadUrl: shareUrl,
            expiresAt: share.expiresAt,
            qrCodeUrl,
        };
        logger.info('Share created by file name', { shareId: share.id, fileName: share.fileName, shareUrl });
        res.json(response);
    } catch (error) {
        logger.error('Failed to create share by file name:', error);
        const message = error instanceof Error ? error.message : '创建分享失败';
        res.status(400).json({ error: message });
    }
});

// 创建文件分享(通过文件上传)
router.post('/upload', localOnlyMiddleware, async (req: Request, res: Response): Promise<void> => {
    try {
        const multer = await import('multer');
        const path = await import('path');
        const fs = await import('fs');

        // 配置文件上传
        const uploadDir = path.join(process.cwd(), 'data', 'uploads');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        const storage = multer.diskStorage({
            destination: uploadDir,
            filename: (_req, file, cb) => {
                // 只取文件名部分，防止路径穿越
                cb(null, path.basename(file.originalname));
            }
        });

        const upload = multer.default({
            storage,
            limits: { fileSize: 100 * 1024 * 1024 } // 100MB 限制
        });

        // 处理文件上传
        upload.single('file')(req, res, async (err: any) => {
            if (err) {
                logger.error('File upload error:', err);
                res.status(400).json({ error: '文件上传失败' });
                return;
            }

            if (!req.file) {
                res.status(400).json({ error: '未选择文件' });
                return;
            }

            try {
                const parsedExpires = parseInt(req.body.expiresIn as string);
                const expiresIn = Number.isFinite(parsedExpires) ? Math.max(60, Math.min(86400, parsedExpires)) : 3600;
                const parsedMax = req.body.maxDownloads ? parseInt(req.body.maxDownloads as string) : NaN;
                const maxDownloads = Number.isFinite(parsedMax) ? Math.max(1, parsedMax) : undefined;

                // 创建分享
                const share = createShare({
                    filePath: req.file.path,
                    expiresIn,
                    maxDownloads
                });

                // 获取服务器地址(使用局域网IP)
                const serverUrl = getServerUrl(req);
                const token = String(req.query.token || '');

                // 构建分享页面URL（QR码指向分享页）
                const shareUrl = `${serverUrl}/share/${share.id}?token=${encodeURIComponent(token)}`;

                // 生成二维码
                const qrCodeUrl = await QRCode.toDataURL(shareUrl, {
                    width: 300,
                    margin: 2,
                    color: {
                        dark: '#000',
                        light: '#fff',
                    },
                });

                // 构建响应
                const response: ShareResponse = {
                    shareId: share.id,
                    fileName: fixEncoding(share.fileName),
                    fileSize: share.fileSize,
                    downloadUrl: shareUrl,
                    expiresAt: share.expiresAt,
                    qrCodeUrl,
                };

                logger.info('Share created via upload', { shareId: share.id, fileName: share.fileName, shareUrl });
                res.json(response);
            } catch (error) {
                logger.error('Failed to create share from upload:', error);
                const message = error instanceof Error ? error.message : '创建分享失败';
                res.status(400).json({ error: message });
            }
        });
    } catch (error) {
        logger.error('Upload handler error:', error);
        res.status(500).json({ error: '上传处理失败' });
    }
});

// 获取分享列表(桌面端)
router.get('/list', localOnlyMiddleware, (_req: Request, res: Response) => {
    try {
        const shares = getAllShares().map(s => ({ id: s.id, fileName: fixEncoding(s.fileName), fileSize: s.fileSize, expiresAt: s.expiresAt, downloadCount: s.downloadCount }));
        res.json({ shares });
    } catch (error) {
        logger.error('Failed to get shares:', error);
        res.status(500).json({ error: '获取分享列表失败' });
    }
});

// 获取分享详情
router.get('/:id', param('id').notEmpty(), handleValidationErrors, (req: Request, res: Response): void => {
    try {
        const shareId = req.params.id;
        const share = getShare(shareId);

        if (!share) {
            res.status(404).json({ error: '分享不存在或已过期' });
            return;
        }

        res.json({ id: share.id, shareId: share.id, fileName: fixEncoding(share.fileName), fileSize: share.fileSize, expiresAt: share.expiresAt, maxDownloads: share.maxDownloads, downloadCount: share.downloadCount });
    } catch (error) {
        logger.error('Failed to get share:', error);
        res.status(500).json({ error: '获取分享详情失败' });
    }
});

// 获取分享二维码（复用已有分享）
router.get('/:id/qr', param('id').notEmpty(), handleValidationErrors, async (req: Request, res: Response): Promise<void> => {
    try {
        const shareId = req.params.id;
        const share = getShare(shareId);

        if (!share) {
            res.status(404).json({ error: '分享不存在或已过期' });
            return;
        }

        const serverUrl = getServerUrl(req);
        const token = String(req.query.token || '');
        const shareUrl = `${serverUrl}/share/${share.id}?token=${encodeURIComponent(token)}`;
        const qrCodeUrl = await QRCode.toDataURL(shareUrl, { width: 300, margin: 2, color: { dark: '#000', light: '#fff' } });

        res.json({
            shareId: share.id,
            fileName: fixEncoding(share.fileName),
            fileSize: share.fileSize,
            downloadUrl: shareUrl,
            expiresAt: share.expiresAt,
            qrCodeUrl,
        });
    } catch (error) {
        logger.error('Failed to get share QR:', error);
        res.status(500).json({ error: '获取二维码失败' });
    }
});

// 删除分享
router.delete('/:id', localOnlyMiddleware, param('id').notEmpty(), handleValidationErrors, (req: Request, res: Response): void => {
    try {
        const shareId = req.params.id;
        const deleted = deleteShare(shareId);

        if (!deleted) {
            res.status(404).json({ error: '分享不存在' });
            return;
        }

        logger.info('Share deleted via API', { shareId });
        res.json({ success: true, message: '分享已删除' });
    } catch (error) {
        logger.error('Failed to delete share:', error);
        res.status(500).json({ error: '删除分享失败' });
    }
});

// 下载分享文件(支持移动端)
router.get('/download/:id', tokenMiddleware, param('id').notEmpty(), handleValidationErrors, (req: Request, res: Response): void => {
    try {
        const shareId = req.params.id;
        const share = getShare(shareId);

        if (!share) {
            logger.warn('Share not found or expired', { shareId, ip: req.ip });
            res.status(404).json({ error: '分享不存在或已过期' });
            return;
        }

        // 检查文件是否存在
        if (!fs.existsSync(share.filePath)) {
            logger.warn('Shared file not found', { shareId, filePath: share.filePath });
            res.status(404).json({ error: '文件不存在' });
            return;
        }

        // 原子化检查并增加下载计数
        if (!tryDownload(shareId)) {
            logger.warn('Share download denied (max reached or expired)', { shareId, ip: req.ip });
            res.status(403).json({ error: '已达到最大下载次数或分享已过期' });
            return;
        }

        // 强制下载：设置 Content-Type 和 Content-Disposition（支持中文文件名）
        const fixedFileName = fixEncoding(share.fileName);
        const encodedFilename = encodeURIComponent(fixedFileName).replace(/['()]/g, escape).replace(/\*/g, '%2A');
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${encodedFilename}"; filename*=UTF-8''${encodedFilename}`);
        res.sendFile(share.filePath, (err) => {
            if (err) {
                logger.error('Download error:', err);
                return;
            }
            logger.info('File downloaded via share', {
                shareId,
                fileName: share.fileName,
                ip: req.ip,
            });
        });
    } catch (error) {
        logger.error('Failed to download share:', error);
        res.status(500).json({ error: '下载失败' });
    }
});

export default router;
