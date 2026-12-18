<script setup lang="ts">
import { computed, type Component } from 'vue';
import {
  FileSpreadsheet,
  FileText,
  FileImage,
  FileArchive,
  File as FileGeneric,
  Presentation,
} from 'lucide-vue-next';
import { getExt } from '../../utils/format';

const props = defineProps<{ name: string; size?: number }>();

interface IconInfo {
  comp: Component;
  color: string;
  bg: string;
}

const MAP: Record<string, IconInfo> = {
  spreadsheet: { comp: FileSpreadsheet, color: '#065f46', bg: '#d1fae5' },
  presentation: { comp: Presentation, color: '#991b1b', bg: '#fee2e2' },
  pdf: { comp: FileText, color: '#92400e', bg: '#fef3c7' },
  image: { comp: FileImage, color: '#1e40af', bg: '#dbeafe' },
  archive: { comp: FileArchive, color: '#9f1239', bg: '#ffe4e6' },
  default: { comp: FileGeneric, color: '#4b5563', bg: 'var(--bg-input)' },
};

const info = computed<IconInfo>(() => {
  const ext = getExt(props.name);
  if (['xlsx', 'xls', 'csv'].includes(ext)) return MAP.spreadsheet;
  if (['pptx', 'ppt'].includes(ext)) return MAP.presentation;
  if (ext === 'pdf') return MAP.pdf;
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return MAP.image;
  if (ext === 'zip') return MAP.archive;
  return MAP.default;
});
</script>

<template>
  <div class="file-icon-box" :style="{ background: info.bg, color: info.color }">
    <component :is="info.comp" :size="size ?? 16" :stroke-width="1.8" />
  </div>
</template>

<style scoped>
.file-icon-box {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
</style>
