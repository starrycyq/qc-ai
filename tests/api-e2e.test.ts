import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AIConfig } from '../src/types/index';

// 在导入被测模块前切换到独立临时目录，使 data/ 写入临时目录，
// 避免污染真实 data/ 并隔离并行冲突。api-e2e 是首个加载 store/session 的测试文件，
// 此处 chdir 后动态 import 可确保 DATA_DIR 指向临时目录。
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'myapi-e2e-'));
const ORIGINAL_CWD = process.cwd();
process.chdir(TMP_ROOT);

const { getConfig, saveConfig, clearChats, getDataDir } = await import('../src/utils/store');
const { createSession, deleteSession, addMessage, getMessages } = await import('../src/utils/session');

describe('E2E > API 集成测试', () => {
    beforeAll(async () => {
        // 确保数据目录存在（store 模块加载时已创建，此处兜底）
        fs.mkdirSync(getDataDir(), { recursive: true });
    });

    afterAll(async () => {
        // 恢复工作目录并清理临时目录
        try { process.chdir(ORIGINAL_CWD); } catch { /* ignore */ }
        try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* ignore */ }
    });

    // 每个测试前清空 config 与 chats，消除测试间共享状态
    beforeEach(async () => {
        await clearChats();
        fs.writeFileSync(path.join(getDataDir(), 'config.json'), '{}', 'utf-8');
    });

    test('store > 应该能保存和读取配置', async () => {
        const testConfig: Partial<AIConfig> = {
            model: 'test-model',
            apiKey: 'test-key-12345',
            baseUrl: 'https://test.api.com/v1',
            provider: 'test',
        };
        const saved = await saveConfig(testConfig);
        expect(saved.model).toBe('test-model');
        expect(saved.provider).toBe('test');

        const loaded = await getConfig();
        expect(loaded.model).toBe('test-model');
        expect(loaded.apiKey).toBe('test-key-12345');
    });

    test('session > 完整的会话生命周期', async () => {
        const session = createSession('test-user');
        expect(session.id).toBeDefined();
        expect(session.title).toBe('新会话');

        const msg1 = addMessage(session.id, 'user', '你好');
        expect(msg1.role).toBe('user');
        expect(msg1.content).toBe('你好');

        const msg2 = addMessage(session.id, 'assistant', '你好！有什么可以帮助你的？');
        expect(msg2.role).toBe('assistant');

        const messages = getMessages(session.id);
        expect(messages.length).toBe(2);
        expect(messages[0].content).toBe('你好');
        expect(messages[1].content).toBe('你好！有什么可以帮助你的？');

        const deleted = deleteSession(session.id);
        expect(deleted).toBe(true);
    });

    test('session > 删除不存在的会话应该返回 false', () => {
        const result = deleteSession('non-existent-id');
        expect(result).toBe(false);
    });

    test('store > 配置部分更新应该合并', async () => {
        // 自给自足：先建立初始 config，不再依赖前序测试设置的状态
        await saveConfig({ model: 'test-model' });
        const saved = await saveConfig({ maxContextMessages: 50 });
        expect(saved.maxContextMessages).toBe(50);
        expect(saved.model).toBe('test-model');

        const updated = await saveConfig({ model: 'test-model-2' });
        expect(updated.model).toBe('test-model-2');
        expect(updated.maxContextMessages).toBe(50);
    });

    test('session > 会话消息应该限制数量', () => {
        const session = createSession('test-user-2');
        for (let i = 0; i < 150; i++) {
            addMessage(session.id, 'user', `消息 ${i}`);
        }
        const messages = getMessages(session.id);
        expect(messages.length).toBeLessThanOrEqual(100);
        deleteSession(session.id);
    });
});
