/**
 * 系统监控工具
 * 收集和统计代码执行数据、错误日志、性能指标
 */

import fs from 'fs';
import path from 'path';
import { logger } from './logger';

export interface ExecutionStats {
    totalExecutions: number;
    successfulExecutions: number;
    failedExecutions: number;
    timeoutCount: number;
    memoryLimitCount: number;
    securityViolationCount: number;
    averageExecutionTime: number;
    totalExecutionTime: number;
}

export interface ErrorLog {
    id: string;
    timestamp: Date;
    errorType: string;
    message: string;
    code?: string;
    stack?: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
}

export interface PerformanceMetrics {
    timestamp: Date;
    cpuUsage: number;
    memoryUsage: {
        heapUsed: number;
        heapTotal: number;
        external: number;
        rss: number;
    };
    uptime: number;
    activeConnections: number;
}

export interface SystemHealth {
    status: 'healthy' | 'warning' | 'critical';
    cpuUsage: number;
    memoryUsage: number;
    uptime: number;
    lastError?: ErrorLog;
    recommendations: string[];
}

class MonitoringService {
    private stats: ExecutionStats;
    private errorLogs: ErrorLog[];
    private performanceHistory: PerformanceMetrics[];
    private maxErrorLogs = 100;
    private maxPerformanceHistory = 60;
    private persistPath: string;
    private persistTimer: ReturnType<typeof setInterval> | null = null;
    private prevCpuUsage: { user: number; system: number; time: number } | null = null;

    constructor() {
        const dataDir = path.join(process.env.QC_DATA_DIR || process.cwd(), 'data');
        if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
        }
        this.persistPath = path.join(dataDir, 'monitoring.json');
        const saved = this.loadPersisted();
        this.stats = saved.stats || {
            totalExecutions: 0,
            successfulExecutions: 0,
            failedExecutions: 0,
            timeoutCount: 0,
            memoryLimitCount: 0,
            securityViolationCount: 0,
            averageExecutionTime: 0,
            totalExecutionTime: 0,
        };
        this.errorLogs = saved.errorLogs || [];
        this.performanceHistory = saved.performanceHistory || [];
        // 每5分钟持久化一次
        this.persistTimer = setInterval(() => this.persist(), 5 * 60 * 1000);
    }

    private persist(): void {
        try {
            const data = JSON.stringify({
                stats: this.stats,
                errorLogs: this.errorLogs.slice(0, 50),
                performanceHistory: this.performanceHistory.slice(-30),
                updatedAt: new Date().toISOString(),
            });
            const tmpPath = this.persistPath + '.tmp.' + process.pid;
            fs.writeFileSync(tmpPath, data, 'utf-8');
            fs.renameSync(tmpPath, this.persistPath);
        } catch (error) {
            logger.error('Failed to persist monitoring data:', error);
        }
    }

    private loadPersisted(): { stats?: ExecutionStats; errorLogs?: ErrorLog[]; performanceHistory?: PerformanceMetrics[] } {
        try {
            if (fs.existsSync(this.persistPath)) {
                const data = fs.readFileSync(this.persistPath, 'utf-8');
                return JSON.parse(data);
            }
        } catch (error) {
            logger.error('Failed to load persisted monitoring data:', error);
        }
        return {};
    }

    recordExecution(success: boolean, duration: number, error?: Error): void {
        this.stats.totalExecutions++;
        this.stats.totalExecutionTime += duration;
        this.stats.averageExecutionTime =
            this.stats.totalExecutionTime / this.stats.totalExecutions;

        if (success) {
            this.stats.successfulExecutions++;
        } else {
            this.stats.failedExecutions++;

            if (error) {
                this.recordError(error);
            }
        }
    }

    recordTimeout(): void {
        this.stats.timeoutCount++;
    }

    recordMemoryLimit(): void {
        this.stats.memoryLimitCount++;
    }

    recordSecurityViolation(): void {
        this.stats.securityViolationCount++;
    }

    recordError(error: Error, code?: string): void {
        const errorLog: ErrorLog = {
            id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
            timestamp: new Date(),
            errorType: error.name || 'UnknownError',
            message: error.message,
            code: code,
            stack: error.stack,
            severity: this.determineSeverity(error),
        };

        this.errorLogs.unshift(errorLog);

        if (this.errorLogs.length > this.maxErrorLogs) {
            this.errorLogs = this.errorLogs.slice(0, this.maxErrorLogs);
        }
    }

    private determineSeverity(error: Error): 'low' | 'medium' | 'high' | 'critical' {
        const message = error.message.toLowerCase();

        if (message.includes('security') || message.includes('permission')) {
            return 'critical';
        }
        if (message.includes('timeout') || message.includes('memory')) {
            return 'high';
        }
        if (message.includes('syntax') || message.includes('type')) {
            return 'medium';
        }
        return 'low';
    }

    collectPerformanceMetrics(activeConnections: number = 0): PerformanceMetrics {
        const memUsage = process.memoryUsage();
        const now = Date.now();
        const cpu = process.cpuUsage();
        let cpuUsagePercent = 0;
        if (this.prevCpuUsage) {
            const userDiff = cpu.user - this.prevCpuUsage.user;
            const sysDiff = cpu.system - this.prevCpuUsage.system;
            const timeDiff = (now - this.prevCpuUsage.time) * 1000; // ms → μs
            if (timeDiff > 0) {
                cpuUsagePercent = ((userDiff + sysDiff) / timeDiff) * 100;
            }
        }
        this.prevCpuUsage = { user: cpu.user, system: cpu.system, time: now };
        const metrics: PerformanceMetrics = {
            timestamp: new Date(),
            cpuUsage: Math.round(cpuUsagePercent * 100) / 100,
            memoryUsage: {
                heapUsed: memUsage.heapUsed,
                heapTotal: memUsage.heapTotal,
                external: memUsage.external,
                rss: memUsage.rss,
            },
            uptime: process.uptime(),
            activeConnections,
        };

        this.performanceHistory.push(metrics);

        if (this.performanceHistory.length > this.maxPerformanceHistory) {
            this.performanceHistory.shift();
        }

        return metrics;
    }

    getStats(): ExecutionStats {
        return { ...this.stats };
    }

    getErrorLogs(limit: number = 20): ErrorLog[] {
        return this.errorLogs.slice(0, limit);
    }

    getPerformanceHistory(): PerformanceMetrics[] {
        return [...this.performanceHistory];
    }

    getSystemHealth(): SystemHealth {
        const currentMetrics = this.collectPerformanceMetrics();
        // 使用 RSS 而非 heapUsed/heapTotal 比值，因为 heapUsed 可能暂时超过 heapTotal
        const memoryUsageMB = currentMetrics.memoryUsage.rss / 1024 / 1024;
        const memoryUsagePercent = Math.min((memoryUsageMB / 512) * 100, 100); // 假设 512MB 为上限

        let status: 'healthy' | 'warning' | 'critical' = 'healthy';
        const recommendations: string[] = [];

        if (memoryUsagePercent > 80) {
            status = 'critical';
            recommendations.push('内存使用率过高，建议重启服务或优化代码');
        } else if (memoryUsagePercent > 60) {
            status = 'warning';
            recommendations.push('内存使用率较高，注意监控');
        }

        // 只有在有足够执行次数时才评估失败率，避免启动初期误判
        const totalExecutions = this.stats.successfulExecutions + this.stats.failedExecutions;
        if (totalExecutions >= 10 && this.stats.failedExecutions > this.stats.successfulExecutions * 2) {
            if (status !== 'critical') status = 'warning';
            recommendations.push('执行失败率过高，建议检查代码质量');
        }

        if (this.stats.timeoutCount > 10) {
            recommendations.push('超时次数较多，建议优化耗时操作');
        }

        if (this.stats.securityViolationCount > 0) {
            recommendations.push('存在安全违规，建议审查代码安全性');
        }

        const lastError = this.errorLogs[0];

        return {
            status,
            cpuUsage: currentMetrics.cpuUsage,
            memoryUsage: memoryUsagePercent,
            uptime: currentMetrics.uptime,
            lastError,
            recommendations,
        };
    }

    clearStats(): void {
        this.stats = {
            totalExecutions: 0,
            successfulExecutions: 0,
            failedExecutions: 0,
            timeoutCount: 0,
            memoryLimitCount: 0,
            securityViolationCount: 0,
            averageExecutionTime: 0,
            totalExecutionTime: 0,
        };
        this.errorLogs = [];
        this.performanceHistory = [];
        this.persist();
    }

    clearErrorLogs(): void {
        this.errorLogs = [];
        this.persist();
    }

    clearPerformanceHistory(): void {
        this.performanceHistory = [];
        this.persist();
    }

    /** 关闭时调用，持久化最终数据 */
    shutdown(): void {
        if (this.persistTimer) {
            clearInterval(this.persistTimer);
            this.persistTimer = null;
        }
        this.persist();
    }
}

export const monitoringService = new MonitoringService();
