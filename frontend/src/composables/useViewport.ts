/**
 * 视口检测 - 用于桌面/移动端切换
 */
import { ref, onMounted, onUnmounted } from 'vue';

const MOBILE_BREAKPOINT = 800;

const isMobile = ref(false);

function update() {
  if (typeof window === 'undefined') return;
  isMobile.value = window.innerWidth < MOBILE_BREAKPOINT;
}

let initialized = false;

function setupListener() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  update();
  window.addEventListener('resize', update);
}

export function useViewport() {
  onMounted(() => {
    setupListener();
    update();
  });

  onUnmounted(() => {
    /* 全局监听器在 app 生命周期内保持 */
  });

  return { isMobile };
}
