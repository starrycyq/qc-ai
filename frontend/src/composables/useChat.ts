/**
 * 聊天逻辑
 * 非流式 JSON 请求，兼容所有代理环境
 */
import { ref } from 'vue';
import { api } from '../utils/api';
import { imageApi } from '../utils/api';
import { configApi } from '../utils/api';

export interface ThinkingStep {
    text: string;
    done: boolean;
}

export interface ChatMsg {
    role: 'user' | 'ai';
    content: string;
    thinking?: ThinkingStep[];
    pending?: boolean;
    error?: string;
    files?: Array<{ name: string; size: number }>;
}

const messages = ref<ChatMsg[]>([]);
const sending = ref(false);

let typewriterTimer: ReturnType<typeof setInterval> | null = null;

function startTypewriter(target: ChatMsg, fullText: string): void {
    if (typewriterTimer) {
        clearInterval(typewriterTimer);
        typewriterTimer = null;
    }

    const len = fullText.length;
    if (len === 0) {
        target.content = '';
        return;
    }

    const intervalMs = 16;
    const targetDurationMs = Math.min(Math.max(len * 12, 400), 3000);
    const totalSteps = Math.ceil(targetDurationMs / intervalMs);
    const charsPerStep = Math.max(1, Math.ceil(len / totalSteps));

    let index = charsPerStep;
    target.content = fullText.slice(0, index);

    typewriterTimer = setInterval(() => {
        index += charsPerStep;
        if (index >= len) {
            target.content = fullText;
            if (typewriterTimer) {
                clearInterval(typewriterTimer);
                typewriterTimer = null;
            }
        } else {
            target.content = fullText.slice(0, index);
        }
    }, intervalMs);
}

function stopTypewriter(): void {
    if (typewriterTimer) {
        clearInterval(typewriterTimer);
        typewriterTimer = null;
    }
}

// URL token（手机端 IPv6 远程访问需要）
const urlTokenParam = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('token') || ''
    : '';

async function sendMessage(
    text: string,
    sessionId: string | null,
    onSession?: (id: string) => void,
): Promise<void> {
    console.log('[sendMessage] start', { text: text.slice(0, 50), sessionId, sending: sending.value });
    if (!text.trim() || sending.value) {
        console.log('[sendMessage] early return', { emptyText: !text.trim(), sending: sending.value });
        return;
    }

    stopTypewriter();

    messages.value.push({ role: 'user', content: text });

    const aiMsg: ChatMsg = {
        role: 'ai',
        content: '',
        thinking: [],
        pending: true,
    };
    messages.value.push(aiMsg);
    const reactiveAiMsg = messages.value[messages.value.length - 1];

    sending.value = true;

    try {
        await sendStream(text, sessionId, reactiveAiMsg, onSession);
    } finally {
        reactiveAiMsg.pending = false;
        sending.value = false;
    }
}

/**
 * 聊天请求（非流式 JSON，避免代理缓冲 SSE 导致前端卡死）
 */
function parseImagePrompt(text: string): string | null {
    const t = text.trim();
    const patterns = [
        /^画(?:一张|一个|只|个|图)?\s*(.+)/,
        /^生成(?:一张(?:图|图片)|图片)\s*(.+)/,
        /^帮我画\s*(.+)/,
    ];
    for (const p of patterns) {
        const m = t.match(p);
        if (m && m[1] && m[1].trim()) return m[1].trim();
    }
    return null;
}

async function sendStream(
    text: string,
    sessionId: string | null,
    aiMsg: ChatMsg,
    onSession?: (id: string) => void,
): Promise<void> {
    try {
        const imagePrompt = parseImagePrompt(text);
        if (imagePrompt) {
            console.log('[chat] image generation detected', imagePrompt);
            const cfg = await configApi.get().catch(() => null);
            if (cfg?.provider !== 'modelscope') {
                aiMsg.content = '<span style="color:var(--error)">图片生成需要魔搭 ModelScope 厂商。请在设置中切换到 ModelScope 后重试。</span>';
                return;
            }
            aiMsg.content = '正在生成图片...';
            const imgResult = await imageApi.generate(imagePrompt);
            if (imgResult.success && imgResult.imageUrl) {
                aiMsg.content = `![生成图片](${imgResult.imageUrl})`;
            } else {
                throw new Error('图片生成失败');
            }
            return;
        }

        const body: { message: string; stream: boolean; sessionId?: string } = {
            message: text,
            stream: false,
        };
        if (sessionId) body.sessionId = sessionId;

        const chatUrl = `${api.base}/api/chat${urlTokenParam ? '?token=' + urlTokenParam : ''}`;
        console.log('[chat] POST', chatUrl, 'stream:false');
        const res = await fetch(chatUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });

        console.log('[chat] response', res.status, res.headers.get('content-type'));
        if (!res.ok) throw new Error(`HTTP ${res.status} - ${res.statusText}`);

        const data = await res.json() as {
            success?: boolean;
            reply?: string;
            sessionId?: string;
            files?: Array<{ name: string; size: number }>;
            error?: string;
        };

        if (data.sessionId) onSession?.(data.sessionId);
        if (data.reply) startTypewriter(aiMsg, data.reply);
        if (data.files && data.files.length > 0) aiMsg.files = data.files;
        if (data.error) throw new Error(data.error);

        if (!aiMsg.content) {
            aiMsg.content = '<span style="color:var(--text-muted)">无回复</span>';
        }
    } catch (err) {
        console.error('[chat] error', err);
        aiMsg.error = (err as Error).message;
        aiMsg.content = `<span style="color:var(--error)">连接失败: ${(err as Error).message}</span>`;
    }
}

function clearMessages() {
    stopTypewriter();
    messages.value = [];
}

function setMessages(history: Array<{ role: string; content: string }>) {
    messages.value = history.map(m => ({
        role: (m.role === 'assistant' ? 'ai' : 'user') as 'user' | 'ai',
        content: m.content,
    }));
}

export function useChat() {
    return { messages, sending, sendMessage, clearMessages, setMessages };
}
