<script setup lang="ts">
import { ref, computed } from 'vue';
import { useModal } from '../../composables/useModal';
import { networkApi } from '../../utils/api';
import { useToast } from '../../composables/useToast';
import type { MonitoringStats, HealthInfo, NetworkInfo } from '../../types/api';
import HealthDot from '../common/HealthDot.vue';
import QrImage from '../common/QrImage.vue';
import Icon from '../common/Icon.vue';

const props = defineProps<{
  stats: MonitoringStats | null;
  health: HealthInfo | null;
  network: NetworkInfo | null;
  providerName: string;
}>();

const { open } = useModal();
const { showToast } = useToast();
const expanded = defineModel<boolean>({ default: false });
const qrMode = ref<'v4' | 'v6'>('v4');

const currentQrImage = computed(() => {
  if (!props.network) return null;
  return qrMode.value === 'v4' ? props.network.qrImageV4 : props.network.qrImageV6;
});

const successRate = computed(() => {
  if (!props.stats || !props.stats.totalExecutions) return 0;
  return ((props.stats.successfulExecutions / props.stats.totalExecutions) * 100).toFixed(1);
});

async function switchNetwork(url: string) {
  try {
    await networkApi.switch(url);
    location.reload();
  } catch (e) {
    showToast('切换失败: ' + (e as Error).message, 'error');
  }
}
</script>

<template>
  <div class="right-col" :class="{ collapsed: !expanded }">
    <button class="toggle-btn" @click="expanded = !expanded" :title="expanded ? '收起' : '展开'">
      <Icon :name="expanded ? 'chevron-right' : 'chevron-left'" :size="16" />
    </button>
    <div v-if="expanded" class="panel-content">
      <!-- 系统监控 -->
      <div class="panel-section">
        <h4>系统监控</h4>
        <div class="monitoring-row">
          <HealthDot
            :status="health?.status"
            :label="health?.status === 'healthy' ? '健康' : health?.status === 'warning' ? '警告' : '异常'"
          />
        </div>
        <div class="stat-mini">
          <div>总执行: <span class="num">{{ stats?.totalExecutions ?? 0 }}</span></div>
          <div>平均耗时: <span class="num">{{ (stats?.averageExecutionTime ?? 0).toFixed(2) }}ms</span></div>
          <div>成功: <span class="num ok">{{ stats?.successfulExecutions ?? 0 }}</span></div>
          <div>超时: <span class="num fail">{{ stats?.timeoutCount ?? 0 }}</span></div>
        </div>
      </div>

      <!-- 手机连接 -->
      <div class="panel-section">
        <h4>手机连接</h4>
        <div class="qr-tabs">
          <button v-if="network?.qrImageV4" :class="{ active: qrMode === 'v4' }" @click="qrMode = 'v4'">IPv4 局域网</button>
          <button v-if="network?.qrImageV6" :class="{ active: qrMode === 'v6' }" @click="qrMode = 'v6'">IPv6 远程</button>
        </div>
        <div class="qr-wrap">
          <QrImage v-if="currentQrImage" :image-url="currentQrImage" :size="140" />
        </div>
        <div class="tip">{{ qrMode === 'v4' ? '同网络扫码访问' : '可远程访问' }}</div>
        <div class="network-addresses">
          <div v-if="network?.ipv4" class="addr-row">
            <span class="badge ipv4" @click="switchNetwork(`http://${network.ipv4}:${network.port}`)">
              IPv4
            </span>
            <code class="addr-text">{{ network.ipv4 }}:{{ network.port }}</code>
          </div>
          <div v-if="network?.ipv6" class="addr-row">
            <span class="badge ipv6" @click="switchNetwork(`http://[${network.ipv6}]:${network.port}`)">
              IPv6
            </span>
            <code class="addr-text">{{ network.ipv6 }}</code>
          </div>
        </div>
      </div>

      <!-- 配置 -->
      <div class="panel-section">
        <h4>配置</h4>
        <div class="panel-row">提供商: <strong>{{ providerName }}</strong></div>
        <button class="btn btn-sm btn-secondary" style="width: 100%; margin-top: 8px" @click="open('config')">
          <Icon name="settings" :size="13" />
          <span>打开设置</span>
        </button>
      </div>
    </div>
    <div v-else class="collapsed-hint"></div>
  </div>
</template>

<style scoped>
.right-col {
  width: 320px;
  border-left: 1px solid var(--border);
  background: var(--bg-sidebar);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  overflow-y: auto;
  padding: 8px 0;
  transition: width var(--transition-normal);
  position: relative;
}

.right-col.collapsed {
  width: 28px;
  padding: 0;
}

.toggle-btn {
  position: absolute;
  top: 50%;
  left: 4px;
  transform: translateY(-50%);
  width: 20px;
  height: 20px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
  transition: all var(--transition-fast);
}

.toggle-btn:hover {
  background: var(--bg-hover);
  color: var(--primary);
}

.panel-content {
  padding: 8px 0 8px 20px;
}

.collapsed-hint {
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100%;
  padding-top: 48px;
}

.panel-section {
  padding: 20px 20px;
  margin: 0;
  border-bottom: 1px solid var(--border);
}

.panel-section:hover {
  box-shadow: none;
}

.panel-section h4 {
  font-family: var(--font-serif);
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: -0.01em;
  margin-bottom: 14px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-light);
}

.monitoring-row {
  margin-bottom: 8px;
}

.stat-mini {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
}

.stat-mini .num {
  font-weight: 700;
  color: var(--text-primary);
  font-size: 0.9375rem;
}

.stat-mini .num.ok {
  color: var(--success);
}

.stat-mini .num.fail {
  color: var(--error);
}

.stat-mini div {
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.tip {
  font-size: 0.75rem;
  color: var(--text-muted);
  margin: 8px 0;
  text-align: center;
}

.qr-wrap {
  display: flex;
  justify-content: center;
  margin: 4px 0;
}

.qr-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 10px;
}

.qr-tabs button {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  color: var(--text-secondary);
  font-size: 0.72rem;
  font-weight: 500;
  cursor: pointer;
  transition: all var(--transition-fast);
}

.qr-tabs button.active {
  background: var(--primary-light);
  color: var(--primary);
  border-color: var(--primary);
}

.network-addresses {
  font-size: 0.75rem;
  line-height: 2;
  margin-top: 4px;
}

.addr-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.badge {
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.65rem;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform var(--transition-fast);
}

.badge:hover {
  transform: scale(1.05);
}

.badge.ipv4 {
  background: var(--primary-light);
  color: var(--primary-text);
}

.badge.ipv6 {
  background: var(--info-bg);
  color: var(--info);
}

.addr-text {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-row {
  font-size: 0.875rem;
  color: var(--text-secondary);
  line-height: 2.2;
  margin-top: 6px;
}

.panel-row strong {
  color: var(--text-primary);
  font-weight: 600;
}

.panel-row code {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  background: var(--bg-input);
  padding: 2px 6px;
  border-radius: 6px;
}

@media (max-width: 1100px) {
  .right-col:not(.collapsed) {
    width: 280px;
  }
}

@media (max-width: 800px) {
  .right-col {
    display: none;
  }
}
</style>
