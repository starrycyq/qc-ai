<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useChat } from '../../composables/useChat';
import { useSessions } from '../../composables/useSessions';
import ChatMessage from './ChatMessage.vue';
import ChatInput from './ChatInput.vue';
import EmptyState from '../common/EmptyState.vue';

const props = defineProps<{
  placeholder?: string;
}>();


const { messages, sending, sendMessage, clearMessages, setMessages } = useChat();
const { currentSessionId, createSession } = useSessions();
const scrollEl = ref<HTMLDivElement | null>(null);
const inputRef = ref<InstanceType<typeof ChatInput> | null>(null);



async function onSubmit(text: string) {
  console.log('[onSubmit] start', { text, sessionId: currentSessionId.value, sending: sending.value });
  if (!currentSessionId.value) {
    console.log('[onSubmit] creating session...');
    const sess = await createSession();
    console.log('[onSubmit] createSession returned', sess);
  }
  console.log('[onSubmit] calling sendMessage', { sessionId: currentSessionId.value, sending: sending.value });
  await sendMessage(text, currentSessionId.value, (id) => {
    if (!currentSessionId.value) currentSessionId.value = id;
  });
  console.log('[onSubmit] done');
}

function scrollToBottom() {
  if (scrollEl.value) {
    scrollEl.value.scrollTop = scrollEl.value.scrollHeight;
  }
}

watch(
  () => messages.value.length,
  () => nextTick(scrollToBottom),
);

watch(
  () => messages.value.map((m) => m.content).join(''),
  () => nextTick(scrollToBottom),
);


function applyPrompt(prompt: string) {
  inputRef.value?.setText(prompt);
  inputRef.value?.focus();
}

async function sendDirect(prompt: string) {
  if (!currentSessionId.value) {
    await createSession();
  }
  await sendMessage(prompt, currentSessionId.value, (id) => {
    if (!currentSessionId.value) currentSessionId.value = id;
  });
}

defineExpose({
  applyPrompt,
  sendDirect,
  clear: clearMessages,
  loadHistory: setMessages,
});
</script>

<template>
  <div class="chat-col">
    <div ref="scrollEl" class="chat-msgs">
      <EmptyState
        v-if="messages.length === 0"
        icon="chat"
        :icon-size="40"
        desc="开始新对话，输入你的需求"
      />
      <ChatMessage
        v-for="(m, idx) in messages"
        :key="idx"
        :message="m"
      />
    </div>
    <ChatInput
      ref="inputRef"
      :disabled="sending"
      :placeholder="placeholder"
      multiline
      @submit="onSubmit"
    />
  </div>
</template>

<style scoped>
.chat-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--bg);
  overflow: hidden;
}

.chat-msgs {
  flex: 1;
  overflow-y: auto;
  padding: 28px 32px;
  scroll-behavior: smooth;
}

.chat-msgs :deep(.empty-state) {
  padding: 56px 16px;
}
</style>
