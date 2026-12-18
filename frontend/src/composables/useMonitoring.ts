/**
 * 系统监控
 */
import { ref } from 'vue';
import { monitoringApi } from '../utils/api';
import type { MonitoringStats, HealthInfo, ErrorLog } from '../types/api';
import { useToast } from './useToast';

const stats = ref<MonitoringStats | null>(null);
const health = ref<HealthInfo | null>(null);
const errors = ref<ErrorLog[]>([]);
const loading = ref(false);

async function loadMonitoring() {
  loading.value = true;
  try {
    const [s, h, e] = await Promise.all([
      monitoringApi.stats(),
      monitoringApi.health(),
      monitoringApi.errors(20),
    ]);
    stats.value = s;
    health.value = h;
    errors.value = e || [];
  } catch {
    const { showToast } = useToast();
    showToast('加载监控数据失败', 'error');
  } finally {
    loading.value = false;
  }
}

async function refreshLight() {
  try {
    const [s, h] = await Promise.all([monitoringApi.stats(), monitoringApi.health()]);
    stats.value = s;
    health.value = h;
  } catch {
    /* 静默失败 */
  }
}

async function clearMonitoring() {
  const { success, error } = useToast();
  if (!confirm('确定清除所有监控数据？')) return;
  try {
    await monitoringApi.clear();
    success('已清除');
    await loadMonitoring();
  } catch (e) {
    error((e as Error).message);
  }
}

export function useMonitoring() {
  return { stats, health, errors, loading, loadMonitoring, refreshLight, clearMonitoring };
}
