<script setup lang="ts">
import { useSessions } from '../../composables/useSessions';
import Icon from '../common/Icon.vue';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'select', messages: Array<{ role: string; content: string }>): void;
  (e: 'create'): void;
}>();

const { sessions, currentSessionId, loadSessions, selectSession, createSession, deleteSession } =
  useSessions();

async function onSelect(id: string) {
  const messages = await selectSession(id);
  emit('select', messages);
  emit('close');
}

async function onCreate() {
  await createSession();
  emit('create');
  emit('close');
}

async function onDelete(id: string) {
  await deleteSession(id);
}
</script>

<template>
  <transition name="drawer">
    <div v-if="open" class="session-drawer">
      <div class="session-overlay" @click="emit('close')" />
      <div class="session-panel">
        <div class="session-hd">
          <h3>会话</h3>
          <div class="hd-actions">
            <button class="hd-btn primary" title="新建" @click="onCreate">
              <Icon name="plus" :size="16" />
            </button>
            <button class="hd-btn" title="关闭" @click="emit('close')">
              <Icon name="x" :size="16" />
            </button>
          </div>
        </div>
        <div class="session-list">
          <div v-if="sessions.length === 0" class="session-empty">暂无会话</div>
          <div
            v-for="s in sessions"
            :key="s.id"
            class="session-item"
            :class="{ active: s.id === currentSessionId }"
            @click="onSelect(s.id)"
          >
            <div class="session-title">{{ s.title || '未命名会话' }}</div>
            <div class="session-meta">
              <span v-if="s.updatedAt">{{ new Date(s.updatedAt).toLocaleString('zh-CN') }}</span>
              <button class="del-btn" @click.stop="onDelete(s.id)" title="删除">
                <Icon name="trash" :size="12" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped>
.session-drawer {
  position: fixed;
  inset: 0;
  z-index: 900;
}

.session-overlay {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
}

.session-panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 80%;
  max-width: 320px;
  background: var(--bg-card);
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-xl);
}

.session-hd {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px;
  border-bottom: 1px solid var(--border);
}

.session-hd h3 {
  font-size: 1rem;
  font-weight: 600;
}

.hd-actions {
  display: flex;
  gap: 6px;
}

.hd-btn {
  width: 32px;
  height: 32px;
  border: none;
  background: var(--bg-input);
  border-radius: 8px;
  color: var(--text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.hd-btn.primary {
  background: var(--primary-light);
  color: var(--primary);
}

.hd-btn:hover {
  background: var(--bg-hover);
}

.session-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.session-empty {
  padding: 24px;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.875rem;
}

.session-item {
  padding: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--transition-fast);
  margin-bottom: 4px;
}

.session-item:hover {
  background: var(--bg-hover);
}

.session-item.active {

  border-left: 3px solid var(--primary);
}

.session-title {
  font-size: 0.875rem;
  color: var(--text-primary);
  font-weight: 500;
  margin-bottom: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.7rem;
  color: var(--text-muted);
}

.del-btn {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 2px;
  border-radius: 4px;
  display: flex;
  align-items: center;
}

.del-btn:hover {
  color: var(--error);
  background: var(--error-bg);
}

.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.2s ease;
}

.drawer-enter-active .session-panel,
.drawer-leave-active .session-panel {
  transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}

.drawer-enter-from .session-panel,
.drawer-leave-to .session-panel {
  transform: translateX(100%);
}
</style>
