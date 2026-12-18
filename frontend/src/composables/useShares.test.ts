import { describe, it, expect, vi, beforeEach } from 'vitest';

// 使用 vi.hoisted 创建稳定的 mock 引用，resetModules 后仍可控制
const mocks = vi.hoisted(() => ({
    list: vi.fn(),
    createByFileName: vi.fn(),
    upload: vi.fn(),
    del: vi.fn(),
    get: vi.fn(),
    getQr: vi.fn(),
}));

vi.mock('../utils/api', () => ({
    shareApi: mocks,
}));

vi.mock('./useToast', () => ({
    useToast: () => ({
        success: vi.fn(),
        error: vi.fn(),
        warning: vi.fn(),
        info: vi.fn(),
        showToast: vi.fn(),
        toasts: { value: [] },
    }),
}));

function makeResult(id: string, fileName: string, expiresAt: string) {
    return {
        id,
        fileName,
        fileSize: 100,
        expiresAt,
        downloadUrl: `http://example.com/${id}`,
        qrCodeUrl: `http://example.com/${id}/qr`,
    };
}

describe('useShares', () => {
    let useSharesMod: typeof import('./useShares');

    beforeEach(async () => {
        // 重置 mock 调用计数和实现
        mocks.list.mockReset();
        mocks.createByFileName.mockReset();
        mocks.upload.mockReset();
        mocks.del.mockReset();
        mocks.list.mockResolvedValue([]);
        // 重置 useShares 模块状态（shareCache）
        vi.resetModules();
        useSharesMod = await import('./useShares');
    });

    it('未过期缓存命中时返回缓存且不调用 API', async () => {
        const future = new Date(Date.now() + 3600_000).toISOString();
        mocks.createByFileName.mockResolvedValue(
            makeResult('1', 'cache-hit.txt', future),
        );
        const { createShareByFileName } = useSharesMod.useShares();
        const r1 = await createShareByFileName('cache-hit.txt');
        const r2 = await createShareByFileName('cache-hit.txt');
        expect(r1).toBe(r2);
        expect(mocks.createByFileName).toHaveBeenCalledTimes(1);
    });

    it('缓存条目过期时重新调用 API', async () => {
        const past = new Date(Date.now() - 1000).toISOString();
        mocks.createByFileName.mockResolvedValue(
            makeResult('2', 'expired.txt', past),
        );
        const { createShareByFileName } = useSharesMod.useShares();
        await createShareByFileName('expired.txt');
        await createShareByFileName('expired.txt');
        expect(mocks.createByFileName).toHaveBeenCalledTimes(2);
    });

    it('TTL 清理循环删除其他过期条目', async () => {
        const past = new Date(Date.now() - 1000).toISOString();
        const future = new Date(Date.now() + 3600_000).toISOString();
        const { createShareByFileName } = useSharesMod.useShares();

        // 1. 缓存一个已过期条目
        mocks.createByFileName.mockResolvedValueOnce(
            makeResult('3', 'ttl-expired.txt', past),
        );
        await createShareByFileName('ttl-expired.txt');

        // 2. 请求不同文件，触发清理循环删除 ttl-expired.txt
        mocks.createByFileName.mockResolvedValueOnce(
            makeResult('4', 'ttl-other.txt', future),
        );
        await createShareByFileName('ttl-other.txt');

        // 3. ttl-expired.txt 已被清理，应再次调用 API
        mocks.createByFileName.mockResolvedValueOnce(
            makeResult('5', 'ttl-expired.txt', future),
        );
        await createShareByFileName('ttl-expired.txt');

        expect(mocks.createByFileName).toHaveBeenCalledTimes(3);
    });

    it('loadShares 成功时填充 shares', async () => {
        const data = [
            { id: 's1', fileName: 'a.txt', fileSize: 1, expiresAt: '2099-01-01', downloadCount: 0 },
        ];
        mocks.list.mockResolvedValue(data as any);
        const { shares, loadShares } = useSharesMod.useShares();
        await loadShares();
        expect(shares.value).toEqual(data);
    });

    it('loadShares 失败时 shares 置空', async () => {
        mocks.list.mockRejectedValue(new Error('network'));
        const { shares, loadShares } = useSharesMod.useShares();
        shares.value = [{ id: 'old', fileName: 'x', fileSize: 1, expiresAt: '', downloadCount: 0 }];
        await loadShares();
        expect(shares.value).toEqual([]);
    });

    it('createShareByFileName 失败时抛出错误', async () => {
        mocks.createByFileName.mockRejectedValue(new Error('upload failed'));
        const { createShareByFileName } = useSharesMod.useShares();
        await expect(createShareByFileName('fail.txt')).rejects.toThrow('upload failed');
    });

    it('createShare 上传成功返回结果', async () => {
        const future = new Date(Date.now() + 3600_000).toISOString();
        mocks.upload.mockResolvedValue(
            makeResult('6', 'upload.txt', future),
        );
        const { createShare } = useSharesMod.useShares();
        const file = new File(['content'], 'upload.txt', { type: 'text/plain' });
        const result = await createShare(file, 3600);
        expect(result.id).toBe('6');
        expect(mocks.upload).toHaveBeenCalledWith(file, 3600, undefined);
    });

    it('createShare 支持 maxDownloads 参数', async () => {
        const future = new Date(Date.now() + 3600_000).toISOString();
        mocks.upload.mockResolvedValue(
            makeResult('7', 'upload2.txt', future),
        );
        const { createShare } = useSharesMod.useShares();
        const file = new File(['content'], 'upload2.txt', { type: 'text/plain' });
        await createShare(file, 7200, 5);
        expect(mocks.upload).toHaveBeenCalledWith(file, 7200, 5);
    });

    it('createShare 上传失败时抛出错误', async () => {
        mocks.upload.mockRejectedValue(new Error('upload error'));
        const { createShare } = useSharesMod.useShares();
        const file = new File(['x'], 'fail.txt', { type: 'text/plain' });
        await expect(createShare(file, 3600)).rejects.toThrow('upload error');
    });

    describe('deleteShare', () => {
        it('确认后调用 API 删除并刷新列表', async () => {
            vi.stubGlobal('confirm', () => true);
            mocks.del.mockResolvedValue({ success: true });
            mocks.list.mockResolvedValue([]);
            const { deleteShare } = useSharesMod.useShares();
            await deleteShare('share-1');
            expect(mocks.del).toHaveBeenCalledWith('share-1');
            expect(mocks.list).toHaveBeenCalled();
            vi.unstubAllGlobals();
        });

        it('取消确认时不调用删除 API', async () => {
            vi.stubGlobal('confirm', () => false);
            const { deleteShare } = useSharesMod.useShares();
            await deleteShare('share-1');
            expect(mocks.del).not.toHaveBeenCalled();
            vi.unstubAllGlobals();
        });

        it('删除 API 失败时不抛出（错误由 toast 处理）', async () => {
            vi.stubGlobal('confirm', () => true);
            mocks.del.mockRejectedValue(new Error('delete failed'));
            const { deleteShare } = useSharesMod.useShares();
            // deleteShare 内部 catch 调用 error toast，不重新抛出
            await expect(deleteShare('share-1')).resolves.toBeUndefined();
            vi.unstubAllGlobals();
        });
    });
});
