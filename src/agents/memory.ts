/**
 * 记忆 Agent - 纯逻辑，无 LLM 调用
 * 管理结构化记忆：任务摘要、文件注册、用户偏好
 */

import fs from 'fs';
import path from 'path';
import { BaseAgent, AgentInput, AgentOutput } from './base';
import { buildContext } from '../utils/identifier';
import { logger } from '../utils/logger';
import { atomicWriteSync } from '../utils/store';

const STOPWORDS = new Set(['的', '是', '在', '了', '和', '与', '或', 'a', 'an', 'the', 'is', 'at', 'on', 'in', 'to', 'for', 'of', 'and', 'or', 'not']);

interface TaskSummary {
    task_id: string;
    time: string;
    intent: string;
    description: string;
    files_created: string[];
    key_facts: string[];
    tags: string[];
}

interface FileRecord {
    name: string;
    path: string;
    created_at: string;
    task_id: string;
    description: string;
}

interface TaskMemory {
    summaries: TaskSummary[];
    user_preferences: Record<string, string>;
    file_registry: FileRecord[];
}

export class MemoryAgent extends BaseAgent {
    readonly name = 'memory';
    readonly type = 'system' as const;
    readonly requiresLLM = false;

    private memoryPath: string;
    private memory: TaskMemory;

    constructor(dataDir?: string) {
        super();
        this.memoryPath = path.join(dataDir || process.env.QC_DATA_DIR || process.cwd(), 'data', 'task_memory.json');
        this.memory = this.loadMemory();
    }

    private loadMemory(): TaskMemory {
        try {
            if (fs.existsSync(this.memoryPath)) {
                const data = fs.readFileSync(this.memoryPath, 'utf-8');
                return JSON.parse(data);
            }
        } catch (error) {
            logger.error('Failed to load task memory:', error);
        }
        return { summaries: [], user_preferences: {}, file_registry: [] };
    }

    private saveMemory(): void {
        try {
            const dir = path.dirname(this.memoryPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            atomicWriteSync(this.memoryPath, JSON.stringify(this.memory, null, 2));
        } catch (error) {
            logger.error('Failed to save task memory:', error);
        }
    }

    async execute(input: AgentInput): Promise<AgentOutput> {
        const message = input.message;

        // 检索相关记忆
        const relevantMemories = this.searchMemories(message);
        const relevantFiles = this.searchFiles(message);
        const preferences = this.memory.user_preferences;

        // 构建上下文标识符
        const memoryText = relevantMemories.length > 0
            ? relevantMemories.map(m => `${m.description} (${m.files_created.join(', ')})`).join('; ')
            : undefined;

        const files = relevantFiles.map(f => ({ name: f.name, path: f.path }));
        const identifier = buildContext(memoryText, files.length > 0 ? files : undefined, Object.keys(preferences).length > 0 ? preferences : undefined);

        logger.info('Memory Agent: context built', {
            memoriesFound: relevantMemories.length,
            filesFound: relevantFiles.length,
            preferencesCount: Object.keys(preferences).length,
        });

        return this.createOutput(true, identifier, {
            memories: relevantMemories,
            files: relevantFiles,
            preferences,
        });
    }

    private searchMemories(query: string): TaskSummary[] {
        const keywords = this.extractKeywords(query);
        return this.memory.summaries
            .filter(s => {
                const text = `${s.description} ${s.tags.join(' ')}`.toLowerCase();
                return keywords.some(kw => text.includes(kw));
            })
            .slice(-5); // 最近 5 条
    }

    private searchFiles(query: string): FileRecord[] {
        const keywords = this.extractKeywords(query);
        return this.memory.file_registry
            .filter(f => {
                const text = `${f.name} ${f.description}`.toLowerCase();
                return keywords.some(kw => text.includes(kw));
            })
            .slice(-3); // 最近 3 个文件
    }

    /**
     * 提取关键词：支持中英文混合分词
     * 中文按 2-gram 切分，英文按空格切分
     */
    private extractKeywords(query: string): string[] {
        const lower = query.toLowerCase();
        const keywords: string[] = [];
        // 英文按空格分词
        for (const kw of lower.split(/\s+/)) {
            if (kw.length > 0 && !STOPWORDS.has(kw)) keywords.push(kw);
        }
        // 中文 2-gram：提取连续中文字符的二元组
        const cjkRuns = lower.match(/[\u4e00-\u9fff]+/g) || [];
        for (const run of cjkRuns) {
            if (run.length <= 2) {
                if (!STOPWORDS.has(run)) keywords.push(run);
            } else {
                for (let i = 0; i < run.length - 1; i++) {
                    const bigram = run.slice(i, i + 2);
                    if (!STOPWORDS.has(bigram)) keywords.push(bigram);
                }
            }
        }
        return keywords;
    }

    /**
     * 添加任务记录
     */
    addTask(summary: TaskSummary): void {
        this.memory.summaries.push(summary);
        // 保留最近 50 条
        if (this.memory.summaries.length > 50) {
            this.memory.summaries = this.memory.summaries.slice(-50);
        }
        this.saveMemory();
    }

    /**
     * 添加文件记录
     */
    addFile(record: FileRecord): void {
        this.memory.file_registry.push(record);
        // 保留最近 100 个文件
        if (this.memory.file_registry.length > 100) {
            this.memory.file_registry = this.memory.file_registry.slice(-100);
        }
        this.saveMemory();
    }

    /**
     * 更新用户偏好
     */
    updatePreferences(prefs: Record<string, string>): void {
        Object.assign(this.memory.user_preferences, prefs);
        this.saveMemory();
    }

    /**
     * 获取最近任务列表
     */
    getRecentTasks(limit: number = 10): TaskSummary[] {
        return this.memory.summaries
            .slice(-limit)
            .reverse(); // 最新的在前
    }

    /**
     * 获取所有记忆（用于调试）
     */
    getMemory(): TaskMemory {
        return JSON.parse(JSON.stringify(this.memory));
    }
}
