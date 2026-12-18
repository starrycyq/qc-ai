/**
 * 生产级日志系统 - TypeScript 版本
 * 支持敏感数据脱敏
 */

import winston from 'winston';
import path from 'path';
import fs from 'fs';
import { maskSensitiveData } from './security';

const LOG_DIR = path.join(process.cwd(), 'logs');

// 确保日志目录存在
if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
}

// 日志格式
const logFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.json()
);

// 控制台格式
const consoleFormat = winston.format.combine(
    winston.format.colorize(),
    winston.format.timestamp({ format: 'HH:mm:ss' }),
    winston.format.printf(({ level, message, timestamp, ...metadata }) => {
        let msg = `${timestamp} [${level}]: ${message}`;
        if (Object.keys(metadata).length > 0) {
            // 脱敏敏感数据
            const safeMetadata = maskSensitiveData(metadata as Record<string, unknown>);
            msg += ` ${JSON.stringify(safeMetadata)}`;
        }
        return msg;
    })
);

// 创建日志记录器
export function createLogger(service = 'app'): winston.Logger {
    const logger = winston.createLogger({
        level: process.env.LOG_LEVEL || 'info',
        defaultMeta: { service },
        format: logFormat,
        transports: [
            new winston.transports.File({
                filename: path.join(LOG_DIR, 'error.log'),
                level: 'error',
                maxsize: 5242880, // 5MB
                maxFiles: 5,
            }),
            new winston.transports.File({
                filename: path.join(LOG_DIR, 'combined.log'),
                maxsize: 5242880,
                maxFiles: 5,
            }),
        ],
    });

    // 非生产环境添加控制台输出
    if (process.env.NODE_ENV !== 'production') {
        logger.add(
            new winston.transports.Console({
                format: consoleFormat,
            })
        );
    }

    return logger;
}

// 默认应用日志
export const logger = createLogger('app');

// HTTP 请求日志中间件
export function httpLogger(service = 'http') {
    const httpLog = createLogger(service);

    return (req: { method: string; originalUrl?: string; url: string; ip?: string; connection?: { remoteAddress?: string }; get: (header: string) => string | undefined }, res: { statusCode: number; on: (event: string, callback: () => void) => void }, next: () => void) => {
        const start = Date.now();

        res.on('finish', () => {
            const duration = Date.now() - start;
            const logData = {
                method: req.method,
                url: req.originalUrl || req.url,
                status: res.statusCode,
                duration: `${duration}ms`,
                ip: req.ip || req.connection?.remoteAddress,
                userAgent: req.get('user-agent'),
            };

            if (res.statusCode >= 400) {
                httpLog.warn('HTTP Request', logData);
            } else {
                httpLog.info('HTTP Request', logData);
            }
        });

        next();
    };
}

