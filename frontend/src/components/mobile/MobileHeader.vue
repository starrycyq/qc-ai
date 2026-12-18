<script setup lang="ts">

import Icon from '../common/Icon.vue';

defineProps<{
  status?: string;
}>();

const emit = defineEmits<{
  (e: 'toggleSessions'): void;
}>();
</script>

<template>
  <header class="mobile-header">
    <div class="header-left">
      <div class="logo">
        <Icon name="robot" :size="18" />
      </div>
      <div class="header-info">
        <h1>QC</h1>
        <div class="status">{{ status || '就绪' }}</div>
      </div>
    </div>
    <div class="header-btns">
      <button class="header-btn" title="会话" @click="emit('toggleSessions')">
        <Icon name="chat" :size="18" />
      </button>

    </div>
  </header>
</template>

<style scoped>
.mobile-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background: var(--bg-card);
  color: var(--text-primary);
  flex-shrink: 0;
  border-bottom: 1px solid var(--border);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo {
  width: 32px;
  height: 32px;
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-primary);
  flex-shrink: 0;
}

.header-info h1 {
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.2;
}

.status {
  font-size: 0.7rem;
  color: var(--text-muted);
}

.header-btns {
  display: flex;
  gap: 6px;
  align-items: center;
}

.header-btn {
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--radius-md);
  color: var(--text-secondary);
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

:deep(.theme-btn) {
  color: var(--text-secondary);
}

:deep(.theme-btn):hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
</style>
