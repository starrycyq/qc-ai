<script setup lang="ts">
import { ref, computed } from 'vue';
import { useModal } from '../../composables/useModal';
import { useNetwork } from '../../composables/useNetwork';
import { useMonitoring } from '../../composables/useMonitoring';
import { useConfig } from '../../composables/useConfig';
import Icon from '../common/Icon.vue';
import ColorPicker from '../common/ColorPicker.vue';
import SessionDropdown from './SessionDropdown.vue';
import type { Session } from '../../types/api';

defineProps<{
  providerName: string;
  expanded?: boolean;
  sessions: Session[];
  currentSessionId: string | null;
  currentSessionTitle: string;
}>();

const emit = defineEmits<{
  (e: 'selectSession', id: string): void;
  (e: 'createSession'): void;
  (e: 'deleteSession', id: string): void;
  (e: 'renameSession', id: string, title: string): void;
}>();

const { open } = useModal();
const { network } = useNetwork();
const { health } = useMonitoring();
const { config } = useConfig();

const sessionDropdownOpen = ref(false);

const connStatus = computed(() => {
  const h = health.value;
  const ipv6 = network.value?.ipv6;
  if (!h) return { dot: 'offline', text: '后端未连接' };
  if (h.status === 'critical') return { dot: 'offline', text: h.recommendations?.[0] || '系统资源不足' };
  if (!config.value?.apiKey) return { dot: 'warn', text: '未配置 AI 模型' };
  if (ipv6) return { dot: 'online', text: '远程可访问' };
  return { dot: 'lan', text: '仅局域网' };
});
</script>

<template>
  <header class="header">
    <div class="header-left">

      <div class="session-trigger-wrap">
        <button class="qc-btn" @click.stop="sessionDropdownOpen = !sessionDropdownOpen">
          <span class="brand-name">QC</span>
          <span class="brand-sub">Agent</span>
          <Icon name="chevron-down" :size="13" class="chevron" />
        </button>
        <span v-if="currentSessionTitle" class="session-name">{{ currentSessionTitle }}</span>
        <SessionDropdown
          v-if="sessionDropdownOpen"
          :sessions="sessions"
          :current-session-id="currentSessionId"
          @select="(id) => { emit('selectSession', id); sessionDropdownOpen = false; }"
          @create="() => { emit('createSession'); sessionDropdownOpen = false; }"
          @delete="(id) => emit('deleteSession', id)"
          @rename="(id, title) => emit('renameSession', id, title)"
          @close="sessionDropdownOpen = false"
        />
      </div>
      <span class="model-badge">{{ providerName }}</span>
      <span class="conn-badge" :class="connStatus.dot">
        <span class="conn-dot" />
        {{ connStatus.text }}
      </span>
    </div>
    <div class="header-right" v-show="expanded">
      <ColorPicker />
      <button class="header-btn" @click="open('config')" title="设置">
        <Icon name="settings" :size="15" />
      </button>
      <button class="header-btn" @click="open('monitor')" title="监控">
        <Icon name="chart" :size="15" />
      </button>

      <button class="header-btn" @click="open('about')" title="关于">
        <Icon name="info" :size="15" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.header {
  padding: 0 28px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--bg-card);
  z-index: 100;
  min-height: 60px;
  gap: 16px;
  border-bottom: 1px solid var(--border);
  box-shadow: inset 0 -2px 0 var(--border-light);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-shrink: 0;
}

.session-trigger-wrap {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
}

.qc-btn {
  display: flex;
  align-items: baseline;
  gap: 5px;
  padding: 6px 14px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--transition-fast);
  box-shadow: 0 1px 2px rgba(60, 50, 30, 0.04);
}

.qc-btn:hover {
  border-color: var(--border-strong);
  box-shadow: 0 2px 6px rgba(60, 50, 30, 0.08);
  transform: translateY(-1px);
}

.qc-btn:hover .brand-name {
  color: var(--primary);
}

.brand-name {
  font-family: var(--font-serif);
  font-size: 1.375rem;
  font-weight: 700;
  font-style: italic;
  color: var(--text-primary);
  letter-spacing: -0.02em;
  line-height: 1;
  transition: color var(--transition-fast);
}

.brand-sub {
  font-family: var(--font-serif);
  font-size: 0.875rem;
  font-weight: 400;
  color: var(--text-muted);
  letter-spacing: 0.02em;
  line-height: 1;
}

.chevron {
  opacity: 0.4;
  color: var(--text-muted);
  align-self: center;
}

.session-name {
  font-size: 0.8125rem;
  color: var(--text-secondary);
  font-weight: 500;
  max-width: 200px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-left: 12px;
  border-left: 1px solid var(--border);
}

.model-badge {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--text-secondary);
  background: transparent;
  border: 1px solid var(--border);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  font-weight: 500;
  letter-spacing: 0.02em;
}

.conn-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.68rem;
  color: var(--text-muted);
  background: transparent;
  padding: 0;
  font-weight: 500;
  letter-spacing: 0.03em;
}

.conn-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
}

.conn-badge.online .conn-dot {
  background: var(--success);
}

.conn-badge.lan .conn-dot {
  background: var(--warning);
}

.conn-badge.warn .conn-dot {
  background: var(--warning);
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

.conn-badge.offline .conn-dot {
  background: var(--error);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.header-btn {
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition-fast);
}

.header-btn:hover {
  background: var(--bg-hover);
  border-color: var(--border);
  color: var(--text-primary);
}
</style>
