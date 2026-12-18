<script setup lang="ts">
import { ref } from 'vue';
import { filesApi } from '../../utils/api';
import { useToast } from '../../composables/useToast';
import { formatFileSize, formatTime } from '../../utils/format';

import Icon from '../common/Icon.vue';
import FileIcon from '../common/FileIcon.vue';
import EmptyState from '../common/EmptyState.vue';
import type { FileInfo } from '../../types/api';

const props = defineProps<{
  files: FileInfo[];
}>();

const emit = defineEmits<{ (e: 'preview', name: string): void }>();
const { showToast } = useToast();
const collapsed = ref(false);

function download(name: string) {
  window.open(filesApi.downloadUrl(name), '_blank');
}

function copyFileName(name: string) {
  navigator.clipboard?.writeText(name).then(
    () => showToast('文件名已复制', 'success'),
    () => showToast('复制失败', 'error'),
  );
}
</script>

<template>
  <div class="sidebar-section" :class="{ collapsed }">
    <div class="sidebar-section-hd" @click="collapsed = !collapsed">
      <h3>

        <span class="sec-title">文件管理</span>
        <span class="sec-sub">FILES</span>
        <span class="count">{{ files.length }}</span>
      </h3>
      <span class="toggle">▼</span>
    </div>
    <div class="sidebar-section-bd fixed-height">
      <EmptyState v-if="files.length === 0" desc="暂无文件" />
      <template v-else>
        <div
          v-for="f in files"
          :key="f.name"
          class="file-item"
          @click="emit('preview', f.name)"
        >
          <FileIcon :name="f.name" />
          <div class="file-info">
            <div class="file-name" :title="f.name">{{ f.name }}</div>
            <div class="file-meta">{{ formatFileSize(f.size) }} · {{ formatTime(f.modifiedAt) }}</div>
          </div>
          <div class="file-actions">
            <button class="file-action-btn" @click.stop="download(f.name)" title="下载">
              <Icon name="download" :size="14" />
            </button>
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
  flex-shrink: 0;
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

.file-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 150ms;
}

.file-item:hover {
  background: var(--bg-hover);
}


.file-info {
  flex: 1;
  min-width: 0;
}

.file-name {
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-meta {
  font-size: 0.6875rem;
  color: var(--text-muted);
  margin-top: 1px;
}

.file-actions {
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 150ms;
}

.file-item:hover .file-actions {
  opacity: 1;
}

.file-action-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.file-action-btn:hover {
  background: var(--bg-hover);
  color: var(--primary);
}

</style>
