<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import AppModal from '../common/AppModal.vue';
import { useConfig } from '../../composables/useConfig';
import { useNetwork } from '../../composables/useNetwork';

const { config, loadConfig, saveConfig, testConfig, PROVIDER_NAMES, PROVIDERS } = useConfig();
const { network } = useNetwork();

const provider = ref('deepseek');
const apiKey = ref('');
const model = ref('');
const baseUrl = ref('https://api.deepseek.com');
const testing = ref(false);
const statusMsg = ref('');

const providerModels = computed(() => PROVIDERS[provider.value]?.models || []);
const isCustom = computed(() => provider.value === 'custom');

function onProviderChange() {
  const info = PROVIDERS[provider.value];
  if (info) {
    baseUrl.value = info.baseUrl;
    if (info.models.length > 0 && !info.models.includes(model.value)) {
      model.value = info.models[0];
    }
  }
}

function onOpen() {
  if (!config.value) loadConfig();
}

watch(
  config,
  (c) => {
    if (!c) return;
    provider.value = c.provider || 'deepseek';
    apiKey.value = c.apiKey || '';
    model.value = c.model || '';
    baseUrl.value = c.baseUrl || 'https://api.deepseek.com';
  },
  { immediate: true },
);

async function onSave() {
  await saveConfig({
    provider: provider.value,
    apiKey: apiKey.value,
    model: model.value,
    baseUrl: baseUrl.value,
  });
}

async function onTest() {
  testing.value = true;
  statusMsg.value = '测试中...';
  try {
    await testConfig({ apiKey: apiKey.value, baseUrl: baseUrl.value, model: model.value });
    statusMsg.value = '';
  } finally {
    testing.value = false;
  }
}
</script>

<template>
  <AppModal id="config" title="设置" icon="settings" @open="onOpen">
    <div class="config-card">
      <h3>AI 配置</h3>
      <form @submit.prevent="onSave">
        <div class="fg">
          <label>提供商</label>
          <select v-model="provider" class="input" @change="onProviderChange">
            <option v-for="(name, key) in PROVIDER_NAMES" :key="key" :value="key">
              {{ name }}
            </option>
          </select>
        </div>
        <div class="fg-row">
          <div class="fg">
            <label>API Key</label>
            <input v-model="apiKey" type="password" class="input" placeholder="输入 API Key" autocomplete="off" />
          </div>
          <div class="fg">
            <label>模型</label>
            <select v-if="!isCustom && providerModels.length > 0" v-model="model" class="input">
              <option v-for="m in providerModels" :key="m" :value="m">{{ m }}</option>
            </select>
            <input v-else v-model="model" type="text" class="input" placeholder="输入模型名称" />
          </div>
        </div>
        <div class="fg">
          <label>API 地址</label>
          <input v-model="baseUrl" type="text" class="input" :placeholder="isCustom ? 'https://api.example.com/v1' : ''" />
        </div>
        <div class="fg-actions">
          <button type="submit" class="btn btn-primary btn-sm">保存</button>
          <button type="button" class="btn btn-secondary btn-sm" :disabled="testing" @click="onTest">
            <span v-if="testing" class="spinner" style="width: 12px; height: 12px; border-width: 2px" />
            测试连接
          </button>
        </div>
        <p v-if="statusMsg" class="status">{{ statusMsg }}</p>
      </form>
    </div>

    <div class="config-card">
      <h3>手机连接</h3>
      <div class="phone-connect">
        <img v-if="network?.qrImageV4" :src="network.qrImageV4" alt="QR IPv4" class="qr-img" />
        <img v-if="network?.qrImageV6" :src="network.qrImageV6" alt="QR IPv6" class="qr-img" />
        <div class="phone-info">
          <div v-if="network?.ipv4">IPv4 (局域网): <code>{{ network.ipv4 }}:{{ network.port }}</code></div>
          <div v-if="network?.ipv6">IPv6 (远程): <code>{{ network.ipv6 }}</code></div>
        </div>
      </div>
      <div class="tip">
        <strong>同一路由器：</strong>手机连 WiFi 后扫码即可访问<br />
        <strong>远程访问：</strong>需公网 IPv6 或端口转发
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.config-card {
  margin-bottom: 16px;
  padding: 16px;
  background: var(--bg-input);
  border-radius: var(--radius-md);
}

.config-card:last-child {
  margin-bottom: 0;
}

.config-card h3 {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 12px;
}

.fg {
  margin-bottom: 12px;
}

.fg label {
  display: block;
  font-size: 0.75rem;
  color: var(--text-secondary);
  margin-bottom: 4px;
}

.fg-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.fg-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.status {
  margin-top: 8px;
  font-size: 0.8125rem;
  color: var(--text-muted);
}

.phone-connect {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}

.qr-img {
  width: 100px;
  height: 100px;
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-sm);
  flex-shrink: 0;
}

.phone-info {
  font-size: 0.8125rem;
  color: var(--text-secondary);
  line-height: 2;
}

.phone-info code {
  font-family: var(--font-mono);
  font-size: 0.7rem;
}

.tip {
  margin-top: 12px;
  padding: 10px;
  background: var(--info-bg);
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
  color: var(--info);
  line-height: 1.8;
}

.spinner {
  display: inline-block;
  border: 2px solid var(--border);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  vertical-align: middle;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
