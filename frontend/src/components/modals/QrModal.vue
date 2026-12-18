<script setup lang="ts">
import { ref, watch } from 'vue';
import AppModal from '../common/AppModal.vue';
import Icon from '../common/Icon.vue';
import { shareApi } from '../../utils/api';
import { useToast } from '../../composables/useToast';
import { useModal } from '../../composables/useModal';
import type { ShareCreateResult } from '../../types/api';

const props = defineProps<{
  shareId: string | null;
}>();

const { showToast } = useToast();
const { isOpen } = useModal();

const loading = ref(false);
const result = ref<ShareCreateResult | null>(null);

async function fetchQr() {
  if (!props.shareId) return;
  loading.value = true;
  result.value = null;
  try {
    result.value = await shareApi.getQr(props.shareId);
  } catch {
    showToast('获取二维码失败', 'error');
  } finally {
    loading.value = false;
  }
}

watch(
  () => isOpen('qr'),
  (open) => {
    if (open) fetchQr();
  },
);

async function copyUrl() {
  if (!result.value) return;
  try {
    await navigator.clipboard.writeText(result.value.downloadUrl);
    showToast('链接已复制', 'success');
  } catch {
    showToast('复制失败', 'error');
  }
}
</script>

<template>
  <AppModal id="qr" title="分享二维码" icon="qr" :max-width="400">
    <div v-if="loading" class="qr-loading">
      <span class="spinner" />
      <p>正在获取二维码...</p>
    </div>
    <div v-else-if="result" class="qr-content">
      <div class="qr-img-wrap">
        <img :src="result.qrCodeUrl" alt="QR Code" class="qr-img" />
      </div>
      <div class="qr-file-name" :title="result.fileName">{{ result.fileName }}</div>
      <div class="qr-expires">过期时间: {{ new Date(result.expiresAt).toLocaleString('zh-CN') }}</div>
      <div class="qr-actions">
        <button class="btn btn-sm btn-primary" @click="copyUrl">
          <Icon name="link" :size="12" />
          复制链接
        </button>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.qr-loading {
  padding: 40px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.spinner {
  width: 24px;
  height: 24px;
  border: 3px solid var(--border);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.qr-content {
  text-align: center;
}

.qr-img-wrap {
  margin-bottom: 16px;
}

.qr-img {
  width: 220px;
  height: 220px;
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
}

.qr-file-name {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 4px;
  word-break: break-all;
}

.qr-expires {
  font-size: 0.75rem;
  color: var(--text-muted);
  margin-bottom: 16px;
}

.qr-actions {
  display: flex;
  justify-content: center;
  gap: 8px;
}

.qr-actions .btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
</style>