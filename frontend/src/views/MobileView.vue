<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import MobileHeader from '../components/mobile/MobileHeader.vue';
import MobileSessionDrawer from '../components/mobile/MobileSessionDrawer.vue';
import MobilePreviewModal from '../components/mobile/MobilePreviewModal.vue';
import ChatContainer from '../components/chat/ChatContainer.vue';
import Icon from '../components/common/Icon.vue';
import type { IconName } from '../utils/icons';
import { useSessions } from '../composables/useSessions';
import { useChat } from '../composables/useChat';
import { filesApi } from '../utils/api';
import { api } from '../utils/api';

const drawerOpen = ref(false);
const previewFile = ref<string | null>(null);
const chatRef = ref<InstanceType<typeof ChatContainer> | null>(null);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const docsOpen = ref(false);
const docs = ref<Array<{ doc_id: string; name: string; current_version: number; versions: Array<{ version: number; note: string; time: string }> }>>([]);

const { loadSessions, currentSessionId, createSession } = useSessions();
const { sending } = useChat();

const statusText = ref('就绪');

const quickCommands: { icon: IconName; label: string; prompt: string }[] = [
  { icon: 'presentation', label: 'PPT', prompt: '我想制作一个 PPT，请问我需要描述哪些信息？' },
  { icon: 'doc', label: 'Word', prompt: '我想制作一个 Word 文档，请问我需要描述哪些信息？' },
  { icon: 'grid', label: 'Excel', prompt: '我想制作一个 Excel 表格，请问我需要描述哪些信息？' },
  { icon: 'doc', label: 'PDF', prompt: '我想生成一个 PDF 文档，请问我需要描述哪些信息？' },
];

// 加载留存文档列表
async function loadDocs() {
    try {
        const res = await fetch(api.base + '/api/docs', { headers: { Authorization: `Bearer ${new URLSearchParams(location.search).get('token') || ''}` } });
        const data = await res.json();
        docs.value = data.docs || [];
    } catch (e) {
        console.error('加载文档列表失败:', e);
    }
}

// 回滚文档（发消息触发：LLM 从文档清单匹配名字 → doc_rollback）
function rollbackDoc(name: string, version: number) {
    loadDocs();
    if (!currentSessionId.value) createSession();
    chatRef.value?.sendDirect(`把「${name}」回滚到第${version}版`);
    docsOpen.value = false;
}

onMounted(() => {
  loadSessions();
  loadDocs();
});

watch(
  sending,
  (s) => {
    statusText.value = s ? '思考中...' : '就绪';
  },
);

function closePreview() {
  previewFile.value = null;
}

async function onQuickCommand(prompt: string) {
  if (!currentSessionId.value) {
    await createSession();
  }
  chatRef.value?.sendDirect(prompt);
}

// 上传文档：选文件 → 上传到服务端 → 发消息触发留存
async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  uploading.value = true;
  try {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(filesApi.uploadUrl(), { method: 'POST', body: fd });
    const data = await res.json() as { success: boolean; fileName: string; error?: string };
    if (!data.success) throw new Error(data.error || '上传失败');
    if (!currentSessionId.value) await createSession();
    chatRef.value?.sendDirect(`上传这份文档：${data.fileName}`);
  } catch (err) {
    console.error('上传失败:', err);
  } finally {
    uploading.value = false;
    input.value = '';
  }
}
</script>

<template>
  <div class="mobile-view">
    <MobileHeader :status="statusText" @toggle-sessions="drawerOpen = !drawerOpen" />

    <!-- 工具栏：上传 + 四格式快捷 + 文档入口（一行，视觉降噪） -->
    <div class="tool-bar">
      <button class="tool-btn upload" :disabled="uploading || sending" @click="fileInput?.click()">
        <Icon name="upload" :size="16" />
        <span>{{ uploading ? '...' : '上传' }}</span>
      </button>
      <button
        v-for="cmd in quickCommands"
        :key="cmd.label"
        class="tool-btn"
        :disabled="sending"
        @click="onQuickCommand(cmd.prompt)"
      >
        <Icon :name="cmd.icon" :size="16" />
        <span>{{ cmd.label }}</span>
      </button>
      <button class="tool-btn docs" :disabled="sending" @click="docsOpen = true">
        <Icon name="grid" :size="16" />
        <span>{{ docs.length || '文档' }}</span>
      </button>
      <input
        ref="fileInput"
        type="file"
        accept=".pptx,.docx,.xlsx,.pdf"
        style="display:none"
        @change="onFileChange"
      />
    </div>

    <main class="mobile-main">
      <ChatContainer ref="chatRef" />
    </main>

    <MobileSessionDrawer
      :open="drawerOpen"
      @close="drawerOpen = false"
      @select="(msgs) => chatRef?.loadHistory(msgs)"
      @create="() => chatRef?.clear()"
    />
    <MobilePreviewModal :file-name="previewFile" @close="closePreview" />

    <!-- 文档列表面板 -->
    <div v-if="docsOpen" class="docs-overlay" @click="docsOpen = false">
      <div class="docs-panel" @click.stop>
        <div class="docs-header">
          <span>我的文档</span>
          <button class="docs-close" @click="docsOpen = false">×</button>
        </div>
        <div v-if="docs.length === 0" class="docs-empty">还没有留存文档，上传一份吧</div>
        <div v-else class="docs-list">
          <div v-for="d in docs" :key="d.doc_id" class="doc-item">
            <div class="doc-name">{{ d.name }}</div>
            <div class="doc-versions">
              <span class="doc-current">v{{ d.current_version }}</span>
              <button
                v-for="v in d.versions.slice(0, 6)"
                :key="v.version"
                class="doc-vbtn"
                :class="{ 'doc-vbtn--current': v.version === d.current_version }"
                @click="rollbackDoc(d.name, v.version)"
              >
                v{{ v.version }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mobile-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: var(--bg);
  overflow: hidden;
}

/* 工具栏：上传 + 四格式 + 文档（一行，视觉降噪） */
.tool-bar {
  display: flex;
  gap: 6px;
  padding: 8px 12px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.tool-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 7px 12px;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--text-secondary);
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s;
}

.tool-btn:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}

.tool-btn:active:not(:disabled) {
  transform: scale(0.95);
}

.tool-btn.upload {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}

.tool-btn.upload:hover:not(:disabled) {
  opacity: 0.9;
  color: #fff;
}

.tool-btn.docs {
  margin-left: auto;
  background: transparent;
  border-style: dashed;
}

/* 文档列表面板 */
.docs-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: 50;
  display: flex;
  align-items: flex-end;
}

.docs-panel {
  width: 100%;
  max-height: 60vh;
  background: var(--bg-card);
  border-radius: 16px 16px 0 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.docs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  font-weight: 600;
}

.docs-close {
  font-size: 1.2rem;
  color: var(--text-muted);
  background: none;
  border: none;
  cursor: pointer;
}

.docs-empty {
  padding: 32px 16px;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.8125rem;
}

.docs-list {
  overflow-y: auto;
  padding: 8px 16px 16px;
}

.doc-item {
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}

.doc-name {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 6px;
}

.doc-versions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.doc-current {
  font-size: 0.6875rem;
  color: var(--primary);
  font-weight: 600;
}

.doc-vbtn {
  padding: 3px 8px;
  font-size: 0.625rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  color: var(--text-secondary);
  cursor: pointer;
}

.doc-vbtn--current {
  border-color: var(--primary);
  color: var(--primary);
  font-weight: 600;
}

.mobile-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
</style>
