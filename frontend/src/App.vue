<script setup lang="ts">
/**
 * App 根组件
 *
 * 通过 useViewport 自动在桌面/移动端视图之间切换
 * - 桌面端：DesktopView (Header + Sidebar + Chat + RightPanel + BottomBar)
 * - 移动端：MobileView (Header + Chat + SessionDrawer)
 */

import { ref, onMounted, onUnmounted } from 'vue';
import DesktopView from '@/views/DesktopView.vue';
import MobileView from '@/views/MobileView.vue';
import ToastContainer from '@/components/common/ToastContainer.vue';
import { useViewport } from '@/composables/useViewport';
import { api } from '@/utils/api';

const { isMobile } = useViewport();

const diagStatus = ref<{ ok: boolean; msg: string } | null>(null);

function setAppHeight() {
  const h = window.innerHeight;
  document.documentElement.style.setProperty('--app-height', `${h}px`);
}

onMounted(async () => {
  setAppHeight();
  window.addEventListener('resize', setAppHeight);
  window.addEventListener('orientationchange', setAppHeight);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('scroll', setAppHeight);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${api.base}/health`, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (res.ok) {
      diagStatus.value = { ok: true, msg: `后端连接正常 (${api.base})` };
      setTimeout(() => { diagStatus.value = null; }, 3000);
    } else {
      diagStatus.value = { ok: false, msg: `后端响应异常: HTTP ${res.status}` };
    }
  } catch (e) {
    diagStatus.value = { ok: false, msg: `后端连接失败: ${(e as Error).message} | BASE=${api.base}` };
  }
});

onUnmounted(() => {
  window.removeEventListener('resize', setAppHeight);
  window.removeEventListener('orientationchange', setAppHeight);
  if (window.visualViewport) {

    window.visualViewport.removeEventListener('scroll', setAppHeight);
  }
});
</script>

<template>
  <div class="app-shell">

    <div v-if="diagStatus && !diagStatus.ok" class="diag-banner">
      [!] {{ diagStatus.msg }}
    </div>
    <div v-if="diagStatus?.ok" class="diag-banner diag-ok">
      [ok] {{ diagStatus.msg }}
    </div>
    <main class="app-main">
      <MobileView v-if="isMobile" />
      <DesktopView v-else />
    </main>
    <ToastContainer />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: var(--app-height, 100vh);
  height: 100dvh;
  width: 100vw;
  background: var(--bg);
  overflow: hidden;
}

.app-main {
  flex: 1;
  display: flex;
  overflow: hidden;
  min-height: 0;
}

.diag-banner {
  padding: 8px 16px;
  background: #fef2f2;
  color: #dc2626;
  font-size: 13px;
  text-align: center;
  border-bottom: 1px solid #fecaca;
}

.diag-ok {
  background: #f0fdf4;
  color: #16a34a;
  border-bottom-color: #bbf7d0;
}
</style>
