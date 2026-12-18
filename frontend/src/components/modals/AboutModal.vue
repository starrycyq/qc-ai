<script setup lang="ts">
import AppModal from '../common/AppModal.vue';
import { useNetwork } from '../../composables/useNetwork';

const { network } = useNetwork();
</script>

<template>
  <AppModal id="about" title="关于" icon="info" :max-width="400">
    <div class="about-body">
      <p class="app-name">QC v2.3.0</p>
      <p class="app-tagline">跨端自治 AI 执行体</p>
      <div class="app-info">
        <div>IPv6: {{ network?.ipv6 || '未检测到' }}</div>
        <div>IPv4: {{ network?.ipv4 || '未检测到' }}</div>
        <div>端口: {{ network?.serverUrl || '-' }}</div>
        <div class="token-row">Token: <code>{{ network?.token || '-' }}</code></div>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.about-body {
  text-align: center;
  padding: 24px;
}

.app-name {
  font-size: 1rem;
  font-weight: 600;
  margin-bottom: 4px;
}

.app-tagline {
  font-size: 0.8125rem;
  color: var(--text-muted);
  margin-bottom: 12px;
}

.app-info {
  font-size: 0.75rem;
  color: var(--text-secondary);
  line-height: 1.8;
}

.token-row {
  margin-top: 8px;
}

.token-row code {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  background: var(--bg-input);
  padding: 2px 6px;
  border-radius: 4px;
}
</style>
