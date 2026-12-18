import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../utils/api', () => ({
    api: { base: '' },
}));

/**
 * 构造模拟 SSE 流的 Response。
 */
function mockJsonResponse(chunks: Array<Record<string, unknown>>): Response {
    // SSE chunk 序列合并成单个 JSON 响应（sendStream 走 stream:false → res.json()）
    const last = chunks[chunks.length - 1] || {};
    const merged: Record<string, unknown> = { ...last };
    const chunksWithReply = chunks.filter((c) => typeof c.chunk === 'string' || typeof c.full === 'string');
    if (chunksWithReply.length > 0) {
        const lastReply = chunksWithReply[chunksWithReply.length - 1];
        merged.reply = (lastReply.full as string) || (lastReply.chunk as string);
    }
    return new Response(JSON.stringify(merged), {
        status: 200,
        headers: { 'content-type': 'application/json' },
    });
}

describe('useChat', () => {
    let useChatMod: typeof import('./useChat');
    let fetchMock: ReturnType<typeof vi.spyOn>;

    beforeEach(async () => {
        vi.resetModules();
        useChatMod = await import('./useChat');
        fetchMock = vi.spyOn(globalThis, 'fetch');
    });

    afterEach(() => {
        fetchMock.mockRestore();
    });

    it('发送消息并通过 SSE 流接收回复', async () => {
        fetchMock.mockResolvedValue(
            mockJsonResponse([
                { reply: 'Hello world', done: true, sessionId: 'sess-1' },
            ]),
        );
        const { messages, sending, sendMessage } = useChatMod.useChat();
        const onSession = vi.fn();

        await sendMessage('你好', null, onSession);
        // 打字机分批显示（16ms 间隔），等完成
        await new Promise((r) => setTimeout(r, 500));

        expect(messages.value).toHaveLength(2);
        expect(messages.value[0].role).toBe('user');
        expect(messages.value[0].content).toBe('你好');
        expect(messages.value[1].role).toBe('ai');
        expect(messages.value[1].content).toBe('Hello world');
        expect(messages.value[1].pending).toBe(false);
        expect(sending.value).toBe(false);
        expect(onSession).toHaveBeenCalledWith('sess-1');
    });

    it('JSON 响应的 reply 直接填充消息', async () => {
        fetchMock.mockResolvedValue(
            mockJsonResponse([
                { reply: '完整回复', done: true, sessionId: 'sess-2' },
            ]),
        );
        const { messages, sendMessage } = useChatMod.useChat();
        await sendMessage('hi', null);
        await new Promise((r) => setTimeout(r, 500));
        expect(messages.value[1].content).toBe('完整回复');
    });

    it('空消息不发送', async () => {
        fetchMock.mockResolvedValue(mockJsonResponse([{ done: true }]));
        const { messages, sendMessage } = useChatMod.useChat();
        await sendMessage('   ', null);
        expect(messages.value).toHaveLength(0);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sending 中时不重复发送', async () => {
        fetchMock.mockResolvedValue(mockJsonResponse([{ done: true, sessionId: 's' }]));
        const { sending, sendMessage } = useChatMod.useChat();
        // 手动锁定
        sending.value = true;
        await sendMessage('hi', null);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('HTTP 错误时设置 error', async () => {
        fetchMock.mockResolvedValue(
            new Response(null, { status: 500, statusText: 'Internal Server Error' }),
        );
        const { messages, sendMessage } = useChatMod.useChat();
        await sendMessage('hi', null);
        const aiMsg = messages.value[1];
        expect(aiMsg.error).toBeDefined();
        expect(aiMsg.error).toContain('500');
        expect(aiMsg.content).toContain('连接失败');
    });

    it('流中 error 字段触发错误', async () => {
        fetchMock.mockResolvedValue(
            mockJsonResponse([{ chunk: '部分' }, { error: '模型超时' }]),
        );
        const { messages, sendMessage } = useChatMod.useChat();
        await sendMessage('hi', null);
        expect(messages.value[1].error).toBe('模型超时');
    });

    it('无回复且无 progress 时显示无回复提示', async () => {
        fetchMock.mockResolvedValue(mockJsonResponse([{ done: true }]));
        const { messages, sendMessage } = useChatMod.useChat();
        await sendMessage('hi', null);
        expect(messages.value[1].content).toContain('无回复');
    });

    it('clearMessages 清空消息列表', async () => {
        const { messages, sendMessage, clearMessages } = useChatMod.useChat();
        fetchMock.mockResolvedValue(mockJsonResponse([{ done: true }]));
        await sendMessage('hi', null);
        expect(messages.value).toHaveLength(2);
        clearMessages();
        expect(messages.value).toHaveLength(0);
    });

    it('setMessages 从历史记录填充（assistant -> ai 映射）', () => {
        const { messages, setMessages } = useChatMod.useChat();
        setMessages([
            { role: 'user', content: '问题' },
            { role: 'assistant', content: '回答' },
        ]);
        expect(messages.value).toHaveLength(2);
        expect(messages.value[0].role).toBe('user');
        expect(messages.value[0].content).toBe('问题');
        expect(messages.value[1].role).toBe('ai');
        expect(messages.value[1].content).toBe('回答');
    });

    it('带 sessionId 发送时包含在请求体中', async () => {
        fetchMock.mockResolvedValue(mockJsonResponse([{ done: true }]));
        const { sendMessage } = useChatMod.useChat();
        await sendMessage('hi', 'existing-session');
        const callBody = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
        expect(callBody.sessionId).toBe('existing-session');
    });
});
