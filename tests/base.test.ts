/**
 * base.ts 单元测试
 * 覆盖 BaseAgent.createOutput 及抽象契约
 */
import { describe, test, expect } from 'vitest';
import { BaseAgent, AgentInput, AgentOutput } from '../src/agents/base';

// 具体子类用于测试受保护的 createOutput
class StubAgent extends BaseAgent {
    readonly name = 'stub';
    readonly type = 'functional' as const;
    readonly requiresLLM = false;

    async execute(input: AgentInput): Promise<AgentOutput> {
        return this.createOutput(true, '<ok/>', { echo: input.message });
    }

    // 暴露 createOutput 便于分支测试
    callCreateOutput(success: boolean, identifier: string, data?: unknown, error?: string): AgentOutput {
        return this.createOutput(success, identifier, data, error);
    }
}

describe('BaseAgent > createOutput', () => {
    const agent = new StubAgent();

    test('成功输出应携带 agent 名与标识符', () => {
        const out = agent.callCreateOutput(true, '<intent action="chat"/>');
        expect(out.agent).toBe('stub');
        expect(out.success).toBe(true);
        expect(out.identifier).toBe('<intent action="chat"/>');
        expect(out.error).toBeUndefined();
    });

    test('应能携带 data 负载', () => {
        const out = agent.callCreateOutput(true, '<r/>', { files: ['a.xlsx', 'b.xlsx'] });
        expect(out.data).toEqual({ files: ['a.xlsx', 'b.xlsx'] });
    });

    test('失败输出应携带 error 且 success 为 false', () => {
        const out = agent.callCreateOutput(false, '', undefined, '执行失败');
        expect(out.success).toBe(false);
        expect(out.error).toBe('执行失败');
        expect(out.identifier).toBe('');
    });

    test('未提供 data/error 时应为 undefined', () => {
        const out = agent.callCreateOutput(true, '<x/>');
        expect(out.data).toBeUndefined();
        expect(out.error).toBeUndefined();
    });
});

describe('BaseAgent > execute 契约', () => {
    test('子类 execute 应返回标准 AgentOutput', async () => {
        const agent = new StubAgent();
        const out = await agent.execute({ message: 'hello' });
        expect(out.agent).toBe('stub');
        expect(out.success).toBe(true);
        expect(out.identifier).toBe('<ok/>');
        expect(out.data).toEqual({ echo: 'hello' });
    });
});
