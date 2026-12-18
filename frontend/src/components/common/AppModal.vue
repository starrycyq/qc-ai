<script setup lang="ts">
import { useModal, type ModalId } from '../../composables/useModal';
import Icon from './Icon.vue';
import type { IconName } from '../../utils/icons';

const props = withDefaults(
  defineProps<{
    id: ModalId;
    title: string;
    icon?: IconName;
    wide?: boolean;
    maxWidth?: number;
    showClose?: boolean;
  }>(),
  { showClose: true, wide: false, maxWidth: undefined },
);

const { isOpen, close } = useModal();
const emit = defineEmits<{ (e: 'open'): void }>();

function onEnter() {
  if (isOpen(props.id)) emit('open');
}
</script>

<template>
  <transition name="modal">
    <div
      v-if="isOpen(id)"
      class="modal-overlay"
      @click.self="close"
      @vue:mounted="onEnter"
    >
      <div
        class="modal-box"
        :class="{ wide }"
        :style="maxWidth ? { maxWidth: maxWidth + 'px' } : {}"
        @click.stop
      >
        <div class="modal-hd">
          <h2>
            <Icon v-if="icon" :name="icon" :size="17" />
            <span>{{ title }}</span>
          </h2>
          <div class="modal-actions">
            <slot name="actions" />
            <button v-if="showClose" class="close-btn" @click="close" title="关闭">
              <Icon name="x" :size="20" />
            </button>
          </div>
        </div>
        <div class="modal-bd">
          <slot />
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(60, 50, 30, 0.35);
  backdrop-filter: blur(4px);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-box {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  max-width: 620px;
  width: 90vw;
  max-height: 80vh;
  overflow-y: auto;
}

.modal-box.wide {
  max-width: 780px;
}

.modal-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px 0;
}

.modal-hd h2 {
  font-family: var(--font-serif);
  font-size: 1.125rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.modal-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.close-btn {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 6px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition-fast);
}

.close-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.modal-bd {
  padding: 16px 24px 24px;
}

.modal-enter-active {
  transition: opacity 0.2s ease;
}
.modal-enter-active .modal-box {
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.25s ease;
}
.modal-enter-from {
  opacity: 0;
}
.modal-enter-from .modal-box {
  opacity: 0;
  transform: scale(0.95);
}
.modal-leave-active {
  transition: opacity 0.2s ease;
}
.modal-leave-to {
  opacity: 0;
}
</style>
