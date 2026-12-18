/**
 * store.ts 数据存储模块单元测试
 * 测试 getChats、saveChat、deleteChat、clearChats、getConfig、saveConfig
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';


// 切换到独立临时目录以隔离数据
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'myapi-store-'));
const ORIGINAL_CWD = process.cwd();
process.chdir(TMP_ROOT);

const { getChats, saveChat, deleteChat, clearChats, getConfig, saveConfig, getDataDir, atomicWriteSync } = await import('../src/utils/store');

const CHATS_FILE = path.join(getDataDir(), 'chats.json');
const CONFIG_FILE = path.join(getDataDir(), 'config.json');

beforeAll(() => {
    fs.mkdirSync(getDataDir(), { recursive: true });
});

afterAll(() => {
    try { process.chdir(ORIGINAL_CWD); } catch { /* ignore */ }
    try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
});

beforeEach(async () => {
    await clearChats();
    fs.writeFileSync(CONFIG_FILE, '{}', 'utf-8');
});

describe('store > getChats', () => {
    test('文件不存在时应返回空数组', async () => {
        if (fs.existsSync(CHATS_FILE)) fs.unlinkSync(CHATS_FILE);
        const chats = await getChats();
        expect(chats).toEqual([]);
    });

    test('应返回所有聊天记录', async () => {
        await saveChat({ role: 'user', content: 'hello' });
        await saveChat({ role: 'assistant', content: 'hi' });
        const chats = await getChats();
        expect(chats.length).toBe(2);
    });

    test('应支持 limit 参数', async () => {
        await saveChat({ role: 'user', content: 'msg1' });
        await saveChat({ role: 'user', content: 'msg2' });
        await saveChat({ role: 'user', content: 'msg3' });
        const chats = await getChats(2);
        expect(chats.length).toBe(2);
    });

    test('应支持 offset 参数', async () => {
        await saveChat({ role: 'user', content: 'msg1' });
        await saveChat({ role: 'user', content: 'msg2' });
        await saveChat({ role: 'user', content: 'msg3' });
        const chats = await getChats(undefined, 1);
        expect(chats.length).toBe(2);
        expect(chats[0].content).toBe('msg2');
    });

    test('应支持 limit 和 offset 组合', async () => {
        for (let i = 0; i < 5; i++) {
            await saveChat({ role: 'user', content: `msg${i}` });
        }
        const chats = await getChats(2, 1);
        expect(chats.length).toBe(2);
        expect(chats[0].content).toBe('msg1');
        expect(chats[1].content).toBe('msg2');
    });
});

describe('store > saveChat', () => {
    test('应保存新聊天记录', async () => {
        const chats = await saveChat({ role: 'user', content: 'test message' });
        expect(chats.length).toBe(1);
        expect(chats[0].role).toBe('user');
        expect(chats[0].content).toBe('test message');
        expect(chats[0].id).toBeDefined();
        expect(chats[0].createdAt).toBeDefined();
    });

    test('应更新已存在的聊天记录', async () => {
        const saved = await saveChat({ role: 'user', content: 'original' });
        const id = saved[0].id;
        const updated = await saveChat({ id, content: 'updated content' });
        expect(updated.length).toBe(1);
        expect(updated[0].content).toBe('updated content');
        expect(updated[0].updatedAt).toBeDefined();
    });

    test('应使用提供的 id', async () => {
        const customId = 'custom-id-123';
        const chats = await saveChat({ id: customId, role: 'assistant', content: 'test' });
        expect(chats[0].id).toBe(customId);
    });

    test('应默认 role 为 user', async () => {
        const chats = await saveChat({ content: 'no role' });
        expect(chats[0].role).toBe('user');
    });

    test('应默认 content 为空字符串', async () => {
        const chats = await saveChat({ role: 'user' });
        expect(chats[0].content).toBe('');
    });
});

describe('store > deleteChat', () => {
    test('应删除指定聊天记录', async () => {
        const saved = await saveChat({ role: 'user', content: 'to delete' });
        const id = saved[0].id;
        const remaining = await deleteChat(id);
        expect(remaining.length).toBe(0);
    });

    test('删除不存在的 ID 应返回原数组', async () => {
        await saveChat({ role: 'user', content: 'keep' });
        const remaining = await deleteChat('nonexistent-id');
        expect(remaining.length).toBe(1);
    });
});

describe('store > clearChats', () => {
    test('应清空所有聊天记录', async () => {
        await saveChat({ role: 'user', content: 'msg1' });
        await saveChat({ role: 'user', content: 'msg2' });
        await clearChats();
        const chats = await getChats();
        expect(chats).toEqual([]);
    });
});

describe('store > getConfig', () => {
    test('文件不存在时应返回空对象', async () => {
        if (fs.existsSync(CONFIG_FILE)) fs.unlinkSync(CONFIG_FILE);
        const config = await getConfig();
        expect(config).toEqual({});
    });

    test('应返回配置对象', async () => {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify({ model: 'test' }), 'utf-8');
        const config = await getConfig();
        expect(config.model).toBe('test');
    });
});

describe('store > saveConfig', () => {
    test('应保存配置', async () => {
        const saved = await saveConfig({ model: 'new-model', apiKey: 'key' });
        expect(saved.model).toBe('new-model');
        expect(saved.apiKey).toBe('key');
    });

    test('应合并而非覆盖', async () => {
        await saveConfig({ model: 'model1', apiKey: 'key1' });
        const saved = await saveConfig({ provider: 'test' });
        expect(saved.model).toBe('model1');
        expect(saved.apiKey).toBe('key1');
        expect(saved.provider).toBe('test');
    });
});

describe('store > atomicWriteSync', () => {
    test('应原子写入文件', () => {
        const filePath = path.join(getDataDir(), 'atomic-test.txt');
        atomicWriteSync(filePath, 'atomic content');
        expect(fs.existsSync(filePath)).toBe(true);
        expect(fs.readFileSync(filePath, 'utf-8')).toBe('atomic content');
    });

    test('应覆盖已有文件', () => {
        const filePath = path.join(getDataDir(), 'atomic-overwrite.txt');
        atomicWriteSync(filePath, 'first');
        atomicWriteSync(filePath, 'second');
        expect(fs.readFileSync(filePath, 'utf-8')).toBe('second');
    });
});

describe('store > getDataDir', () => {
    test('应返回数据目录路径', () => {
        const dir = getDataDir();
        expect(typeof dir).toBe('string');
        expect(dir.length).toBeGreaterThan(0);
        expect(fs.existsSync(dir)).toBe(true);
    });
});
