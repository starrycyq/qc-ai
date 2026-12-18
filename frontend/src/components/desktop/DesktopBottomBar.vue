<script setup lang="ts">
import { computed } from 'vue';

import HealthDot from '../common/HealthDot.vue';
import type { HealthInfo } from '../../types/api';
import { formatUptimeShort } from '../../utils/format';

const props = defineProps<{
  health: HealthInfo | null;
  ipv6?: string | null;
}>();

const cpu = computed(() => (props.health?.cpuUsage ?? 0).toFixed(2) + '%');
const mem = computed(() => (props.health?.memoryUsage ?? 0).toFixed(2) + '%');
const uptime = computed(() => formatUptimeShort(props.health?.uptime ?? 0));
const healthLabel = computed(() => {
  const s = props.health?.status;
  return s === 'healthy' ? '系统健康' : s === 'warning' ? '系统警告' : '系统异常';
});
</script>

<template>
  <div class="bottom-bar">

    <span class="status">
      <HealthDot :status="health?.status" />
    </span>
    <span class="sep" />
    <span>CPU: <span class="num">{{ cpu }}</span></span>
    <span class="sep" />
    <span>内存: <span class="num">{{ mem }}</span></span>
    <span class="sep" />
    <span>运行: <span class="num">{{ uptime }}</span></span>
    <span class="spacer" />
    <span class="ip">IPv6: {{ ipv6 || '未检测到' }}</span>
  </div>
</template>

<style scoped>
.bottom-bar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 28px;
  background: var(--bg-card);
  border-top: 1px solid var(--border);
  font-size: 0.75rem;
  color: var(--text-muted);
  flex-shrink: 0;
  letter-spacing: 0.02em;
}

.sep {
  width: 1px;
  height: 12px;
  background: var(--border);
  flex-shrink: 0;
}

.spacer {
  flex: 1;
}

.num {
  color: var(--text-secondary);
  font-weight: 500;
}

.ip {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--text-secondary);
}
</style>
