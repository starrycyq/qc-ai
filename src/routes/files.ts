/**
 * 文件相关 API 路由
 */

import { Router, Request, Response } from 'express';
import { param } from 'express-validator';
import fs from 'fs';
import path from 'path';
const fsp = fs.promises;
import ExcelJS from 'exceljs';
import { handleValidationErrors, tokenMiddleware, localOnlyMiddleware } from '../utils/middleware';
import { validateFilePath, isValidExtension } from '../utils/security';
import { cleanOutputDir, OUTPUT_DIR } from '../utils/executor';
import { logger } from '../utils/logger';
import { fixEncoding } from '../utils/encoding';
import { FileInfo } from '../types/index';

const router = Router();

const downloadValidation = [
    param('filename').notEmpty().isLength({ max: 255 }).withMessage('文件名不能为空或过长'),
];

router.get('/download/:filename', tokenMiddleware, downloadValidation, handleValidationErrors, (req: Request, res: Response): void => {
    try {
        const filename = req.params.filename as string;
        const validation = validateFilePath(filename, OUTPUT_DIR);

        if (!validation.valid) {
            logger.warn('Invalid file download attempt', {
                filename: filename,
                ip: req.ip,
                error: validation.error,
            });
            res.status(403).json({ error: validation.error });
            return;
        }

        if (!validation.path || !fs.existsSync(validation.path)) {
            res.status(404).json({ error: '文件不存在' });
            return;
        }

        const ext = path.extname(validation.basename || '').toLowerCase();
        if (!isValidExtension(ext)) {
            logger.warn('Blocked download of disallowed file type', {
                filename: validation.basename,
                ip: req.ip,
            });
            res.status(403).json({ error: '不允许的文件类型' });
            return;
        }

        logger.info('File downloaded', { filename: validation.basename, ip: req.ip });
        const basename = fixEncoding(validation.basename || 'download');
        const encodedFilename = encodeURIComponent(basename).replace(/['()]/g, escape).replace(/\*/g, '%2A');
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${encodedFilename}"; filename*=UTF-8''${encodedFilename}`);
        res.sendFile(validation.path);
    } catch (error) {
        logger.error('Download error:', error);
        res.status(500).json({ error: '下载失败' });
    }
});

// ===== 文件预览端点 =====

const PREVIEW_EXTENSIONS = {
    IMAGE: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'],
    EXCEL: ['.xlsx', '.xls'],
    PDF: ['.pdf'],
};

router.get('/preview/image/:filename', tokenMiddleware, downloadValidation, handleValidationErrors, (req: Request, res: Response): void => {
    try {
        const filename = req.params.filename as string;
        const validation = validateFilePath(filename, OUTPUT_DIR);
        if (!validation.valid || !validation.path || !fs.existsSync(validation.path)) {
            res.status(404).json({ error: '文件不存在' });
            return;
        }
        const ext = path.extname(validation.basename || '').toLowerCase();
        if (!PREVIEW_EXTENSIONS.IMAGE.includes(ext)) {
            res.status(403).json({ error: '不支持的图片格式' });
            return;
        }
        const mimeMap: Record<string, string> = {
            '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
            '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
        };
        res.type(mimeMap[ext] || 'application/octet-stream');
        res.sendFile(validation.path);
    } catch (error) {
        logger.error('Image preview error:', error);
        res.status(500).json({ error: '预览失败' });
    }
});

router.get('/preview/excel/:filename', tokenMiddleware, downloadValidation, handleValidationErrors, async (req: Request, res: Response): Promise<void> => {
    try {
        const filename = req.params.filename as string;
        const validation = validateFilePath(filename, OUTPUT_DIR);
        if (!validation.valid || !validation.path || !fs.existsSync(validation.path)) {
            res.status(404).json({ error: '文件不存在' });
            return;
        }
        const ext = path.extname(validation.basename || '').toLowerCase();
        if (!PREVIEW_EXTENSIONS.EXCEL.includes(ext)) {
            res.status(403).json({ error: '不支持的 Excel 格式' });
            return;
        }
        try {
            const workbook = new ExcelJS.Workbook();
            await workbook.xlsx.readFile(validation.path);
            const worksheet = workbook.worksheets[0];
            if (!worksheet) {
                res.status(200).send('<html><body><p>工作簿为空</p></body></html>');
                return;
            }
            let html = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">';
            html += '<style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc}table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:8px 12px;border:1px solid #e2e8f0;text-align:left;max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}th{background:#059669;color:white;font-weight:500;position:sticky;top:0;z-index:1}tr:nth-child(even){background:#f1f5f9}tr:hover{background:#e2e8f0}</style></head>';
            html += '<body><div style="overflow-x:auto"><table><thead><tr>';
            const headers: string[] = [];
            worksheet.getRow(1).eachCell({ includeEmpty: true }, (cell: { value?: unknown }) => {
                const h = cell.value?.toString() || '';
                headers.push(h);
                html += `<th>${h.replace(/</g, '&lt;')}</th>`;
            });
            html += '</tr></thead><tbody>';
            const rowCount = Math.min(worksheet.rowCount, 1000);
            const colCount = Math.min(headers.length, 50);
            for (let i = 2; i <= rowCount; i++) {
                html += '<tr>';
                for (let j = 1; j <= colCount; j++) {
                    const cell = worksheet.getCell(i, j);
                    const val = cell.value?.toString() || '';
                    html += `<td>${val.replace(/</g, '&lt;')}</td>`;
                }
                html += '</tr>';
            }
            html += '</tbody></table></div></body></html>';
            res.type('html').send(html);
        } catch {
            res.type('html').send('<html><body><p>Excel 解析失败，请下载后查看</p></body></html>');
        }
    } catch (error) {
        logger.error('Excel preview error:', error);
        res.status(500).json({ error: '预览失败' });
    }
});

router.get('/preview/pdf/:filename', tokenMiddleware, downloadValidation, handleValidationErrors, (req: Request, res: Response): void => {
    try {
        const filename = req.params.filename as string;
        const validation = validateFilePath(filename, OUTPUT_DIR);
        if (!validation.valid || !validation.path || !fs.existsSync(validation.path)) {
            res.status(404).json({ error: '文件不存在' });
            return;
        }
        const ext = path.extname(validation.basename || '').toLowerCase();
        if (!PREVIEW_EXTENSIONS.PDF.includes(ext)) {
            res.status(403).json({ error: '不支持的 PDF 格式' });
            return;
        }
        const previewToken = encodeURIComponent(String(req.query.token || ''));
        const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>PDF 预览</title><style>body{margin:0;background:#e2e8f0;display:flex;flex-direction:column;align-items:center;min-height:100vh}embed{width:100%;height:100vh;border:none}</style></head><body><embed src="/api/download/${encodeURIComponent(filename)}?token=${previewToken}#toolbar=1" type="application/pdf"></body></html>`;
        res.type('html').send(html);
    } catch (error) {
        logger.error('PDF preview error:', error);
        res.status(500).json({ error: '预览失败' });
    }
});

router.get('/output', tokenMiddleware, async (_req: Request, res: Response): Promise<void> => {
    try {
        if (!fs.existsSync(OUTPUT_DIR)) {
            res.json({ files: [] });
            return;
        }

        const entries = await fsp.readdir(OUTPUT_DIR);
        const files: FileInfo[] = [];
        for (const f of entries) {
            if (f.startsWith('.')) continue;
            try {
                const stat = await fsp.stat(path.join(OUTPUT_DIR, f));
                files.push({
                    name: fixEncoding(f),
                    size: stat.size,
                    createdAt: stat.birthtime,
                    modifiedAt: stat.mtime,
                });
            } catch { }
        }
        files.sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime());

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.json({ files });
    } catch (error) {
        logger.error('Failed to list output files:', error);
        res.status(500).json({ error: '获取文件列表失败' });
    }
});

router.post('/output/clean', tokenMiddleware, async (_req: Request, res: Response) => {
    try {
        const result = await cleanOutputDir();
        res.json(result);
    } catch (error) {
        logger.error('Failed to clean output directory:', error);
        res.status(500).json({ error: '清理失败' });
    }
});

router.post('/upload', localOnlyMiddleware, async (req: Request, res: Response): Promise<void> => {
    try {
        const multer = (await import('multer')).default;

        const storage = multer.diskStorage({
            destination: OUTPUT_DIR,
            filename: (_req, file, cb) => cb(null, path.basename(file.originalname)),
        });

        const upload = multer({
            storage,
            limits: { fileSize: 100 * 1024 * 1024 },
        });

        upload.single('file')(req, res, (err: any) => {
            if (err) {
                logger.error('File upload error:', err);
                res.status(400).json({ error: '文件上传失败' });
                return;
            }
            if (!req.file) {
                res.status(400).json({ error: '未选择文件' });
                return;
            }
            logger.info('File uploaded to output', { filename: req.file.originalname, size: req.file.size });
            res.json({
                success: true,
                fileName: fixEncoding(req.file.originalname),
                size: req.file.size,
            });
        });
    } catch (error) {
        logger.error('Upload handler error:', error);
        res.status(500).json({ error: '上传处理失败' });
    }
});

export default router;
