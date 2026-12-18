<script setup lang="ts">
import { ref } from 'vue';
import AppModal from '../common/AppModal.vue';
import { useShares } from '../../composables/useShares';
import { useToast } from '../../composables/useToast';
import Icon from '../common/Icon.vue';
import { formatFileSize, getFileIconText, getFileIconClass } from '../../utils/format';
import type { ShareCreateResult } from '../../types/api';

const { createShare } = useShares();
const { showToast } = useToast();

const selectedFile = ref<File | null>(null);
const expiresIn = ref(3600);
const maxDownloads = ref<number | null>(null);
const creating = ref(false);
const result = ref<ShareCreateResult | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);

function pickFile() {
  fileInput.value?.click();
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 100 * 1024 * 1024) {
    showToast('文件超过 100MB 限制', 'error');
    input.value = '';
    return;
  }
  selectedFile.value = file;
}

function resetForm() {
  selectedFile.value = null;
  result.value = null;
  expiresIn.value = 3600;
  maxDownloads.value = null;
  if (fileInput.value) fileInput.value.value = '';
}

async function onCreate() {
  if (!selectedFile.value) return;
  creating.value = true;
  try {
    result.value = await createShare(
      selectedFile.value,
      expiresIn.value,
      maxDownloads.value ?? undefined,
    );
  } catch {
    /* 错误已由 composable 处理 */
  } finally {
    creating.value = false;
  }
}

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
  <AppModal id="share" title="分享文件" icon="upload" :max-width="500" @open="resetForm">
    <div class="config-card">
      <h3>选择文件</h3>
      <div class="fg">
        <label>文件选择</label>
        <div class="file-picker">
          <input
            class="input"
            :value="selectedFile?.name || ''"
            placeholder="点击选择文件..."
            readonly
            @click="pickFile"
          />
          <input
            ref="fileInput"
            type="file"
            style="display: none"
            @change="onFileChange"
          />
          <button class="btn btn-sm btn-primary" @click="pickFile">选择文件</button>
        </div>
        <p class="hint">支持常见文件格式，最大 100MB</p>
      </div>

      <div v-if="selectedFile" class="file-info-box">
        <div class="file-info-row">
          <div class="file-icon" :class="getFileIconClass(selectedFile.name)">
            {{ getFileIconText(selectedFile.name) }}
          </div>
          <div class="file-info-text">
            <div class="file-name">{{ selectedFile.name }}</div>
            <div class="file-size">{{ formatFileSize(selectedFile.size) }}</div>
          </div>
        </div>
      </div>

      <div class="fg-row">
        <div class="fg">
          <label>过期时间(秒)</label>
          <input v-model.number="expiresIn" type="number" class="input" min="60" max="86400" />
        </div>
        <div class="fg">
          <label>最大下载次数</label>
          <input v-model.number="maxDownloads" type="number" class="input" placeholder="不限制" min="1" />
        </div>
      </div>

      <div class="fg-actions">
        <button
          class="btn btn-primary btn-sm"
          :disabled="!selectedFile || creating"
          @click="onCreate"
        >
          <span v-if="creating" class="spinner" style="width: 12px; height: 12px; border-width: 2px" />
          创建分享
        </button>
      </div>
    </div>

    <div v-if="result" class="config-card success-box">
      <h3>分享成功</h3>
      <div class="qr-wrap">
        <img :src="result.qrCodeUrl" alt="QR Code" class="qr-img" />
      </div>
      <div class="share-info">
        <div>文件: <strong>{{ result.fileName }}</strong></div>
        <div>过期时间: {{ new Date(result.expiresAt).toLocaleString('zh-CN') }}</div>
        <code class="share-url">{{ result.downloadUrl }}</code>
      </div>
      <button class="btn btn-sm btn-secondary" @click="copyUrl">
        <Icon name="link" :size="12" />
        复制链接
      </button>
    </div>
  </AppModal>
</template>

<style scoped>
.config-card {
  margin-bottom: 16px;
  padding: 16px;
  background: var(--bg-input);
  border-radius: var(--radius-md);
}

.config-card:last-child {
  margin-bottom: 0;
}

.config-card h3 {
  font-size: 0.875rem;
  font-weight: 600;
  margin-bottom: 12px;
}

.fg {
  margin-bottom: 12px;
}

.fg label {
  display: block;
  font-size: 0.75rem;
  color: var(--text-secondary);
  margin-bottom: 4px;
}

.file-picker {
  display: flex;
  gap: 8px;
  align-items: center;
}

.file-picker .input {
  flex: 1;
  background: var(--bg-card);
  cursor: pointer;
}

.hint {
  font-size: 0.75rem;
  color: var(--text-muted);
  margin-top: 4px;
}

.file-info-box {
  margin-top: 12px;
  padding: 12px;
  background: var(--bg-card);
  border-radius: var(--radius-sm);
}

.file-info-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.file-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 0.75rem;
  background: var(--primary-light);
  color: var(--primary-text);
}

.file-name {
  font-size: 0.875rem;
  font-weight: 500;
}

.file-size {
  font-size: 0.75rem;
  color: var(--text-muted);
}

.fg-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.fg-actions {
  display: flex;
  gap: 8px;
}

.success-box {
  text-align: center;
}

.qr-wrap {
  margin: 16px 0;
}

.qr-img {
  width: 200px;
  height: 200px;
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
}

.share-info {
  font-size: 0.875rem;
  color: var(--text-secondary);
  line-height: 2;
  margin-bottom: 12px;
}

.share-url {
  display: block;
  word-break: break-all;
  font-size: 0.75rem;
  margin-top: 8px;
  font-family: var(--font-mono);
  background: var(--bg-card);
  padding: 8px;
  border-radius: var(--radius-sm);
}

.spinner {
  display: inline-block;
  border: 2px solid var(--border);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  vertical-align: middle;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
