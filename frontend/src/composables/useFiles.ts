/**
 * 文件列表
 */
import { ref } from 'vue';
import { filesApi } from '../utils/api';
import type { FileInfo } from '../types/api';

const files = ref<FileInfo[]>([]);
const loading = ref(false);

async function loadFiles() {
  loading.value = true;
  try {
    files.value = await filesApi.list();
  } catch {
    files.value = [];
  } finally {
    loading.value = false;
  }
}

async function cleanOutput() {
  await filesApi.clean();
  await loadFiles();
}

export function useFiles() {
  return { files, loading, loadFiles, cleanOutput };
}
