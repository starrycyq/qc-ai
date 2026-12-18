<script setup lang="ts">
import { ref } from 'vue';
import { useModal } from '../../composables/useModal';
import { formatFileSize, formatTime } from '../../utils/format';
import Icon from '../common/Icon.vue';
import FileIcon from '../common/FileIcon.vue';
import EmptyState from '../common/EmptyState.vue';
import type { ShareItem } from '../../types/api';

defineProps<{
  shares: ShareItem[];
}>();

const { open } = useModal();
const collapsed = ref(false);

defineEmits<{ (e: 'delete', id: string): void; (e: 'qr', id: string): void }>();
</script>

<template>
  <div class="sidebar-section" :class="{ collapsed }">
    <div class="sidebar-section-hd" @click="collapsed = !collapsed">
      <h3>

        <span class="sec-title">文件分享</span>
        <span class="sec-sub">SHARES</span>
        <span class="count">{{ shares.length }}</span>
      </h3>
      <span class="toggle">▼</span>
    </div>
    <div class="sidebar-section-bd">
      <button class="btn btn-primary btn-sm share-create-btn" @click="open('share')">
        <Icon name="upload" :size="13" />
        <span>分享文件</span>
      </button>
      <EmptyState v-if="shares.length === 0" desc="暂无分享" />
      <template v-else>
        <div v-for="s in shares" :key="s.id" class="file-item">
          <FileIcon :name="s.fileName" />
          <div class="file-info">
            <div class="file-name" :title="s.fileName">{{ s.fileName }}</div>
            <div class="file-meta">{{ formatFileSize(s.fileSize) }} · 过期: {{ formatTime(s.expiresAt) }}</div>
          </div>
          <div class="file-actions">
            <button class="file-action-btn" @click.stop="$emit('qr', s.id)" title="二维码">
              <Icon name="qr" :size="14" />
            </button>
            <button class="file-action-btn" @click.stop="$emit('delete', s.id)" title="删除">
              <Icon name="trash" :size="14" />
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
}

.share-create-btn {
  width: 100%;
  margin-bottom: 8px;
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

.file-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  font-weight: 600;
  flex-shrink: 0;
}

.file-icon.xlsx {
  background: #d1fae5;
  color: #065f46;
}
.file-icon.pptx {
  background: #fee2e2;
  color: #991b1b;
}
.file-icon.pdf {
  background: #fef3c7;
  color: #92400e;
}
.file-icon.png,
.file-icon.jpg,
.file-icon.jpeg,

.file-icon.gif,
.file-icon.webp,
.file-icon.svg {
  background: #dbeafe;
  color: #1e40af;
}
.file-icon.default {
  background: var(--bg-input);
  color: var(--text-secondary);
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

.empty-state {
  padding: var(--space-4);
  font-size: 0.8125rem;
  text-align: center;
  color: var(--text-muted);
}
</style>
