import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, VueWrapper } from '@vue/test-utils';
import { ref, nextTick } from 'vue';
import ChatContainer from './ChatContainer.vue';
import type { ChatMsg } from '../../composables/useChat';

// 通过 globalThis 在 mock 工厂中延迟读取，避免 hoisting 问题
vi.mock('../../composables/useChat', () => ({
    useChat: () => (globalThis as any).__mockChat,
}));

vi.mock('../../composables/useSessions', () => ({
    useSessions: () => (globalThis as any).__mockSessions,
}));

interface MockChat {
    messages: ReturnType<typeof ref<ChatMsg[]>>;
    sending: ReturnType<typeof ref<boolean>>;
    sendMessage: ReturnType<typeof vi.fn>;
    clearMessages: ReturnType<typeof vi.fn>;
    setMessages: ReturnType<typeof vi.fn>;
}

interface MockSessions {
    sessions: ReturnType<typeof ref<unknown[]>>;
    currentSessionId: ReturnType<typeof ref<string | null>>;
    loadSessions: ReturnType<typeof vi.fn>;
    selectSession: ReturnType<typeof vi.fn>;
    createSession: ReturnType<typeof vi.fn>;
    renameSession: ReturnType<typeof vi.fn>;
    deleteSession: ReturnType<typeof vi.fn>;
}

function setupMocks() {
    const mockChat: MockChat = {
        messages: ref<ChatMsg[]>([]),
        sending: ref(false),
        sendMessage: vi.fn().mockResolvedValue(undefined),
        clearMessages: vi.fn(),
        setMessages: vi.fn(),
    };
    const mockSessions: MockSessions = {
        sessions: ref([]),
        currentSessionId: ref<string | null>(null),
        loadSessions: vi.fn(),
        selectSession: vi.fn(),
        createSession: vi.fn().mockResolvedValue({ id: 'sess-new' }),
        renameSession: vi.fn(),
        deleteSession: vi.fn(),
    };
    (globalThis as any).__mockChat = mockChat;
    (globalThis as any).__mockSessions = mockSessions;
    return { mockChat, mockSessions };
}

describe('ChatContainer', () => {
    let wrapper: VueWrapper;
    let mockChat: MockChat;
    let mockSessions: MockSessions;

    beforeEach(() => {
        const mocks = setupMocks();
        mockChat = mocks.mockChat;
        mockSessions = mocks.mockSessions;
    });

    afterEach(() => {
        if (wrapper) wrapper.unmount();
        delete (globalThis as any).__mockChat;
        delete (globalThis as any).__mockSessions;
    });

    it('无消息时渲染空状态', () => {
        wrapper = mount(ChatContainer);
        expect(wrapper.find('.empty-state').exists()).toBe(true);
        expect(wrapper.findAll('.message')).toHaveLength(0);
    });

    it('渲染用户消息', async () => {
        wrapper = mount(ChatContainer);
        mockChat.messages.value = [{ role: 'user', content: '你好' }];
        await nextTick();
        const msgs = wrapper.findAll('.message');
        expect(msgs).toHaveLength(1);
        expect(msgs[0].classes()).toContain('user');
        expect(msgs[0].text()).toContain('你好');
    });

    it('渲染 AI 消息（markdown）', async () => {
        wrapper = mount(ChatContainer);
        mockChat.messages.value = [{ role: 'ai', content: '**回复**' }];
        await nextTick();
        const msgs = wrapper.findAll('.message');
        expect(msgs).toHaveLength(1);
        expect(msgs[0].classes()).toContain('ai');
        expect(msgs[0].find('.markdown-body').exists()).toBe(true);
        expect(msgs[0].html()).toContain('<strong>回复</strong>');
    });

    it('渲染多条消息保持顺序', async () => {
        wrapper = mount(ChatContainer);
        mockChat.messages.value = [
            { role: 'user', content: '问题1' },
            { role: 'ai', content: '回答1' },
            { role: 'user', content: '问题2' },
        ];
        await nextTick();
        const msgs = wrapper.findAll('.message');
        expect(msgs).toHaveLength(3);
        expect(msgs[0].classes()).toContain('user');
        expect(msgs[1].classes()).toContain('ai');
        expect(msgs[2].classes()).toContain('user');
    });

    it('pending 状态显示 typing indicator', async () => {
        wrapper = mount(ChatContainer);
        mockChat.messages.value = [{ role: 'ai', content: '', pending: true }];
        await nextTick();
        expect(wrapper.find('.typing-indicator').exists()).toBe(true);
    });

    it('error 状态显示错误文本', async () => {
        wrapper = mount(ChatContainer);
        mockChat.messages.value = [{ role: 'ai', content: '', error: '网络错误' }];
        await nextTick();
        expect(wrapper.find('.error-text').exists()).toBe(true);
        expect(wrapper.text()).toContain('网络错误');
    });

    it('消息数量变化时触发滚动到底部', async () => {
        wrapper = mount(ChatContainer);
        const scrollEl = wrapper.find('.chat-msgs').element as HTMLDivElement;
        const setterSpy = vi.fn();
        Object.defineProperty(scrollEl, 'scrollTop', {
            get: () => 0,
            set: setterSpy,
            configurable: true,
        });
        mockChat.messages.value = [{ role: 'user', content: '新消息' }];
        // watch 回调中调用 nextTick(scrollToBottom)，需等待两轮
        await nextTick();
        await nextTick();
        expect(setterSpy).toHaveBeenCalled();
    });

    it('消息内容变化时触发滚动到底部', async () => {
        wrapper = mount(ChatContainer);
        mockChat.messages.value = [{ role: 'ai', content: '初始' }];
        await nextTick();
        const scrollEl = wrapper.find('.chat-msgs').element as HTMLDivElement;
        const setterSpy = vi.fn();
        Object.defineProperty(scrollEl, 'scrollTop', {
            get: () => 0,
            set: setterSpy,
            configurable: true,
        });
        mockChat.messages.value[0].content = '更新后的内容';
        await nextTick();
        await nextTick();
        expect(setterSpy).toHaveBeenCalled();
    });

    it('applyPrompt 调用 inputRef.setText', async () => {
        wrapper = mount(ChatContainer);
        const vm = wrapper.vm as any;
        vm.applyPrompt('测试提示');
        await nextTick();
        const textarea = wrapper.find('textarea');
        expect((textarea.element as HTMLTextAreaElement).value).toBe('测试提示');
    });

    it('sendDirect 无 session 时先创建 session 再发送', async () => {
        wrapper = mount(ChatContainer);
        const vm = wrapper.vm as any;
        await vm.sendDirect('直接发送');
        expect(mockSessions.createSession).toHaveBeenCalled();
        expect(mockChat.sendMessage).toHaveBeenCalled();
    });

    it('sendDirect 已有 session 时不创建新 session', async () => {
        mockSessions.currentSessionId.value = 'existing';
        wrapper = mount(ChatContainer);
        const vm = wrapper.vm as any;
        await vm.sendDirect('直接发送');
        expect(mockSessions.createSession).not.toHaveBeenCalled();
        expect(mockChat.sendMessage).toHaveBeenCalledWith(
            '直接发送',
            'existing',
            expect.any(Function),
        );
    });

    it('sendDirect 的 onSession 回调设置 currentSessionId', async () => {
        mockSessions.currentSessionId.value = null;
        mockChat.sendMessage.mockImplementation(async (_text: string, _sid: any, onSession?: (id: string) => void) => {
            if (onSession) onSession('new-sess');
        });
        wrapper = mount(ChatContainer);
        const vm = wrapper.vm as any;
        await vm.sendDirect('hello');
        expect(mockSessions.currentSessionId.value).toBe('new-sess');
    });

    it('sendDirect 已有 session 时 onSession 回调不覆盖', async () => {
        mockSessions.currentSessionId.value = 'existing';
        mockChat.sendMessage.mockImplementation(async (_text: string, _sid: any, onSession?: (id: string) => void) => {
            if (onSession) onSession('new-sess');
        });
        wrapper = mount(ChatContainer);
        const vm = wrapper.vm as any;
        await vm.sendDirect('hello');
        expect(mockSessions.currentSessionId.value).toBe('existing');
    });

});
