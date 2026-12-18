/**
 * execution-history.ts 单元测试
 * 覆盖 ExecutionHistory：增删查、统计、搜索、日期过滤、上限截断
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

// 切换到独立临时目录以隔离 data/ 目录
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-exechist-'));
const ORIGINAL_CWD = process.cwd();
process.chdir(TMP_ROOT);

const { executionHistory } = await import('../src/agents/../utils/execution-history');
type ExecItem = import('../src/utils/execution-history').ExecutionHistoryItem;

function makeItem(over: Partial<ExecItem> = {}): ExecItem {
    return {
        id: over.id ?? 'id-1',
        timestamp: over.timestamp ?? new Date('2026-01-01T00:00:00Z'),
        code: over.code ?? 'console.log(1)',
        language: over.language ?? 'javascript',
        success: over.success ?? true,
        result: over.result,
        error: over.error,
        duration: over.duration ?? 10,
        files: over.files,
        executionId: over.executionId ?? 'exec-1',
    };
}

beforeAll(() => {
    fs.mkdirSync(path.join(TMP_ROOT, 'data'), { recursive: true });
});

afterAll(() => {
    try { process.chdir(ORIGINAL_CWD); } catch { /* ignore */ }
    try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
});

beforeEach(() => {
    executionHistory.clearHistory();
});

describe('ExecutionHistory > addExecution / getHistory', () => {
    test('新增后应能查询到', () => {
        executionHistory.addExecution(makeItem({ id: 'a' }));
        const list = executionHistory.getHistory();
        expect(list).toHaveLength(1);
        expect(list[0].id).toBe('a');
    });

    test('新增应在头部（最新在前）', () => {
        executionHistory.addExecution(makeItem({ id: 'old' }));
        executionHistory.addExecution(makeItem({ id: 'new' }));
        const list = executionHistory.getHistory();
        expect(list[0].id).toBe('new');
        expect(list[1].id).toBe('old');
    });

    test('getHistory 应支持 limit 与 offset', () => {
        for (let i = 0; i < 5; i++) executionHistory.addExecution(makeItem({ id: `i${i}` }));
        expect(executionHistory.getHistory(2)).toHaveLength(2);
        expect(executionHistory.getHistory(2, 1)[0].id).toBe('i3');
    });

    test('超过 100 条应保留最近 100', () => {
        for (let i = 0; i < 105; i++) executionHistory.addExecution(makeItem({ id: `i${i}` }));
        expect(executionHistory.getHistory(200)).toHaveLength(100);
        // 最新的是 i104，应在头部
        expect(executionHistory.getHistory(1)[0].id).toBe('i104');
    });
});

describe('ExecutionHistory > getExecutionById', () => {
    test('命中应返回条目', () => {
        executionHistory.addExecution(makeItem({ id: 'find-me' }));
        expect(executionHistory.getExecutionById('find-me')?.id).toBe('find-me');
    });

    test('未命中应返回 null', () => {
        expect(executionHistory.getExecutionById('missing')).toBeNull();
    });
});

describe('ExecutionHistory > 成功/失败过滤', () => {
    beforeEach(() => {
        executionHistory.addExecution(makeItem({ id: 'ok1', success: true }));
        executionHistory.addExecution(makeItem({ id: 'fail1', success: false, error: 'boom' }));
        executionHistory.addExecution(makeItem({ id: 'ok2', success: true }));
    });

    test('getSuccessfulExecutions 应只返回成功条目', () => {
        expect(executionHistory.getSuccessfulExecutions()).toHaveLength(2);
    });

    test('getFailedExecutions 应只返回失败条目', () => {
        const failed = executionHistory.getFailedExecutions();
        expect(failed).toHaveLength(1);
        expect(failed[0].id).toBe('fail1');
    });
});

describe('ExecutionHistory > getExecutionsByDate', () => {
    test('应按时间范围过滤', () => {
        executionHistory.addExecution(makeItem({ id: 'd1', timestamp: new Date('2026-01-01T00:00:00Z') }));
        executionHistory.addExecution(makeItem({ id: 'd2', timestamp: new Date('2026-02-01T00:00:00Z') }));
        executionHistory.addExecution(makeItem({ id: 'd3', timestamp: new Date('2026-03-01T00:00:00Z') }));

        const range = executionHistory.getExecutionsByDate(
            new Date('2026-01-15T00:00:00Z'),
            new Date('2026-02-15T00:00:00Z'),
        );
        expect(range).toHaveLength(1);
        expect(range[0].id).toBe('d2');
    });
});

describe('ExecutionHistory > searchExecutions', () => {
    test('应按 code 内容搜索', () => {
        executionHistory.addExecution(makeItem({ id: 'c1', code: 'const x = 1' }));
        executionHistory.addExecution(makeItem({ id: 'c2', code: 'const y = 2' }));
        const r = executionHistory.searchExecutions('x = 1');
        expect(r).toHaveLength(1);
        expect(r[0].id).toBe('c1');
    });

    test('应按 error 内容搜索', () => {
        executionHistory.addExecution(makeItem({ id: 'e1', success: false, error: 'TypeError: x is undefined' }));
        const r = executionHistory.searchExecutions('TypeError');
        expect(r).toHaveLength(1);
        expect(r[0].id).toBe('e1');
    });

    test('搜索应大小写不敏感', () => {
        executionHistory.addExecution(makeItem({ id: 'ci', code: 'CONSOLE.LOG' }));
        expect(executionHistory.searchExecutions('console')).toHaveLength(1);
    });
});

describe('ExecutionHistory > deleteExecution', () => {
    test('命中应删除并返回 true', () => {
        executionHistory.addExecution(makeItem({ id: 'del' }));
        expect(executionHistory.deleteExecution('del')).toBe(true);
        expect(executionHistory.getExecutionById('del')).toBeNull();
    });

    test('未命中应返回 false', () => {
        expect(executionHistory.deleteExecution('nope')).toBe(false);
    });
});

describe('ExecutionHistory > getStatistics', () => {
    test('空历史应返回零统计', () => {
        const s = executionHistory.getStatistics();
        expect(s.total).toBe(0);
        expect(s.successful).toBe(0);
        expect(s.failed).toBe(0);
        expect(s.averageDuration).toBe(0);
    });

    test('应正确统计成功/失败/平均时长/语言分布', () => {
        executionHistory.addExecution(makeItem({ id: 's1', success: true, duration: 100, language: 'javascript' }));
        executionHistory.addExecution(makeItem({ id: 's2', success: true, duration: 200, language: 'python' }));
        executionHistory.addExecution(makeItem({ id: 'f1', success: false, duration: 50, language: 'javascript' }));

        const s = executionHistory.getStatistics();
        expect(s.total).toBe(3);
        expect(s.successful).toBe(2);
        expect(s.failed).toBe(1);
        expect(s.averageDuration).toBeCloseTo((100 + 200 + 50) / 3, 5);
        expect(s.languages.javascript).toBe(2);
        expect(s.languages.python).toBe(1);
    });
});

describe('ExecutionHistory > clearHistory', () => {
    test('应清空所有记录', () => {
        executionHistory.addExecution(makeItem({ id: 'x' }));
        executionHistory.addExecution(makeItem({ id: 'y' }));
        executionHistory.clearHistory();
        expect(executionHistory.getHistory()).toHaveLength(0);
    });
});
