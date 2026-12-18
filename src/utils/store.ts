/**
 * 数据存储模块 - 本地桌面应用版本
 */

import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { logger } from './logger';
import { ChatMessage, AIConfig } from '../types/index';
import { config } from '../config';

const DATA_DIR = path.join(process.env.QC_DATA_DIR || process.cwd(), 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(SNAPSHOTS_DIR)) {
    fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
}

const CHATS_FILE = path.join(DATA_DIR, 'chats.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');


const MAX_CHAT_HISTORY = config.chat.maxHistory;

/** 原子写文件：先写 .tmp 再 rename，防止崩溃导致文件损坏 */
export function atomicWriteSync(filePath: string, data: string): void {
    const tmpPath = filePath + '.tmp.' + process.pid;
    fs.writeFileSync(tmpPath, data, 'utf-8');
    fs.renameSync(tmpPath, filePath);
}

/**
 * 获取所有聊天记录
 */
export async function getChats(limit?: number, offset?: number): Promise<ChatMessage[]> {
    try {
        if (!fs.existsSync(CHATS_FILE)) {
            return [];
        }
        const data = fs.readFileSync(CHATS_FILE, 'utf-8');
        const chats: ChatMessage[] = JSON.parse(data);

        if (offset !== undefined || limit !== undefined) {
            const start = offset || 0;
            const end = limit !== undefined ? start + limit : undefined;
            return chats.slice(start, end);
        }

        return chats;
    } catch (error) {
        logger.error('Failed to get chats:', error);
        return [];
    }
}

/**
 * 保存聊天记录
 */
export async function saveChat(chat: Partial<ChatMessage>): Promise<ChatMessage[]> {
    try {
        const chats = await getChats();
        const existingIndex = chats.findIndex(c => c.id === chat.id);

        const now = new Date().toISOString();
        let updatedChat: ChatMessage;

        if (existingIndex >= 0) {
            updatedChat = {
                ...chats[existingIndex],
                ...chat,
                updatedAt: now,
            } as ChatMessage;
            chats[existingIndex] = updatedChat;
        } else {
            updatedChat = {
                id: chat.id || uuidv4(),
                role: chat.role || 'user',
                content: chat.content || '',
                createdAt: chat.createdAt || now,
                updatedAt: now,
            };
            chats.push(updatedChat);
        }

        if (chats.length > MAX_CHAT_HISTORY) {
            chats.splice(0, chats.length - MAX_CHAT_HISTORY);
            logger.info(`Trimmed chat history to ${MAX_CHAT_HISTORY} entries`);
        }

        atomicWriteSync(CHATS_FILE, JSON.stringify(chats, null, 2));
        return chats;
    } catch (error) {
        logger.error('Failed to save chat:', error);
        throw error;
    }
}

/**
 * 删除聊天记录
 */
export async function deleteChat(chatId: string): Promise<ChatMessage[]> {
    try {
        const chats = await getChats();
        const filtered = chats.filter(c => c.id !== chatId);
        atomicWriteSync(CHATS_FILE, JSON.stringify(filtered, null, 2));
        logger.info(`Deleted chat ${chatId}`);
        return filtered;
    } catch (error) {
        logger.error('Failed to delete chat:', error);
        throw error;
    }
}

/**
 * 清空所有聊天记录
 */
export async function clearChats(): Promise<void> {
    try {
        atomicWriteSync(CHATS_FILE, JSON.stringify([], null, 2));
        logger.info('Cleared all chats');
    } catch (error) {
        logger.error('Failed to clear chats:', error);
        throw error;
    }
}

/**
 * 获取配置
 */
export async function getConfig(): Promise<Partial<AIConfig>> {
    try {
        if (!fs.existsSync(CONFIG_FILE)) {
            return {};
        }
        const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
        return JSON.parse(data);
    } catch (error) {
        logger.error('Failed to get config:', error);
        return {};
    }
}

/**
 * 保存配置
 */
export async function saveConfig(config: Partial<AIConfig>): Promise<Partial<AIConfig>> {
    try {
        const existingConfig = await getConfig();
        const newConfig = { ...existingConfig, ...config };
        atomicWriteSync(CONFIG_FILE, JSON.stringify(newConfig, null, 2));
        logger.info('Config saved');
        return newConfig;
    } catch (error) {
        logger.error('Failed to save config:', error);
        throw error;
    }
}

/**
 * 获取数据目录
 */
export function getDataDir(): string {
    return DATA_DIR;
}
