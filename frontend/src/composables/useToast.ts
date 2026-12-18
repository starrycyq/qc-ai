/**
 * Toast 通知 - 全局响应式
 */
import { ref, readonly } from 'vue';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

const toasts = ref<ToastItem[]>([]);
let nextId = 1;

function showToast(message: string, type: ToastType = 'info', duration = 3000) {
  const id = nextId++;
  const cleanMsg = message.replace(/[✅❌⚠️ℹ️💡🎉🔴🟢🔵🟡⭐✨]/g, '').trim();
  toasts.value.push({ id, message: cleanMsg, type });
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }, duration);
}

export function useToast() {
  return {
    toasts: readonly(toasts),
    showToast,
    success: (msg: string) => showToast(msg, 'success'),
    error: (msg: string) => showToast(msg, 'error'),
    warning: (msg: string) => showToast(msg, 'warning'),
    info: (msg: string) => showToast(msg, 'info'),
  };
}
