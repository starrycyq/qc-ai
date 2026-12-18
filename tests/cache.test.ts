import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { cache } from '../src/utils/cache';

describe('cache > CacheManager', () => {
    // 用 fake timers 推进时间，避免依赖真实 setTimeout 等待导致 CI 抖动
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(1000));
        cache.clear();
    });

    afterEach(() => {
        // 恢复真实时间，防止 fake time 泄漏到其他测试文件
        vi.useRealTimers();
    });

    test('应该设置和获取缓存', () => {
        cache.set('key1', 'value1');
        const value = cache.get<string>('key1');
        expect(value).toBe('value1');
    });

    test('应该返回 null 当 key 不存在', () => {
        const value = cache.get<string>('nonexistent');
        expect(value).toBeNull();
    });

    test('应该支持自定义 TTL', () => {
        cache.set('short-lived', 'data', 100); // 100ms TTL，expiresAt = 1000 + 100 = 1100
        expect(cache.get('short-lived')).toBe('data');
        vi.setSystemTime(new Date(1150)); // 推进至 TTL 过期之后
        expect(cache.get('short-lived')).toBeNull();
    });

    test('应该删除缓存条目', () => {
        cache.set('to-delete', 'data');
        expect(cache.get('to-delete')).toBe('data');
        cache.delete('to-delete');
        expect(cache.get('to-delete')).toBeNull();
    });

    test('应该清空所有缓存', () => {
        cache.set('key1', 'value1');
        cache.set('key2', 'value2');
        cache.clear();
        expect(cache.get('key1')).toBeNull();
        expect(cache.get('key2')).toBeNull();
    });

    test('应该检查 key 是否存在', () => {
        cache.set('exists', 'data');
        expect(cache.has('exists')).toBe(true);
        expect(cache.has('not-exists')).toBe(false);
    });

    test('应该返回缓存统计', () => {
        cache.set('key1', 'value1');
        cache.get('key1'); // hit
        cache.get('miss'); // miss

        const stats = cache.getStats();
        expect(stats.totalEntries).toBe(1);
        expect(stats.totalHits).toBeGreaterThanOrEqual(1);
        expect(stats.totalMisses).toBeGreaterThanOrEqual(1);
    });

    test('应该清理过期条目', () => {
        cache.set('expired', 'data', 1); // 1ms TTL，expiresAt = 1000 + 1 = 1001
        vi.setSystemTime(new Date(1010)); // 推进至过期之后
        const cleaned = cache.cleanup();
        expect(cleaned).toBeGreaterThanOrEqual(1);
        expect(cache.get('expired')).toBeNull();
    });

    test('应该支持复杂对象', () => {
        const complexObj = {
            name: 'test',
            nested: { a: 1, b: [1, 2, 3] },
            date: new Date().toISOString(),
        };
        cache.set('complex', complexObj);
        const retrieved = cache.get<typeof complexObj>('complex');
        expect(retrieved).toEqual(complexObj);
    });

    test('应该覆盖已存在的 key', () => {
        cache.set('override', 'original');
        cache.set('override', 'updated');
        expect(cache.get('override')).toBe('updated');
    });
});
