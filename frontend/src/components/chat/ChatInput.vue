<script setup lang="ts">
import { ref, nextTick } from 'vue';
import Icon from '../common/Icon.vue';
import { filesApi } from '../../utils/api';
import { useToast } from '../../composables/useToast';

const props = defineProps<{
  disabled?: boolean;
  placeholder?: string;
  multiline?: boolean;
}>();

const emit = defineEmits<{ (e: 'submit', text: string): void }>();

const { showToast } = useToast();
const text = ref('');
const inputEl = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
const fileInputEl = ref<HTMLInputElement | null>(null);
const uploading = ref(false);

function submit() {
  const v = text.value.trim();
  if (!v || props.disabled) return;
  emit('submit', v);
  text.value = '';
  if (props.multiline && inputEl.value instanceof HTMLTextAreaElement) {
    inputEl.value.style.height = 'auto';
  }
}

function onInput() {
  if (props.multiline && inputEl.value instanceof HTMLTextAreaElement) {
    inputEl.value.style.height = 'auto';
    inputEl.value.style.height = Math.min(inputEl.value.scrollHeight, 120) + 'px';
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    submit();
  }
}

async function handleFileUpload(e: Event) {
  const target = e.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;
  target.value = '';

  uploading.value = true;
  try {
    const result = await filesApi.upload(file);
    showToast(`已上传: ${result.fileName}`, 'success');
    const hint = `编辑文件 "${result.fileName}"`;
    text.value = text.value.trim() ? `${text.value}\n${hint}` : hint;
    nextTick(() => inputEl.value?.focus());
  } catch (err) {
    showToast(err instanceof Error ? err.message : '上传失败', 'error');
  } finally {
    uploading.value = false;
  }
}

defineExpose({
  setText(v: string) {
    text.value = v;
    nextTick(() => inputEl.value?.focus());
  },
  focus() {
    inputEl.value?.focus();
  },
});
</script>

<template>
  <div class="chat-input">
    <form @submit.prevent="submit">
      <div class="input-wrap">
        <textarea
          v-if="multiline"
          ref="inputEl"
          v-model="text"
          class="input"
          :placeholder="placeholder || '描述你的需求...'"
          rows="1"
          autocomplete="off"
          @input="onInput"
          @keydown="onKeyDown"
        />
        <input
          v-else
          ref="inputEl"
          v-model="text"
          type="text"
          class="input"
          :placeholder="placeholder || '描述你的需求...'"
          autocomplete="off"
          @keydown="onKeyDown"
        />
      </div>
      <button type="button" class="upload-btn" :disabled="uploading || disabled" @click="fileInputEl?.click()" title="上传文件">
        <Icon name="upload" :size="multiline ? 18 : 16" />
      </button>
      <input ref="fileInputEl" type="file" class="file-hidden" @change="handleFileUpload" />
      <button type="submit" class="send-btn" :disabled="disabled || !text.trim()">
        发送
      </button>
    </form>
  </div>
</template>

<style scoped>
.chat-input {
  padding: 14px 32px;
  padding-bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--border);
  background: var(--bg);
  flex-shrink: 0;
}

form {
  display: flex;
  gap: 10px;
  align-items: flex-end;
}

.input-wrap {
  flex: 1;
  position: relative;
}

.input {
  width: 100%;
  padding: 8px 4px;
  background: transparent;
  border: none;
  border-bottom: 1px solid var(--border-strong);
  border-radius: 0;
  font-size: 0.9375rem;
  color: var(--text-primary);
  outline: none;
  font-family: var(--font-sans);
  transition: border-color var(--transition-fast);
  resize: none;
  min-height: 36px;
  max-height: 120px;
  line-height: 1.6;
}

.input:focus {
  border-bottom-color: var(--primary);
  box-shadow: none;
}

.input::placeholder {
  color: var(--text-muted);

}

.file-hidden {
  display: none;
}

.upload-btn {
  padding: 6px;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: color var(--transition-fast);
}

.upload-btn:hover:not(:disabled) {
  color: var(--primary);
}

.upload-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.send-btn {
  padding: 6px 16px;
  height: 32px;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--primary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-family: var(--font-serif);
  font-size: 0.875rem;
  font-weight: 600;

  transition: color var(--transition-fast);
}

.send-btn:hover:not(:disabled) {
  color: var(--primary-hover);
}

.send-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.send-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
  transform: none;
}
</style>
