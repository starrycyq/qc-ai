<script setup lang="ts">
import Icon from './Icon.vue';
import type { IconName } from '../../utils/icons';

defineProps<{
  title?: string;
  desc?: string;
  icon?: IconName;
  iconSize?: number;
}>();
</script>

<template>
  <div class="empty-state">
    <div v-if="icon" class="empty-icon">
      <Icon :name="icon" :size="iconSize ?? 48" />
    </div>
    <h3 v-if="title">{{ title }}</h3>
    <p v-if="desc">{{ desc }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-12) var(--space-6);
  text-align: center;
  color: var(--text-muted);
}

.empty-icon {
  width: 56px;
  height: 56px;
  margin-bottom: var(--space-5);
  opacity: 0.2;
  display: flex;
  align-items: center;
  justify-content: center;
}

h3 {
  font-family: var(--font-serif);
  font-size: 1.0625rem;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: var(--space-2);
  letter-spacing: -0.01em;
}

p {
  font-size: 0.8125rem;
  max-width: 280px;
  line-height: 1.7;
  position: relative;
  padding-top: var(--space-3);
}

p::before {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 24px;
  height: 1px;
  background: var(--border-strong);
}
</style>
