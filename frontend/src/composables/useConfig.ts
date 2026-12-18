/**
 * AI 配置管理
 */
import { ref } from 'vue';
import { configApi } from '../utils/api';
import type { AppConfig } from '../types/api';
import { useToast } from './useToast';

const config = ref<AppConfig | null>(null);
const loading = ref(false);

const PROVIDER_NAMES: Record<string, string> = {
    modelscope: '魔搭 ModelScope',
    deepseek: 'DeepSeek',
    qwen: '通义千问',
    glm: '智谱 GLM',
    moonshot: 'Moonshot',
    wenxin: '百度文心',
    yi: '零一万物',
    minimax: 'MiniMax',
    custom: '自定义',
};

interface ProviderInfo {
    name: string;
    baseUrl: string;
    models: string[];
}

const PROVIDERS: Record<string, ProviderInfo> = {
    modelscope: {
        name: '魔搭 ModelScope',
        baseUrl: 'https://api-inference.modelscope.cn/v1',
        models: [
            'Qwen/Qwen3.8-Flash-Next',
            'deepseek-ai/DeepSeek-V4.1-Flash',
            'ZhipuAI/GLM-5.2',
            'ZhipuAI/GLM-4.7-Flash',
            'Qwen/Qwen3.5-397B-A17B',
            'Qwen/Qwen3.5-122B-A10B',
            'Qwen/Qwen3.8-27B',
            'Qwen/Qwen3.5-27B',
            'deepseek-ai/DeepSeek-V4-Pro-0813',
            'deepseek-ai/DeepSeek-V4-Pro',
            'MiniMax/MiniMax-M3',
            'stepfun-ai/Step-3.7-Flash',
            'mistralai/Mistral-Large-Instruct-2407',
            'meituan-longcat/LongCat-Flash-Lite',
        ],
    },
    deepseek: {
        name: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com/v1',
        models: ['deepseek-flash', 'deepseek-v4-pro'],
    },
    qwen: {
        name: '通义千问',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        models: ['qwen3.8-max', 'qwen3.7-plus', 'qwen3.8-flash', 'qwen3.7-flash', 'qwen3.7-max'],
    },
    glm: {
        name: '智谱 GLM',
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        models: [
            'glm-5.3', 'glm-5.3-flash', 'glm-5.2',
            'glm-4.7', 'glm-4.7-flashx', 'glm-4.7-flash',
            'glm-4.6', 'glm-4.5-air', 'glm-4-long',
            'glm-4.5-flash', 'glm-4-flash-250414',
            'glm-5v-turbo', 'glm-4.6v', 'glm-4.6v-flash',
        ],
    },
    moonshot: {
        name: 'Moonshot (Kimi)',
        baseUrl: 'https://api.moonshot.cn/v1',
        models: ['kimi-k3', 'kimi-k2-0905-preview', 'moonshot-v1-128k', 'moonshot-v1-32k'],
    },
    wenxin: {
        name: '百度文心',
        baseUrl: 'https://qianfan.baidubce.com/v2',
        models: ['ernie-4.0-8k-latest', 'ernie-4.0-turbo-8k', 'ernie-3.5-8k', 'ernie-speed-8k'],
    },
    yi: {
        name: '零一万物',
        baseUrl: 'https://api.lingyiwanwu.com/v1',
        models: ['yi-large', 'yi-medium', 'yi-light', 'yi-vision'],
    },
    minimax: {
        name: 'MiniMax',
        baseUrl: 'https://api.minimax.chat/v1',
        models: ['MiniMax-M3', 'abab6.5s-chat', 'abab6.5g-chat'],
    },
    custom: {
        name: '自定义',
        baseUrl: '',
        models: [],
    },
};

async function loadConfig(): Promise<void> {
    loading.value = true;
    try {
        config.value = await configApi.get();
    } catch {
        config.value = null;
    } finally {
        loading.value = false;
    }
}

function providerName(provider?: string): string {
    if (!provider) return 'DeepSeek';
    return PROVIDER_NAMES[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1);
}

async function saveConfig(cfg: AppConfig): Promise<boolean> {
    const { success, error } = useToast();
    try {
        await configApi.save(cfg);
        config.value = { ...cfg };
        success('配置已保存');
        return true;
    } catch (e) {
        error((e as Error).message);
        return false;
    }
}

async function testConfig(cfg: Pick<AppConfig, 'apiKey' | 'baseUrl' | 'model'>): Promise<void> {
    const { success, error } = useToast();
    try {
        const res = await configApi.test(cfg);
        success(res.message || '连接成功');
    } catch (e) {
        error((e as Error).message);
    }
}

export function useConfig() {
    return {
        config,
        loading,
        loadConfig,
        saveConfig,
        testConfig,
        providerName,
        PROVIDER_NAMES,
        PROVIDERS,
    };
}
