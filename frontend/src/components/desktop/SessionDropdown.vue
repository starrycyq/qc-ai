<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue';
import Icon from '../common/Icon.vue';
import type { Session } from '../../types/api';

const props = defineProps<{
  sessions: Session[];
  currentSessionId: string | null;
}>();

const emit = defineEmits<{
  (e: 'select', id: string): void;
  (e: 'create'): void;
  (e: 'delete', id: string): void;
  (e: 'rename', id: string, title: string): void;
  (e: 'close'): void;
}>();

const dropdownRef = ref<HTMLElement | null>(null);
const editingId = ref<string | null>(null);
const editingTitle = ref('');

function startRename(s: Session) {
  editingId.value = s.id;
  editingTitle.value = s.title || '';
}

function confirmRename() {
  if (editingId.value && editingTitle.value.trim()) {
    emit('rename', editingId.value, editingTitle.value.trim());
  }
  editingId.value = null;
}

function onDelete(id: string) {
  if (confirm('确定删除这个会话吗？')) {
    emit('delete', id);
  }
}

function onOutsideClick(e: MouseEvent) {
  if (dropdownRef.value && !dropdownRef.value.contains(e.target as Node)) {
    emit('close');
  }
}

onMounted(() => {
  nextTick(() => {
    document.addEventListener('click', onOutsideClick);
  });
});
onUnmounted(() => {
  document.removeEventListener('click', onOutsideClick);
});

function formatTime(ts: string | undefined) {
  if (!ts) return '';
  const diff = Date.now() - new Date(ts).getTime();
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  return `${Math.floor(diff / 86400000)}天前`;
}
</script>

<template>
  <div ref="dropdownRef" class="session-dropdown">
    <div class="dropdown-hd">
      <span>会话列表</span>
      <button class="new-btn" @click="emit('create')">
        <Icon name="plus" :size="14" />
        新建
      </button>
    </div>
    <div class="dropdown-list">
      <div v-if="sessions.length === 0" class="dropdown-empty">暂无会话</div>
      <div
        v-for="s in sessions"
        :key="s.id"
        class="session-item"
        :class="{ active: s.id === currentSessionId }"
        @click="!editingId && emit('select', s.id)"
      >
        <template v-if="editingId === s.id">
          <input
            v-model="editingTitle"
            class="rename-input"
            @keyup.enter="confirmRename"
            @blur="confirmRename"
            @click.stop
            ref="editingTitle"
          />
        </template>
        <template v-else>
          <div class="session-info">
            <div class="session-title">{{ s.title || '未命名会话' }}</div>
            <div class="session-time">{{ formatTime(s.updatedAt || s.createdAt) }}</div>
          </div>
          <div class="session-actions">
            <button class="action-btn" @click.stop="startRename(s)" title="重命名">
              <Icon name="edit" :size="13" />
            </button>
            <button class="action-btn danger" @click.stop="onDelete(s.id)" title="删除">
              <Icon name="trash" :size="13" />
            </button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.session-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  margin-top: 6px;
  width: 320px;
  max-height: 420px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);
  z-index: 200;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.dropdown-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.new-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--bg);
  color: var(--primary);
  font-size: 0.75rem;
  font-weight: 500;
  cursor: pointer;
  transition: all var(--transition-fast);
}

.new-btn:hover {
  background: var(--primary-light);
  border-color: var(--primary);
}

.dropdown-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px;
}

.dropdown-empty {
  padding: 32px 16px;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.85rem;
}

.session-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.session-item:hover {
  background: var(--bg-hover, rgba(0, 0, 0, 0.04));
}

.session-item.active {
  background: var(--primary-light);
}

.session-info {
  flex: 1;
  min-width: 0;
}

.session-title {
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.session-item.active .session-title {
  color: var(--primary);
}

.session-time {
  font-size: 0.7rem;
  color: var(--text-muted);
  margin-top: 2px;
}

.session-actions {
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity var(--transition-fast);
}

.session-item:hover .session-actions {
  opacity: 1;
}

.action-btn {
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition-fast);
}

.action-btn:hover {
  background: var(--bg);
  color: var(--text-primary);
}

.action-btn.danger:hover {
  color: var(--error);
}

.rename-input {
  width: 100%;
  padding: 4px 8px;
  border: 1px solid var(--primary);
  border-radius: var(--radius-sm);
  font-size: 0.85rem;
  background: var(--bg);
  color: var(--text-primary);
  outline: none;
}
</style>
