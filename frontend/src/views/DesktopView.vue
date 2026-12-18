<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue';

import DesktopHeader from '../components/desktop/DesktopHeader.vue';
import DesktopSidebar from '../components/desktop/DesktopSidebar.vue';
import DesktopRightPanel from '../components/desktop/DesktopRightPanel.vue';
import DesktopBottomBar from '../components/desktop/DesktopBottomBar.vue';
import ChatContainer from '../components/chat/ChatContainer.vue';
import MobilePreviewModal from '../components/mobile/MobilePreviewModal.vue';

// Modals
import ConfigModal from '../components/modals/ConfigModal.vue';
import MonitorModal from '../components/modals/MonitorModal.vue';
import AboutModal from '../components/modals/AboutModal.vue';
import ShareModal from '../components/modals/ShareModal.vue';
import QrModal from '../components/modals/QrModal.vue';

// Composables
import { useFiles } from '../composables/useFiles';
import { useTasks } from '../composables/useTasks';
import { useShares } from '../composables/useShares';
import { useMonitoring } from '../composables/useMonitoring';
import { useConfig } from '../composables/useConfig';
import { useNetwork } from '../composables/useNetwork';
import { useModal } from '../composables/useModal';
import { useSessions } from '../composables/useSessions';

const { files, loadFiles } = useFiles();
const { tasks, loadTasks } = useTasks();
const { shares, loadShares, deleteShare } = useShares();
const { stats, health, refreshLight } = useMonitoring();
const { config, loadConfig, providerName } = useConfig();
const { network, loadNetwork } = useNetwork();
const { open } = useModal();
const { sessions, currentSessionId, loadSessions, selectSession, createSession, deleteSession, renameSession } = useSessions();

const chatRef = ref<InstanceType<typeof ChatContainer> | null>(null);
const previewFile = ref<string | null>(null);
const rightPanelExpanded = ref(false);
const qrShareId = ref<string | null>(null);

let refreshTimer: ReturnType<typeof setInterval> | null = null;

const providerLabel = computed(() => providerName(config.value?.provider));
const currentSessionTitle = computed(() => {
  const s = sessions.value.find((s: { id: string; title?: string }) => s.id === currentSessionId.value);
  return s?.title || '';
});

onMounted(() => {
  loadFiles();
  loadTasks();
  loadShares();
  loadConfig();
  loadNetwork();
  loadSessions();
  refreshLight();
  refreshTimer = setInterval(() => {
    refreshLight();
    loadFiles();
  }, 10000);

  // Electron 窗口最大化时展开右面板
  if (window.qc) {
    const unlistenMaximize = window.qc.onMaximizeChange((maximized) => {
      rightPanelExpanded.value = maximized;
    });
    onUnmounted(() => unlistenMaximize?.());
  }
});

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer);
});

function onPreview(name: string) {
  previewFile.value = name;
}

function closePreview() {
  previewFile.value = null;
}

function onApplyPrompt(prompt: string) {
  chatRef.value?.sendDirect(prompt);
}

function onReuse(description: string) {
  chatRef.value?.applyPrompt(description);
}

function onDeleteShare(id: string) {
  deleteShare(id);
}

function onShowShareQr(id: string) {
  qrShareId.value = id;
  open('qr');
}

async function onSelectSession(id: string) {
  const messages = await selectSession(id);
  chatRef.value?.loadHistory(messages);
}

async function onCreateSession() {
  await createSession();
  chatRef.value?.clear();
}

async function onDeleteSession(id: string) {
  await deleteSession(id);
  if (currentSessionId.value === null) {
    chatRef.value?.clear();
  }
}

async function onRenameSession(id: string, title: string) {
  await renameSession(id, title);
}
</script>

<template>
  <div class="desktop-view">
    <DesktopHeader
      :provider-name="providerLabel"
      :expanded="rightPanelExpanded"
      :sessions="sessions"
      :current-session-id="currentSessionId"
      :current-session-title="currentSessionTitle"
      @select-session="onSelectSession"
      @create-session="onCreateSession"
      @delete-session="onDeleteSession"
      @rename-session="onRenameSession"
    />

    <div class="body-layout">
      <DesktopSidebar
        :files="files"
        :shares="shares"
        :tasks="tasks"
        @preview="onPreview"
        @reuse="onReuse"
        @apply-prompt="onApplyPrompt"
        @delete-share="onDeleteShare"
        @show-share-qr="onShowShareQr"
      />

      <ChatContainer ref="chatRef" />

      <DesktopRightPanel
        v-model="rightPanelExpanded"
        :stats="stats"
        :health="health"
        :network="network"
        :provider-name="providerLabel"
      />
    </div>

    <DesktopBottomBar :health="health" :ipv6="network?.ipv6" />

    <!-- 全部模态框 -->
    <ConfigModal />
    <MonitorModal />
    <AboutModal />
    <ShareModal />
    <QrModal :share-id="qrShareId" />

    <!-- 文件预览（移动端样式，桌面端也可用） -->
    <MobilePreviewModal :file-name="previewFile" @close="closePreview" />
  </div>
</template>

<style scoped>
.desktop-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: var(--bg);
  overflow: hidden;
}

.body-layout {
  flex: 1;
  display: flex;
  min-height: 0;
  overflow: hidden;
}

@media (max-width: 800px) {
  .body-layout {
    flex-direction: column;
  }
}
</style>
