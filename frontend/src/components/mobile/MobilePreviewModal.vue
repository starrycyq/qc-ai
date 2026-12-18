<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import { filesApi } from '../../utils/api';
import { getExt } from '../../utils/format';
import Icon from '../common/Icon.vue';

const props = defineProps<{
  fileName: string | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const open = computed(() => props.fileName !== null);

const previewUrl = computed(() => {
  if (!props.fileName) return '';
  const ext = getExt(props.fileName);
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
    return filesApi.previewImageUrl(props.fileName);
  }
  if (['xlsx', 'xls'].includes(ext)) {
    return filesApi.previewExcelUrl(props.fileName);
  }
  if (ext === 'pdf') {
    return filesApi.previewPdfUrl(props.fileName);
  }
  return '';
});

const isUnsupported = computed(() => previewUrl.value === '');

// docx 等 Office 文档：浏览器无法内联预览，走下载
const isDownloadOnly = computed(() => {
  if (!props.fileName) return false;
  const ext = getExt(props.fileName);
  return ['docx', 'doc', 'pptx', 'ppt'].includes(ext);
});

function download() {
  if (props.fileName) window.open(filesApi.downloadUrl(props.fileName), '_blank');
}
</script>

<template>
  <transition name="sheet">
    <div v-if="open" class="preview-modal">
      <div class="preview-container">
        <div class="preview-handle" />
        <div class="preview-header">
          <h3>{{ fileName || '文件预览' }}</h3>
          <button class="preview-close" @click="emit('close')">
            <Icon name="x" :size="20" />
          </button>
        </div>
        <div class="preview-body">
          <iframe
            v-if="!isUnsupported && !isDownloadOnly"
            :src="previewUrl"
            class="preview-frame"
            frameborder="0"
            sandbox="allow-same-origin allow-popups"
          />
          <div v-else-if="isDownloadOnly" class="unsupported">
            <p>Office 文档（{{ (fileName || '').split('.').pop() }}）请在电脑端或 WPS 中打开</p>
            <button class="btn btn-primary btn-sm" @click="download">下载到手机</button>
          </div>
          <div v-else class="unsupported">
            <p>此文件类型暂不支持在线预览</p>
            <button class="btn btn-primary btn-sm" @click="download">下载查看</button>
          </div>
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped>
.preview-modal {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.preview-container {
  background: var(--bg-card);
  width: 100%;
  max-width: 640px;
  height: 85vh;
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-xl);
}

.preview-handle {
  width: 40px;
  height: 4px;
  background: var(--text-muted);
  border-radius: 2px;
  margin: 8px auto;
  opacity: 0.5;
}

.preview-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 16px 12px;
  border-bottom: 1px solid var(--border);
}

.preview-header h3 {
  font-size: 0.9375rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.preview-close {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
}

.preview-close:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.preview-body {
  flex: 1;
  overflow: hidden;
}

.preview-frame {
  width: 100%;
  height: 100%;
  border: none;
}

.unsupported {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-muted);
  font-size: 0.875rem;
}

.sheet-enter-active,
.sheet-leave-active {
  transition: opacity 0.2s ease;
}

.sheet-enter-active .preview-container,
.sheet-leave-active .preview-container {
  transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}

.sheet-enter-from .preview-container,
.sheet-leave-to .preview-container {
  transform: translateY(100%);
}
</style>
