/**
 * 模态框管理 - 集中式状态
 */
import { ref, readonly } from 'vue';

export type ModalId =
  | 'config'
  | 'monitor'
  | 'about'
  | 'share'
  | 'qr'
  | 'preview';

const openId = ref<ModalId | null>(null);

export function useModal() {
  function open(id: ModalId) {
    openId.value = id;
  }
  function close() {
    openId.value = null;
  }
  function isOpen(id: ModalId) {
    return openId.value === id;
  }
  return {
    openId: readonly(openId),
    open,
    close,
    isOpen,
  };
}
