/**
 * memory.ts 单元测试
 * 覆盖 MemoryAgent：检索、增删、偏好、持久化、上限截断、停用词过滤
 */
import { describe, test, expect, beforeEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MemoryAgent } from '../src/agents/memory';

function tmpDataDir(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'qc-memory-'));
}

function makeSummary(over: Partial<{
    task_id: string; description: string; tags: string[]; files_created: string[];
}> = {}) {
    return {
        task_id: over.task_id ?? 't1',
        time: new Date().toISOString(),
        intent: 'create_file',
        description: over.description ?? '生成销售报表',
        files_created: over.files_created ?? ['sales.xlsx'],
        key_facts: [],
        tags: over.tags ?? ['销售', 'excel'],
    };
}

describe('MemoryAgent > 空记忆', () => {
    test('新实例应无记忆、文件、偏好', async () => {
        const agent = new MemoryAgent(tmpDataDir());
        const out = await agent.execute({ message: '生成销售报表' });
        expect(out.success).toBe(true);
        expect(out.agent).toBe('memory');
        expect(out.data).toMatchObject({ memories: [], files: [], preferences: {} });
    });
});

describe('MemoryAgent > 任务检索', () => {
    let dir: string;
    let agent: MemoryAgent;

    beforeEach(() => {
        dir = tmpDataDir();
        agent = new MemoryAgent(dir);
    });

    test('addTask 后按关键词应检索到记忆', async () => {
        agent.addTask(makeSummary({ description: '生成销售报表', tags: ['销售'] }));
        const out = await agent.execute({ message: '销售' });
        expect(out.data).toHaveProperty('memories');
        expect((out.data as { memories: unknown[] }).memories).toHaveLength(1);
        expect(out.identifier).toContain('销售报表');
    });

    test('searchMemories 应只返回最近 5 条匹配', async () => {
        for (let i = 0; i < 6; i++) {
            agent.addTask(makeSummary({ task_id: `t${i}`, description: `销售任务${i}`, tags: ['销售'] }));
        }
        const out = await agent.execute({ message: '销售' });
        expect((out.data as { memories: unknown[] }).memories).toHaveLength(5);
    });

    test('addTask 超过 50 条应保留最近 50', () => {
        for (let i = 0; i < 55; i++) {
            agent.addTask(makeSummary({ task_id: `t${i}`, description: `任务${i}` }));
        }
        expect(agent.getMemory().summaries).toHaveLength(50);
    });

    test('停用词应被过滤，纯停用词查询无命中', async () => {
        agent.addTask(makeSummary({ description: '生成销售报表', tags: ['销售'] }));
        const out = await agent.execute({ message: '的 是 在 了' });
        expect((out.data as { memories: unknown[] }).memories).toHaveLength(0);
    });

    test('getRecentTasks 应按最新在前排序并支持 limit', () => {
        agent.addTask(makeSummary({ task_id: 't1', description: '旧任务' }));
        agent.addTask(makeSummary({ task_id: 't2', description: '新任务' }));
        const recent = agent.getRecentTasks(1);
        expect(recent).toHaveLength(1);
        expect(recent[0].task_id).toBe('t2');
    });
});

describe('MemoryAgent > 文件检索', () => {
    let agent: MemoryAgent;

    beforeEach(() => {
        agent = new MemoryAgent(tmpDataDir());
    });

    test('addFile 后按文件名关键词应检索到', async () => {
        agent.addFile({
            name: 'sales.xlsx',
            path: '/data/sales.xlsx',
            created_at: new Date().toISOString(),
            task_id: 't1',
            description: '销售数据',
        });
        const out = await agent.execute({ message: 'sales' });
        expect((out.data as { files: unknown[] }).files).toHaveLength(1);
    });

    test('searchFiles 应只返回最近 3 个匹配', async () => {
        for (let i = 0; i < 4; i++) {
            agent.addFile({
                name: `sales${i}.xlsx`,
                path: `/data/sales${i}.xlsx`,
                created_at: new Date().toISOString(),
                task_id: `t${i}`,
                description: '销售数据',
            });
        }
        const out = await agent.execute({ message: 'sales' });
        expect((out.data as { files: unknown[] }).files).toHaveLength(3);
    });

    test('addFile 超过 100 个应保留最近 100', () => {
        for (let i = 0; i < 105; i++) {
            agent.addFile({
                name: `f${i}.xlsx`,
                path: `/data/f${i}.xlsx`,
                created_at: new Date().toISOString(),
                task_id: `t${i}`,
                description: '文件',
            });
        }
        expect(agent.getMemory().file_registry).toHaveLength(100);
    });
});

describe('MemoryAgent > 偏好', () => {
    test('updatePreferences 应合并到记忆', () => {
        const agent = new MemoryAgent(tmpDataDir());
        agent.updatePreferences({ lang: 'zh', theme: 'light' });
        agent.updatePreferences({ lang: 'en' }); // 覆盖
        const prefs = agent.getMemory().user_preferences;
        expect(prefs.lang).toBe('en');
        expect(prefs.theme).toBe('light');
    });

    test('有偏好时 execute 应写入 identifier', async () => {
        const agent = new MemoryAgent(tmpDataDir());
        agent.updatePreferences({ lang: 'zh' });
        const out = await agent.execute({ message: '任意' });
        expect(out.identifier).toContain('lang');
        expect(out.identifier).toContain('zh');
    });
});

describe('MemoryAgent > 持久化', () => {
    test('addTask 后新实例同目录应加载到记忆', async () => {
        const dir = tmpDataDir();
        const a1 = new MemoryAgent(dir);
        a1.addTask(makeSummary({ task_id: 'persist-1', description: '持久化任务', tags: ['持久'] }));

        const file = path.join(dir, 'data', 'task_memory.json');
        expect(fs.existsSync(file)).toBe(true);

        const a2 = new MemoryAgent(dir);
        const out = await a2.execute({ message: '持久' });
        expect((out.data as { memories: unknown[] }).memories).toHaveLength(1);
    });

    test('addFile 后新实例同目录应加载到文件注册', async () => {
        const dir = tmpDataDir();
        const a1 = new MemoryAgent(dir);
        a1.addFile({
            name: 'persist.xlsx',
            path: '/d/persist.xlsx',
            created_at: new Date().toISOString(),
            task_id: 't',
            description: '持久文件',
        });

        const a2 = new MemoryAgent(dir);
        const out = await a2.execute({ message: 'persist' });
        expect((out.data as { files: unknown[] }).files).toHaveLength(1);
    });
});
