/**
 * Agent 基类
 * 所有 Agent 的抽象基础
 */

export interface AgentInput {
    intent?: {
        action: string;
        params: Record<string, string>;
    };
    context?: {
        memory?: string;
        files: Array<{ name: string; path?: string }>;
        preferences: Record<string, string>;
    };
    message: string;
    history?: Array<{ role: string; content: string }>;
}

export interface AgentOutput {
    agent: string;
    success: boolean;
    identifier: string; // 输出的标识符 XML
    data?: unknown;
    error?: string;
}

export abstract class BaseAgent {
    abstract readonly name: string;
    abstract readonly type: 'functional' | 'task' | 'system';
    abstract readonly requiresLLM: boolean;

    abstract execute(input: AgentInput): Promise<AgentOutput>;

    protected createOutput(success: boolean, identifier: string, data?: unknown, error?: string): AgentOutput {
        return {
            agent: this.name,
            success,
            identifier,
            data,
            error,
        };
    }
}
