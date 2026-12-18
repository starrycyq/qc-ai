/**
 * 会话管理
 */
import { ref } from 'vue';
import { sessionsApi } from '../utils/api';
import type { Session, ChatMessage } from '../types/api';

const sessions = ref<Session[]>([]);
const currentSessionId = ref<string | null>(null);

async function loadSessions() {
    try {
        sessions.value = await sessionsApi.list();
    } catch {
        sessions.value = [];
    }
}

async function selectSession(id: string): Promise<ChatMessage[]> {
    currentSessionId.value = id;
    try {
        return await sessionsApi.messages(id, 100);
    } catch {
        return [];
    }
}

async function createSession(): Promise<Session | null> {
    try {
        console.log('[createSession] POST /api/sessions');
        const res = await sessionsApi.create();
        console.log('[createSession] success', res.session.id);
        currentSessionId.value = res.session.id;
        await loadSessions();
        return res.session;
    } catch (err) {
        console.error('[createSession] failed', err);
        return null;
    }
}

async function renameSession(id: string, title: string) {
    try {
        await sessionsApi.rename(id, title);
        await loadSessions();
    } catch {
        /* ignore */
    }
}

async function deleteSession(id: string) {
    try {
        await sessionsApi.delete(id);
        if (currentSessionId.value === id) currentSessionId.value = null;
        await loadSessions();
    } catch {
        /* ignore */
    }
}

export function useSessions() {
    return {
        sessions,
        currentSessionId,
        loadSessions,
        selectSession,
        createSession,
        renameSession,
        deleteSession,
    };
}
