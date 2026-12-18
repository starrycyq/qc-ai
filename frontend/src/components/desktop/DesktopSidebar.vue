<script setup lang="ts">
import FileListPanel from './FileListPanel.vue';
import ShareListPanel from './ShareListPanel.vue';
import TaskListPanel from './TaskListPanel.vue';
import QuickActions from './QuickActions.vue';
import type { FileInfo, ShareItem, TaskItem } from '../../types/api';

defineProps<{
  files: FileInfo[];
  shares: ShareItem[];
  tasks: TaskItem[];
}>();

const emit = defineEmits<{
  (e: 'preview', name: string): void;
  (e: 'reuse', description: string): void;
  (e: 'applyPrompt', prompt: string, agent?: string): void;
  (e: 'deleteShare', id: string): void;
  (e: 'showShareQr', id: string): void;
}>();
</script>

<template>
  <aside class="sidebar">
    <div class="sidebar-scroll">
      <FileListPanel :files="files" @preview="emit('preview', $event)" />
      <ShareListPanel
        :shares="shares"
        @delete="emit('deleteShare', $event)"
        @qr="emit('showShareQr', $event)"
      />
      <TaskListPanel :tasks="tasks" @reuse="emit('reuse', $event)" />

      <QuickActions @apply="(p: string, a?: string) => emit('applyPrompt', p, a)" />
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  width: 300px;
  border-right: 1px solid var(--border);
  background: var(--bg-sidebar);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  height: 100%;
  overflow: hidden;
}

.sidebar-scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  min-height: 0;
}


@media (max-width: 1100px) {
  .sidebar {
    width: 220px;
  }
}

@media (max-width: 800px) {
  .sidebar {
    width: 200px;
  }
}
</style>
