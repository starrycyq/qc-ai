<script setup lang="ts">
import { computed } from 'vue';
import type { HealthStatus } from '../../types/api';

const props = withDefaults(
  defineProps<{
    status?: HealthStatus;
    label?: string;
  }>(),
  {},
);

const cls = computed(() => props.status ?? 'healthy');
const text = computed(() => {
  if (props.label) return props.label;
  if (cls.value === 'healthy') return '健康';
  if (cls.value === 'warning') return '警告';
  return '异常';
});
</script>

<template>
  <span class="health-indicator">
    <span class="health-dot" :class="cls" />
    <span class="health-text">{{ text }}</span>
  </span>
</template>

<style scoped>
.health-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-primary);
}

.health-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.health-dot.healthy {
  background: #22c55e;
  box-shadow: 0 0 8px rgba(34, 197, 94, 0.5);
  animation: pulse 2s infinite;
}

.health-dot.warning {
  background: #f59e0b;
  box-shadow: 0 0 8px rgba(245, 158, 11, 0.5);
}

.health-dot.critical {
  background: #ef4444;
  box-shadow: 0 0 8px rgba(239, 68, 68, 0.5);
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.4;
  }
}
</style>
