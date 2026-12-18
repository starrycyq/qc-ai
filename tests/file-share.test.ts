/**
 * file-share.ts 单元测试
 * 覆盖 createShare / getShare / incrementDownloadCount / deleteShare / getAllShares
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

// 切换到独立临时目录以隔离 data/ 目录
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-fileshare-'));
const ORIGINAL_CWD = process.cwd();
process.chdir(TMP_ROOT);

const {
    createShare,
    getShare,
    incrementDownloadCount,
    deleteShare,
    getAllShares,
} = await import('../src/utils/file-share');

const DATA_DIR = path.join(TMP_ROOT, 'data');
const TEST_FILE = path.join(TMP_ROOT, 'sample.txt');
const TEST_DIR = path.join(TMP_ROOT, 'subdir');

beforeAll(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(TEST_FILE, 'hello-share', 'utf-8');
    fs.mkdirSync(TEST_DIR, { recursive: true });
});

afterAll(() => {
    try { process.chdir(ORIGINAL_CWD); } catch { /* ignore */ }
    try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
});

beforeEach(() => {
    // 清空当前所有未过期分享，保证测试隔离
    for (const s of getAllShares()) {
        deleteShare(s.id);
    }
});

afterEach(() => {
    for (const s of getAllShares()) {
        deleteShare(s.id);
    }
});

describe('file-share > createShare', () => {
    test('文件不存在应抛出错误', () => {
        expect(() => createShare({ filePath: path.join(TMP_ROOT, 'nope.txt') })).toThrow('文件不存在');
    });

    test('目录应抛出错误', () => {
        expect(() => createShare({ filePath: TEST_DIR })).toThrow('不能分享目录');
    });

    test('成功创建应返回完整分享记录', () => {
        const share = createShare({ filePath: TEST_FILE });
        expect(share.id).toHaveLength(12);
        expect(share.filePath).toBe(TEST_FILE);
        expect(share.fileName).toBe('sample.txt');
        expect(share.fileSize).toBe('hello-share'.length);
        expect(share.downloadCount).toBe(0);
        expect(share.createdAt).toBeInstanceOf(Date);
        expect(share.expiresAt).toBeInstanceOf(Date);
    });

    test('expiresIn 应正确计算过期时间', () => {
        const before = Date.now();
        const share = createShare({ filePath: TEST_FILE, expiresIn: 60 });
        const after = Date.now();
        const expiryMs = share.expiresAt.getTime();
        // 60 秒后，允许创建调用的微小耗时
        expect(expiryMs).toBeGreaterThanOrEqual(before + 60 * 1000);
        expect(expiryMs).toBeLessThanOrEqual(after + 60 * 1000);
    });

    test('应支持 maxDownloads 限制', () => {
        const share = createShare({ filePath: TEST_FILE, maxDownloads: 2 });
        expect(share.maxDownloads).toBe(2);
    });
});

describe('file-share > getShare', () => {
    test('不存在应返回 null', () => {
        expect(getShare('unknown-id')).toBeNull();
    });

    test('存在且未过期应返回记录', () => {
        const created = createShare({ filePath: TEST_FILE, expiresIn: 3600 });
        const got = getShare(created.id);
        expect(got).not.toBeNull();
        expect(got!.id).toBe(created.id);
    });

    test('过期应返回 null 并删除记录', () => {
        const created = createShare({ filePath: TEST_FILE, expiresIn: 0 });
        // expiresAt 约等于 now，稍等确保过期
        return new Promise<void>((resolve) => {
            setTimeout(() => {
                expect(getShare(created.id)).toBeNull();
                resolve();
            }, 10);
        });
    });
});

describe('file-share > incrementDownloadCount', () => {
    test('不存在应返回 false', () => {
        expect(incrementDownloadCount('ghost')).toBe(false);
    });

    test('存在应自增计数并返回 true', () => {
        const created = createShare({ filePath: TEST_FILE });
        expect(incrementDownloadCount(created.id)).toBe(true);
        expect(getShare(created.id)!.downloadCount).toBe(1);
    });

    test('达到 maxDownloads 应自动删除', () => {
        const created = createShare({ filePath: TEST_FILE, maxDownloads: 1 });
        expect(incrementDownloadCount(created.id)).toBe(true);
        expect(getShare(created.id)).toBeNull();
    });
});

describe('file-share > deleteShare', () => {
    test('存在应删除并返回 true', () => {
        const created = createShare({ filePath: TEST_FILE });
        expect(deleteShare(created.id)).toBe(true);
        expect(getShare(created.id)).toBeNull();
    });

    test('不存在应返回 false', () => {
        expect(deleteShare('ghost')).toBe(false);
    });
});

describe('file-share > getAllShares', () => {
    test('应返回所有未过期分享并按创建时间倒序', () => {
        const a = createShare({ filePath: TEST_FILE, expiresIn: 3600 });
        // 确保创建时间有差异
        const b = createShare({ filePath: TEST_FILE, expiresIn: 3600 });
        const all = getAllShares();
        expect(all.length).toBeGreaterThanOrEqual(2);
        // 倒序：后创建的在前
        const idxA = all.findIndex(s => s.id === a.id);
        const idxB = all.findIndex(s => s.id === b.id);
        expect(idxB).toBeLessThan(idxA);
    });

    test('过期分享应被过滤清理', () => {
        const valid = createShare({ filePath: TEST_FILE, expiresIn: 3600 });
        const expired = createShare({ filePath: TEST_FILE, expiresIn: 0 });
        return new Promise<void>((resolve) => {
            setTimeout(() => {
                const all = getAllShares();
                expect(all.some(s => s.id === valid.id)).toBe(true);
                expect(all.some(s => s.id === expired.id)).toBe(false);
                resolve();
            }, 10);
        });
    });
});
