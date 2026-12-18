<script setup lang="ts">
import { computed, ref } from 'vue';
import { renderMarkdown } from '../../composables/useMarkdown';
import type { ChatMsg } from '../../composables/useChat';
import ThinkingSteps from './ThinkingSteps.vue';
import MobilePreviewModal from '../mobile/MobilePreviewModal.vue';
import { filesApi } from '../../utils/api';

const props = defineProps<{
  message: ChatMsg;
}>();

const rendered = computed(() => {
  if (props.message.role === 'user') return '';
  return renderMarkdown(props.message.content || '');
});

const avatar = computed(() => (props.message.role === 'user' ? 'Q' : 'A'));

// 生成文件卡片：点击卡片直接查看（弹窗内按类型内联预览或下载）
const previewFile = ref<string | null>(null);
function openFile(name: string) {
    previewFile.value = name;
}
function downloadFile(name: string) {
    window.open(filesApi.downloadUrl(name), '_blank');
}
const fileMeta = computed(() => {
    const f = props.message.files?.[0];
    if (!f) return null;
    const ext = f.name.split('.').pop()?.toLowerCase() || '';
    const inline = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'xlsx', 'xls', 'pdf'].includes(ext);
    const icon = { png: '🖼', jpg: '🖼', jpeg: '🖼', gif: '🖼', webp: '🖼', svg: '🖼',
        xlsx: '📊', xls: '📊', pdf: '📕', docx: '📄', pptx: '📽' }[ext] || '📄';
    return { ext, inline, icon };
});
</script>

<template>
  <div class="message" :class="message.role">
    <div class="avatar" :class="`${message.role}-avatar`">{{ avatar }}</div>
    <div class="bubble">
      <ThinkingSteps
        v-if="message.thinking && message.thinking.length > 0"
        :steps="message.thinking"
        :pending="message.pending"
      />
      <div v-if="message.role === 'ai'" class="reply-content">
        <div v-if="message.pending && !message.content" class="typing-indicator">
          <span></span><span></span><span></span>
        </div>
        <div v-else v-html="rendered" class="markdown-body" />
      <!-- 生成文件卡片：点击卡片直接查看 -->
      <div v-if="message.files && message.files.length > 0" class="file-cards">
        <div
          v-for="f in message.files"
          :key="f.name"
          class="file-card"
          :class="{ 'file-card--inline': fileMeta?.inline }"
          @click="openFile(f.name)"
        >
          <span class="file-icon">{{ fileMeta?.icon || '📄' }}</span>
          <span class="file-name">{{ f.name }}</span>
          <span class="file-hint">{{ fileMeta?.inline ? '点击查看' : '点击下载' }}</span>
        </div>
      </div>
      </div>
      <div v-else class="user-text">{{ message.content }}</div>
      <MobilePreviewModal :fileName="previewFile" @close="previewFile = null" />
      <div v-if="message.error" class="error-text">{{ message.error }}</div>
    </div>
  </div>
</template>

<style scoped>
.message {
  display: flex;
  gap: 14px;
  margin-bottom: 24px;
  animation: fadeIn 0.25s ease;
}

.message.user {
  flex-direction: row-reverse;
}

.avatar {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-serif);
  font-size: 1rem;
  font-weight: 700;
  font-style: italic;
  flex-shrink: 0;
  margin-top: 2px;
}

.user-avatar {
  color: var(--primary);
}

.ai-avatar {
  color: var(--text-muted);
}

.bubble {
  flex: 1;
  min-width: 0;
  max-width: calc(100% - 42px);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.message.user .bubble {
  align-items: flex-end;
}

.user-text {
  display: inline-block;
  padding: 6px 0 6px 14px;
  border-left: 2px solid var(--primary);
  color: var(--text-primary);
  font-size: 0.9375rem;
  line-height: 1.7;
  word-wrap: break-word;
  white-space: pre-wrap;
  max-width: 100%;
}

.reply-content {
  padding: 0;
  font-size: 0.9375rem;
  line-height: 1.75;
  color: var(--text-primary);
  overflow-wrap: break-word;
}

.markdown-body :deep(p) {
  margin: 0 0 10px;
}

.markdown-body :deep(p:last-child) {
  margin-bottom: 0;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  margin: 6px 0 6px 20px;
  padding: 0;
}

.markdown-body :deep(li) {
  margin: 3px 0;
}

.markdown-body :deep(h1),
.markdown-body :deep(h2),
.markdown-body :deep(h3) {
  font-family: var(--font-serif);
  margin: 16px 0 8px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.markdown-body :deep(h1) {
  font-size: 1.375rem;
}

.markdown-body :deep(h2) {
  font-size: 1.125rem;
}

.markdown-body :deep(h3) {
  font-size: 1rem;
}

.markdown-body :deep(table) {
  border-collapse: collapse;
  width: 100%;
  margin: 10px 0;
  font-size: 0.8125rem;
}

.markdown-body :deep(th),
.markdown-body :deep(td) {
  border: 1px solid var(--border);
  padding: 6px 10px;
  text-align: left;
}

.markdown-body :deep(th) {
  background: var(--bg-input);
  font-weight: 600;
}

.markdown-body :deep(a) {
  color: var(--primary);
  text-decoration: none;
  border-bottom: 1px solid var(--primary-light);
}

.markdown-body :deep(a:hover) {
  border-bottom-color: var(--primary);
}

.markdown-body :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-md);
  margin: 8px 0;
  border: 1px solid var(--border);
}

.markdown-body :deep(blockquote) {
  border-left: 2px solid var(--primary);
  margin: 10px 0;
  padding: 4px 0 4px 14px;
  color: var(--text-secondary);
  font-style: italic;
}

.error-text {
  font-size: 0.75rem;
  color: var(--error);
  padding: 4px 0;
}

.file-cards {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}

.file-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  font-size: 0.8125rem;
  cursor: pointer;
  transition: all 0.15s;
}

.file-card:hover {
  border-color: var(--primary);
  background: var(--primary-light);
}

.file-card:active {
  transform: scale(0.98);
}

.file-icon {
  font-size: 1.1rem;
  flex-shrink: 0;
}

.file-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-primary);
  font-weight: 500;
}

.file-hint {
  flex-shrink: 0;
  font-size: 0.6875rem;
  color: var(--text-muted);
}

.typing-indicator {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
}

.typing-indicator span {
  width: 5px;
  height: 5px;
  background: var(--text-muted);
  border-radius: 50%;
  animation: typingBounce 1.3s ease-in-out infinite;
}

.typing-indicator span:nth-child(2) {
  animation-delay: 0.2s;
}

.typing-indicator span:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes typingBounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.3;
  }
  30% {
    transform: translateY(-4px);
    opacity: 1;
  }
}
</style>
