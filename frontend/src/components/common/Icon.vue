<script setup lang="ts">
import { computed, type Component } from 'vue';
import * as Lucide from 'lucide-vue-next';
import type { IconName } from '../../utils/icons';

const props = defineProps<{
  name: IconName;
  size?: number;
}>();

const NAME_MAP: Record<IconName, string> = {
  robot: 'Bot',
  settings: 'Settings',
  chart: 'BarChart3',
  list: 'List',
  plus: 'Plus',
  x: 'X',
  moon: 'Moon',
  sun: 'Sun',
  send: 'SendHorizontal',
  check: 'Check',
  refresh: 'RefreshCw',
  trash: 'Trash2',
  globe: 'Globe',
  link: 'Link2',
  alert: 'TriangleAlert',
  mic: 'Mic',
  key: 'KeyRound',
  chat: 'MessageSquare',
  download: 'Download',
  upload: 'Upload',
  qr: 'QrCode',
  info: 'Info',
  search: 'Search',
  edit: 'SquarePen',
  file: 'File',
  grid: 'LayoutGrid',
  image: 'Image',
  presentation: 'MonitorPlay',
  doc: 'FileText',
  'chevron-left': 'ChevronLeft',
  'chevron-right': 'ChevronRight',
  'chevron-down': 'ChevronDown',
};

const comp = computed<Component>(() => {
  const lucideName = NAME_MAP[props.name];
  return (Lucide as unknown as Record<string, Component>)[lucideName] ?? Lucide.Circle;
});
</script>

<template>
  <component :is="comp" :size="size ?? 18" :stroke-width="1.8" />
</template>
