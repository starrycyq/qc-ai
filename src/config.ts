/**
 * 集中配置模块
 * 从环境变量读取所有配置，提供类型安全的访问
 */

export function parseEnvInt(value: string | undefined, defaultValue: number, min?: number, max?: number): number {
    if (value !== undefined && value !== '' && !/^\d+$/.test(value)) return defaultValue;
    const parsed = parseInt(value || String(defaultValue), 10);
    if (isNaN(parsed)) return defaultValue;
    if (min !== undefined && parsed < min) return min;
    if (max !== undefined && parsed > max) return max;
    return parsed;
}

export const config = {
    // 服务器配置
    port: parseEnvInt(process.env.PORT, 3000, 1, 65535),
    nodeEnv: process.env.NODE_ENV || 'development',
    logLevel: process.env.LOG_LEVEL || 'info',

    // 速率限制
    rateLimit: {
        windowMs: parseEnvInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
        max: parseEnvInt(process.env.RATE_LIMIT_MAX, 100, 1),
    },

    // 执行速率限制
    executeRateLimit: {
        windowMs: parseEnvInt(process.env.EXECUTE_RATE_LIMIT_WINDOW_MS, 60 * 1000),
        max: parseEnvInt(process.env.EXECUTE_RATE_LIMIT_MAX, 10, 1),
    },

    // 代码执行配置
    execution: {
        timeoutMs: parseEnvInt(process.env.CODE_EXECUTION_TIMEOUT, 30000, 1000, 300000),
        maxMemoryMb: parseEnvInt(process.env.CODE_EXECUTION_MEMORY_LIMIT, 128, 16, 1024),
        maxCodeLength: parseEnvInt(process.env.MAX_CODE_LENGTH, 100000, 1000, 1000000),
    },

    // 聊天配置
    chat: {
        maxHistory: parseEnvInt(process.env.MAX_CHAT_HISTORY, 1000, 10, 100000),
        maxContextMessages: parseEnvInt(process.env.MAX_CONTEXT_MESSAGES, 20, 1, 100),
    },

    // 快照配置
    snapshot: {
        retentionDays: parseEnvInt(process.env.SNAPSHOT_RETENTION_DAYS, 7, 1, 365),
        maxSnapshots: parseEnvInt(process.env.MAX_SNAPSHOTS, 100, 10, 10000),
    },

    // 路径配置
    paths: {
        dataDir: process.env.DATA_DIR || undefined,
        outputDir: process.env.OUTPUT_DIR || undefined,
        logsDir: process.env.LOGS_DIR || undefined,
    },
} as const;

export type Config = typeof config;
