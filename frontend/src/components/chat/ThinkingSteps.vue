<script setup lang="ts">
import { ref, watch, onMounted, onUpdated, nextTick } from 'vue';
import Icon from '../common/Icon.vue';
import type { ThinkingStep } from '../../composables/useChat';

const props = defineProps<{
  steps: ThinkingStep[];
  pending?: boolean;
}>();

const detailsEl = ref<HTMLDetailsElement | null>(null);
const open = ref(true);

// 有新步骤时自动展开
watch(
  () => props.steps.length,
  () => {
    open.value = true;
  },
);

// 完成后短暂延迟折叠
watch(
  () => props.pending,
  (newVal, oldVal) => {
    if (oldVal && !newVal && props.steps.length > 0) {
      setTimeout(() => {
        open.value = false;
      }, 500);
    }
  },
);
</script>

<template>
  <details v-if="steps.length > 0" ref="detailsEl" class="thinking-steps" :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>
      <span>思考过程</span>
      <span class="step-count">{{ steps.length }}</span>
    </summary>
    <div class="thinking-content">
      <div
        v-for="(step, idx) in steps"
        :key="idx"
        class="thinking-step"
        :class="{ loading: !step.done }"
      >
        <span class="step-icon">
          <Icon v-if="step.done" name="check" :size="12" />
          <span v-else class="spinner" style="width: 12px; height: 12px; border-width: 2px" />
        </span>
        <span class="step-text">{{ step.text }}</span>
      </div>
    </div>
  </details>
</template>

<style scoped>
.thinking-steps {
  margin-bottom: 12px;
  font-size: 0.8125rem;
}

summary {
  color: var(--text-muted);
  font-size: 0.75rem;
  padding: 4px 0;
  cursor: pointer;
  user-select: none;
  display: flex;
  align-items: center;
  gap: 8px;
}

summary:hover {
  color: var(--text-secondary);
}

.step-count {
  background: var(--bg-input);
  color: var(--text-muted);
  padding: 1px 6px;
  border-radius: var(--radius-full);
  font-size: 0.65rem;
}

.thinking-content {
  padding: 8px 0;
  border-left: 2px solid var(--border);
  margin-left: 4px;
  padding-left: 12px;
}

.thinking-step {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
  color: var(--text-muted);
  font-size: 0.75rem;
}

.thinking-step.loading {
  color: var(--primary);
}

.step-icon {
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.spinner {
  display: inline-block;
  border: 2px solid var(--border);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
