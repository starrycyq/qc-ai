/**
 * 会话管理模块
 * 支持多用户、多会话隔离
 */

import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { logger } from './logger';
import { atomicWriteSync } from './store';

export interface Session {
    id: string;
    userId: string;
    createdAt: string;
    updatedAt: string;
    title?: string;
    metadata?: Record<string, unknown>;
}

export interface SessionMessage {
    id: string;
    sessionId: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    createdAt: string;
    metadata?: {
        codeExecuted?: boolean;
        filesGenerated?: string[];
        error?: string;
    };
}

const DATA_DIR = path.join(process.env.QC_DATA_DIR || process.cwd(), 'data');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const MESSAGES_DIR = path.join(DATA_DIR, 'messages');

const SESSION_EXPIRY_MS = 24 * 60 * 60 * 1000;
const SESSION_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 每小时清理一次
const MAX_MESSAGES_PER_SESSION = 100;
const MAX_CACHED_SESSIONS = 50; // messagesCache LRU 上限


if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(MESSAGES_DIR)) {
    fs.mkdirSync(MESSAGES_DIR, { recursive: true });
}

const sessionsCache = new Map<string, Session>();
const messagesCache = new Map<string, SessionMessage[]>();

let cacheInitialized = false;

/** messagesCache LRU touch：访问/更新时移到末尾，超限删最旧 */
function touchMessagesCache(sessionId: string, messages: SessionMessage[]): void {
    messagesCache.delete(sessionId);
    messagesCache.set(sessionId, messages);
    while (messagesCache.size > MAX_CACHED_SESSIONS) {
        const oldest = messagesCache.keys().next().value;
        if (oldest === undefined) break;
        messagesCache.delete(oldest);
    }
}


function initializeCache(): void {
    if (cacheInitialized) return;

    try {
        if (fs.existsSync(SESSIONS_FILE)) {
            const data = fs.readFileSync(SESSIONS_FILE, 'utf-8');
            const sessions: Session[] = JSON.parse(data);
            sessions.forEach(s => sessionsCache.set(s.id, s));
        }
        cacheInitialized = true;
        logger.info(`Session cache initialized with ${sessionsCache.size} sessions`);
    } catch (error) {
        logger.error('Failed to initialize session cache:', error);
    }
}

export function createSession(userId?: string): Session {
    initializeCache();

    const session: Session = {
        id: uuidv4(),
        userId: userId || uuidv4(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        title: '新会话',
    };

    sessionsCache.set(session.id, session);
    persistSessions();

    logger.info(`Session created: ${session.id}`);
    return session;
}

export function getSession(sessionId: string): Session | undefined {
    initializeCache();
    return sessionsCache.get(sessionId);
}

export function getAllSessions(): Session[] {
    initializeCache();
    return Array.from(sessionsCache.values())
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function updateSession(sessionId: string, updates: Partial<Session>): Session | undefined {
    initializeCache();

    const session = sessionsCache.get(sessionId);
    if (!session) return undefined;

    const updated = {
        ...session,
        ...updates,
        updatedAt: new Date().toISOString(),
    };

    sessionsCache.set(sessionId, updated);
    persistSessions();

    return updated;
}

export function deleteSession(sessionId: string): boolean {
    initializeCache();

    const deleted = sessionsCache.delete(sessionId);
    messagesCache.delete(sessionId);


    const messageFile = path.join(MESSAGES_DIR, `${sessionId}.json`);
    try {
        if (fs.existsSync(messageFile)) {
            fs.unlinkSync(messageFile);
        }
    } catch (error) {
        logger.error(`Failed to delete message file for session ${sessionId}:`, error);
    }

    persistSessions();

    logger.info(`Session deleted: ${sessionId}`);
    return deleted;
}

export function addMessage(
    sessionId: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
    metadata?: SessionMessage['metadata']
): SessionMessage {
    initializeCache();

    const message: SessionMessage = {
        id: uuidv4(),
        sessionId,
        role,
        content,
        createdAt: new Date().toISOString(),
        metadata,
    };

    let messages = messagesCache.get(sessionId);
    if (!messages) {
        messages = loadMessages(sessionId);
    }

    messages.push(message);

    if (messages.length > MAX_MESSAGES_PER_SESSION) {
        messages = messages.slice(-MAX_MESSAGES_PER_SESSION);
    }


    touchMessagesCache(sessionId, messages);
    persistMessages(sessionId, messages);

    updateSession(sessionId, {});

    return message;
}

export function getMessages(sessionId: string, limit?: number): SessionMessage[] {
    initializeCache();

    let messages = messagesCache.get(sessionId);
    if (messages) {
        touchMessagesCache(sessionId, messages);
    } else {
        messages = loadMessages(sessionId);
        touchMessagesCache(sessionId, messages);
    }

    if (limit && messages.length > limit) {
        return messages.slice(-limit);
    }

    return messages;
}


export function getRecentContext(sessionId: string, maxChars: number = 2000): SessionMessage[] {
    const messages = getMessages(sessionId);
    const result: SessionMessage[] = [];
    let totalLength = 0;

    for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
        const msgLength = msg.content.length;

        if (totalLength + msgLength > maxChars) break;

        result.unshift(msg);
        totalLength += msgLength;
    }

    return result;
}


export function cleanupExpiredSessions(): number {
    initializeCache();

    const now = Date.now();
    let cleaned = 0;

    for (const [id, session] of sessionsCache.entries()) {
        const lastUpdate = new Date(session.updatedAt).getTime();
        if (now - lastUpdate > SESSION_EXPIRY_MS) {
            deleteSession(id);
            cleaned++;
        }
    }

    logger.info(`Cleaned up ${cleaned} expired sessions`);
    return cleaned;
}

function persistSessions(): void {
    try {
        const sessions = Array.from(sessionsCache.values());
        atomicWriteSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2));
    } catch (error) {
        logger.error('Failed to persist sessions:', error);
    }
}

function persistMessages(sessionId: string, messages: SessionMessage[]): void {
    try {
        const filePath = path.join(MESSAGES_DIR, `${sessionId}.json`);
        atomicWriteSync(filePath, JSON.stringify(messages, null, 2));
    } catch (error) {
        logger.error(`Failed to persist messages for session ${sessionId}:`, error);
    }
}

function loadMessages(sessionId: string): SessionMessage[] {
    try {
        const filePath = path.join(MESSAGES_DIR, `${sessionId}.json`);
        if (fs.existsSync(filePath)) {
            const data = fs.readFileSync(filePath, 'utf-8');
            return JSON.parse(data);
        }
    } catch (error) {
        logger.error(`Failed to load messages for session ${sessionId}:`, error);
    }
    return [];
}

// 自动定时清理过期会话
let cleanupTimer: ReturnType<typeof setInterval> | null = null;

export function startSessionCleanup(): void {
    if (cleanupTimer) return;
    cleanupTimer = setInterval(() => {
        try {
            const cleaned = cleanupExpiredSessions();
            if (cleaned > 0) {
                logger.info(`Auto-cleaned ${cleaned} expired sessions`);
            }
        } catch (error) {
            logger.error('Session cleanup error:', error);
        }
    }, SESSION_CLEANUP_INTERVAL_MS);
    logger.info(`Session cleanup scheduler started (interval: ${SESSION_CLEANUP_INTERVAL_MS / 60000}min)`);
}
