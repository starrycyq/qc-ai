<script setup lang="ts">
import { computed } from 'vue';
import { useTheme } from '../../composables/useTheme';
import Icon from './Icon.vue';

const { isDark, toggle } = useTheme();
const icon = computed(() => (isDark.value ? 'sun' : 'moon'));
</script>

<template>
  <button class="theme-btn" @click="toggle" title="切换主题">
    <Icon :name="icon" :size="15" />
  </button>
</template>

<style scoped>
.theme-btn {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-muted);
  padding: 4px;
  display: flex;
  align-items: center;
  transition: all var(--transition-fast);
  border-radius: var(--radius-sm);
}

.theme-btn:hover {
  color: var(--text-primary);
  background: var(--bg-hover);
}
</style>
