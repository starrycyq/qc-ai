<script setup lang="ts">
import { api } from '../../utils/api';

defineProps<{
  imageUrl: string;
  alt?: string;
  size?: number;
}>();

function downloadUrl() {
  return `${api.base}/api/network/qr`;
}
</script>

<template>
  <div class="qr-box" :style="{ width: (size ?? 110) + 'px' }">
    <img :src="imageUrl" :alt="alt || 'QR'" :style="{ width: (size ?? 110) + 'px', height: (size ?? 110) + 'px' }" />
  </div>
</template>

<style scoped>
.qr-box {
  display: flex;
  align-items: center;
  justify-content: center;
}

img {
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  object-fit: contain;
}
</style>
