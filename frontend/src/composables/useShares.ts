/**
 * 文件分享
 */
import { ref } from 'vue';
import { shareApi } from '../utils/api';
import type { ShareItem, ShareCreateResult } from '../types/api';
import { useToast } from './useToast';

const shares = ref<ShareItem[]>([]);
const shareCache = new Map<string, ShareCreateResult>();

async function loadShares() {
    try {
        shares.value = await shareApi.list();
    } catch {
        shares.value = [];
    }
}

async function deleteShare(id: string) {
    const { success, error } = useToast();
    if (!confirm('确定删除此分享?')) return;
    try {
        await shareApi.del(id);
        success('已删除');
        shareCache.clear();
        await loadShares();
    } catch (e) {
        error((e as Error).message);
    }
}

async function createShare(file: File, expiresIn: number, maxDownloads?: number): Promise<ShareCreateResult> {
    const { success, error } = useToast();
    try {
        const result = await shareApi.upload(file, expiresIn, maxDownloads);
        success('分享创建成功');
        await loadShares();
        return result;
    } catch (e) {
        error((e as Error).message);
        throw e;
    }
}

async function createShareByFileName(fileName: string, expiresIn = 3600): Promise<ShareCreateResult> {
    const { success, error } = useToast();
    const cached = shareCache.get(fileName);
    if (cached) {
        if (new Date(cached.expiresAt) > new Date()) {
            return cached;
        }
        shareCache.delete(fileName);
    }
    const now = new Date();
    for (const [key, val] of shareCache) {
        if (new Date(val.expiresAt) <= now) shareCache.delete(key);
    }
    try {
        const result = await shareApi.createByFileName(fileName, expiresIn);
        shareCache.set(fileName, result);
        success('分享创建成功');
        await loadShares();
        return result;
    } catch (e) {
        error((e as Error).message);
        throw e;
    }
}

export function useShares() {
    return { shares, loadShares, deleteShare, createShare, createShareByFileName };
}
