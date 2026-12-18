/**
 * 缓存管理模块
 * 用于缓存 System Prompt、常用数据等
 */

import { logger } from './logger';

interface CacheEntry<T> {
    data: T;
    createdAt: number;
    expiresAt: number;
    hits: number;
}

interface CacheStats {
    totalEntries: number;
    totalHits: number;
    totalMisses: number;
    hitRate: number;
}

class CacheManager {
    private cache = new Map<string, CacheEntry<unknown>>();
    private stats = {
        hits: 0,
        misses: 0,
    };

    private defaultTTL: number;
    private maxEntries: number;

    constructor(defaultTTL: number = 5 * 60 * 1000, maxEntries: number = 100) {
        this.defaultTTL = defaultTTL;
        this.maxEntries = maxEntries;
    }

    set<T>(key: string, data: T, ttl?: number): void {
        const now = Date.now();
        const expiresAt = now + (ttl || this.defaultTTL);

        // LRU: 已存在则先删（稍后 set 移到末尾）；新增且超限则淘汰最久未访问
        if (this.cache.has(key)) {
            this.cache.delete(key);
        } else if (this.cache.size >= this.maxEntries) {
            this.evictOldest();
        }

        this.cache.set(key, {
            data,
            createdAt: now,
            expiresAt,
            hits: 0,
        });

        logger.debug(`Cache set: ${key}`);
    }

    get<T>(key: string): T | null {
        const entry = this.cache.get(key) as CacheEntry<T> | undefined;

        if (!entry) {
            this.stats.misses++;
            return null;
        }

        if (Date.now() > entry.expiresAt) {
            this.cache.delete(key);
            this.stats.misses++;
            return null;
        }

        // LRU touch: 移到末尾（保留原 createdAt/expiresAt，TTL 不变）
        this.cache.delete(key);
        this.cache.set(key, entry);
        entry.hits++;
        this.stats.hits++;

        return entry.data;
    }

    has(key: string): boolean {
        const entry = this.cache.get(key);
        if (!entry) return false;

        if (Date.now() > entry.expiresAt) {
            this.cache.delete(key);
            return false;
        }

        return true;
    }

    delete(key: string): boolean {
        return this.cache.delete(key);
    }

    clear(): void {
        this.cache.clear();
        this.stats.hits = 0;
        this.stats.misses = 0;
        logger.info('Cache cleared');
    }

    getStats(): CacheStats {
        const totalRequests = this.stats.hits + this.stats.misses;
        return {
            totalEntries: this.cache.size,
            totalHits: this.stats.hits,
            totalMisses: this.stats.misses,
            hitRate: totalRequests > 0 ? this.stats.hits / totalRequests : 0,
        };
    }

    private evictOldest(): void {
        // LRU: Map 按插入顺序，第一个是最久未访问
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey !== undefined) {
            this.cache.delete(oldestKey);
            logger.debug(`Evicted LRU cache entry: ${oldestKey}`);
        }
    }

    cleanup(): number {
        const now = Date.now();
        let cleaned = 0;

        for (const [key, entry] of this.cache.entries()) {
            if (now > entry.expiresAt) {
                this.cache.delete(key);
                cleaned++;
            }
        }

        if (cleaned > 0) {
            logger.info(`Cleaned up ${cleaned} expired cache entries`);
        }

        return cleaned;
    }
}

export const cache = new CacheManager();


setInterval(() => {
    cache.cleanup();
}, 60 * 1000);
