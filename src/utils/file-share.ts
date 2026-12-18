/**
 * 文件分享管理器
 * 管理文件分享记录,支持过期清理
 */

import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { FileShare, CreateShareRequest } from '../types/index';
import { logger } from './logger';
import { atomicWriteSync } from './store';

// 数据目录
const DATA_DIR = path.join(process.env.QC_DATA_DIR || process.cwd(), 'data');
const SHARES_FILE = path.join(DATA_DIR, 'shares.json');

// 分享记录存储
let shares: Map<string, FileShare> = new Map();

/**
 * 初始化分享管理器
 */
export function initShareManager(): void {
    loadShares();
    startCleanupTimer();
}

/**
 * 从文件加载分享记录
 */
function loadShares(): void {
    try {
        if (!fs.existsSync(SHARES_FILE)) {
            shares = new Map();
            return;
        }

        const data = fs.readFileSync(SHARES_FILE, 'utf-8');
        const sharesArray = JSON.parse(data);
        if (!Array.isArray(sharesArray)) {
            logger.error('shares.json is not an array, resetting');
            shares = new Map();
            return;
        }

        // 过滤已过期的分享
        const now = new Date();
        shares = new Map(
            sharesArray
                .filter((s: FileShare) => new Date(s.expiresAt) > now)
                .map((s: FileShare) => [s.id, { ...s, createdAt: new Date(s.createdAt), expiresAt: new Date(s.expiresAt) }])
        );

        logger.info(`Loaded ${shares.size} active shares`);
    } catch (error) {
        logger.error('Failed to load shares:', error);
        shares = new Map();
    }
}

/**
 * 保存分享记录到文件
 */
function saveShares(): void {
    try {
        if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true });
        }

        const sharesArray = Array.from(shares.values());
        atomicWriteSync(SHARES_FILE, JSON.stringify(sharesArray, null, 2));
    } catch (error) {
        logger.error('Failed to save shares:', error);
    }
}

/**
 * 生成短分享ID (8位)
 */
function generateShareId(): string {
    let id: string;
    do {
        id = uuidv4().substring(0, 12);
    } while (shares.has(id));
    return id;
}

/**
 * 创建文件分享
 */
export function createShare(request: CreateShareRequest): FileShare {
    const { filePath, expiresIn = 3600, maxDownloads } = request;

    // 验证文件存在
    if (!fs.existsSync(filePath)) {
        throw new Error('文件不存在');
    }

    // 获取文件信息
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
        throw new Error('只能分享文件,不能分享目录');
    }

    // 创建分享记录
    const id = generateShareId();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresIn * 1000);

    const share: FileShare = {
        id,
        filePath,
        fileName: path.basename(filePath),
        fileSize: stat.size,
        createdAt: now,
        expiresAt,
        downloadCount: 0,
        maxDownloads,
    };

    shares.set(id, share);
    saveShares();

    logger.info('Share created', { shareId: id, fileName: share.fileName, expiresAt });

    return share;
}

/**
 * 获取分享记录
 */
export function getShare(shareId: string): FileShare | null {
    const share = shares.get(shareId);

    if (!share) {
        return null;
    }

    // 检查是否过期
    if (new Date() > share.expiresAt) {
        shares.delete(shareId);
        saveShares();
        return null;
    }

    return share;
}

/**
 * 原子化下载：先检查并自增计数，返回是否允许下载
 */
export function tryDownload(shareId: string): boolean {
    const share = shares.get(shareId);
    if (!share) return false;
    if (new Date() > share.expiresAt) { shares.delete(shareId); saveShares(); return false; }
    if (share.maxDownloads && share.downloadCount >= share.maxDownloads) return false;
    share.downloadCount++;
    if (share.maxDownloads && share.downloadCount >= share.maxDownloads) {
        shares.delete(shareId);
        logger.info('Share reached max downloads', { shareId, maxDownloads: share.maxDownloads });
    }
    saveShares();
    return true;
}

/**
 * 增加下载计数
 */
export function incrementDownloadCount(shareId: string): boolean {
    const share = shares.get(shareId);

    if (!share) {
        return false;
    }

    share.downloadCount++;

    // 检查是否达到最大下载次数
    if (share.maxDownloads && share.downloadCount >= share.maxDownloads) {
        shares.delete(shareId);
        logger.info('Share reached max downloads', { shareId, maxDownloads: share.maxDownloads });
    }

    saveShares();
    return true;
}

/**
 * 删除分享
 */
export function deleteShare(shareId: string): boolean {
    const deleted = shares.delete(shareId);
    if (deleted) {
        saveShares();
        logger.info('Share deleted', { shareId });
    }
    return deleted;
}

/**
 * 获取所有分享列表
 */
export function getAllShares(): FileShare[] {
    // 过滤已过期的分享
    const now = new Date();
    const activeShares = Array.from(shares.values()).filter(s => s.expiresAt > now);

    // 清理过期分享
    if (activeShares.length < shares.size) {
        shares = new Map(activeShares.map(s => [s.id, s]));
        saveShares();
    }

    return activeShares.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * 清理过期分享
 */
function cleanupExpiredShares(): void {
    const now = new Date();
    let cleaned = 0;

    for (const [id, share] of shares.entries()) {
        if (now > share.expiresAt) {
            shares.delete(id);
            cleaned++;
        }
    }

    if (cleaned > 0) {
        saveShares();
        logger.info(`Cleaned ${cleaned} expired shares`);
    }
}

/**
 * 启动定时清理任务
 */
function startCleanupTimer(): void {
    // 每5分钟清理一次
    setInterval(cleanupExpiredShares, 5 * 60 * 1000);
}
