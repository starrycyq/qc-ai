/**
 * 代码执行历史记录
 * 存储和管理代码执行历史
 */

import fs from 'fs';
import path from 'path';
import { logger } from './logger';
import { atomicWriteSync } from './store';

export interface ExecutionHistoryItem {
    id: string;
    timestamp: Date;
    code: string;
    language: string;
    success: boolean;
    result?: unknown;
    error?: string;
    duration: number;
    files?: Array<{
        name: string;
        path: string;
        size: number;
        type: string;
    }>;
    executionId: string;
}

class ExecutionHistory {
    private historyFile: string;
    private history: ExecutionHistoryItem[] = [];
    private maxHistoryItems = 100;

    constructor() {
        const dataDir = path.join(process.env.QC_DATA_DIR || process.cwd(), 'data');
        if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
        }
        this.historyFile = path.join(dataDir, 'execution-history.json');
        this.loadHistory();
    }

    private loadHistory(): void {
        try {
            if (fs.existsSync(this.historyFile)) {
                const data = fs.readFileSync(this.historyFile, 'utf-8');
                this.history = JSON.parse(data);
                logger.info('Execution history loaded', { count: this.history.length });
            }
        } catch (error) {
            logger.error('Failed to load execution history:', error);
            this.history = [];
        }
    }

    private saveHistory(): void {
        try {
            atomicWriteSync(this.historyFile, JSON.stringify(this.history, null, 2));
        } catch (error) {
            logger.error('Failed to save execution history:', error);
        }
    }

    addExecution(item: ExecutionHistoryItem): void {
        this.history.unshift(item);

        if (this.history.length > this.maxHistoryItems) {
            this.history = this.history.slice(0, this.maxHistoryItems);
        }

        this.saveHistory();
        logger.info('Execution added to history', { id: item.id });
    }

    getHistory(limit: number = 20, offset: number = 0): ExecutionHistoryItem[] {
        return this.history.slice(offset, offset + limit);
    }

    getExecutionById(id: string): ExecutionHistoryItem | null {
        return this.history.find(item => item.id === id) || null;
    }

    getExecutionsByDate(startDate: Date, endDate: Date): ExecutionHistoryItem[] {
        return this.history.filter(item => {
            const timestamp = new Date(item.timestamp);
            return timestamp >= startDate && timestamp <= endDate;
        });
    }

    getSuccessfulExecutions(): ExecutionHistoryItem[] {
        return this.history.filter(item => item.success);
    }

    getFailedExecutions(): ExecutionHistoryItem[] {
        return this.history.filter(item => !item.success);
    }

    searchExecutions(query: string): ExecutionHistoryItem[] {
        const lowerQuery = query.toLowerCase();
        return this.history.filter(item =>
            item.code.toLowerCase().includes(lowerQuery) ||
            (item.error && item.error.toLowerCase().includes(lowerQuery))
        );
    }

    deleteExecution(id: string): boolean {
        const index = this.history.findIndex(item => item.id === id);
        if (index !== -1) {
            this.history.splice(index, 1);
            this.saveHistory();
            logger.info('Execution deleted from history', { id });
            return true;
        }
        return false;
    }

    clearHistory(): void {
        this.history = [];
        this.saveHistory();
        logger.info('Execution history cleared');
    }

    getStatistics(): {
        total: number;
        successful: number;
        failed: number;
        averageDuration: number;
        languages: Record<string, number>;
    } {
        const stats = {
            total: this.history.length,
            successful: 0,
            failed: 0,
            averageDuration: 0,
            languages: {} as Record<string, number>,
        };

        if (this.history.length === 0) {
            return stats;
        }

        let totalDuration = 0;
        this.history.forEach(item => {
            if (item.success) {
                stats.successful++;
            } else {
                stats.failed++;
            }
            totalDuration += item.duration;

            stats.languages[item.language] = (stats.languages[item.language] || 0) + 1;
        });

        stats.averageDuration = totalDuration / this.history.length;

        return stats;
    }
}

export const executionHistory = new ExecutionHistory();
