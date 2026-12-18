<script setup lang="ts">
import { ref } from 'vue';
import { formatTime, getTaskTag } from '../../utils/format';
import EmptyState from '../common/EmptyState.vue';
import type { TaskItem } from '../../types/api';

const props = defineProps<{
  tasks: TaskItem[];
}>();

const emit = defineEmits<{ (e: 'reuse', description: string): void }>();
const collapsed = ref(false);
</script>

<template>
  <div class="sidebar-section" :class="{ collapsed }">
    <div class="sidebar-section-hd" @click="collapsed = !collapsed">
      <h3>

        <span class="sec-title">最近任务</span>
        <span class="sec-sub">TASKS</span>
        <span class="count">{{ tasks.length }}</span>
      </h3>
      <span class="toggle">▼</span>
    </div>
    <div class="sidebar-section-bd fixed-height">
      <EmptyState v-if="tasks.length === 0" desc="暂无任务" />
      <template v-else>
        <div
          v-for="(t, idx) in tasks"
          :key="idx"
          class="task-item"
          @click="emit('reuse', t.description)"
        >
          <div class="task-desc">{{ t.description }}</div>
          <div class="task-meta">
            <span>{{ formatTime(t.time) }}</span>
            <span v-if="getTaskTag(t.intent)" class="task-tag" :class="getTaskTag(t.intent)!.cls">
              {{ getTaskTag(t.intent)!.tag }}
            </span>
            <span v-if="t.files_created?.length">{{ t.files_created.length }}个文件</span>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.sidebar-section {
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.sidebar-section-hd {
  padding: 14px 16px 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  user-select: none;
  border-top: 1px solid var(--border-light);
}

.sidebar-section-hd h3 {
  display: flex;
  align-items: baseline;
  gap: 6px;
}


.sec-title {
  font-family: var(--font-serif);
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.sec-sub {
  font-family: var(--font-sans);
  font-size: 0.6rem;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 1.2px;
}

.count {
  background: transparent;
  color: var(--primary);
  padding: 0;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 600;
  margin-left: 2px;
}

.toggle {
  color: var(--text-muted);
  transition: transform var(--transition-fast);
  font-size: 0.7rem;
}

.collapsed .toggle {
  transform: rotate(-90deg);
}

.collapsed .sidebar-section-bd {
  display: none;
}

.sidebar-section-bd {
  padding: 0 8px 8px;
  overflow-y: auto;
}

.fixed-height {
  max-height: 200px;
}

.task-item {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 150ms;
  margin-bottom: 2px;
}

.task-item:hover {
  background: var(--bg-hover);
}

.task-desc {
  font-size: 0.8125rem;
  color: var(--text-primary);
  line-height: 1.4;
}

.task-meta {
  font-size: 0.6875rem;
  color: var(--text-muted);
  margin-top: 3px;
  display: flex;
  gap: 8px;
}

.task-tag {
  display: inline-block;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 0.625rem;
  font-weight: 500;
}

.task-tag.excel {
  background: #d1fae5;
  color: #065f46;
}
.task-tag.ppt {
  background: #fee2e2;
  color: #991b1b;
}
.task-tag.pdf {
  background: #fef3c7;
  color: #92400e;
}
.task-tag.word {
  background: #dbeafe;
  color: #1e40af;
}
.task-tag.other {
  background: var(--bg-input);
  color: var(--text-secondary);
}

</style>
