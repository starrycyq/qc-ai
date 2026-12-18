<script setup lang="ts">
import { useQuickTemplate, QUICK_TEMPLATES } from '../../composables/useQuickTemplate';
import Icon from '../common/Icon.vue';
import type { IconName } from '../../utils/icons';

const { visible, currentTemplate, fileName, description, requirements, show, hide, buildPrompt } =
  useQuickTemplate();

const emit = defineEmits<{ (e: 'apply', prompt: string, agent?: string): void }>();

function submit() {
  const result = buildPrompt();
  if (!result) return;
  hide();
  emit('apply', result.prompt, result.agent);
}
</script>

<template>
  <div class="sidebar-section">
    <div class="sidebar-section-hd">
      <h3>

        <span class="sec-title">快捷指令</span>
        <span class="sec-sub">TOOLS</span>
      </h3>
    </div>
    <div class="quick-actions">
      <button
        v-for="t in QUICK_TEMPLATES"
        :key="t.type"
        class="quick-btn"
        @click="show(t.type)"
      >
        <span class="icon">
          <Icon :name="t.icon" :size="20" />
        </span>
        <span>{{ t.title.replace(/报表|演示|文档|分析|文件/, '') }}</span>
      </button>
    </div>

    <transition name="template">
      <div v-if="visible && currentTemplate" class="quick-template">
        <div class="quick-template-header">
          <span>{{ currentTemplate.title }}</span>
          <button class="close-btn" @click="hide">
            <Icon name="x" :size="16" />
          </button>
        </div>
        <div class="quick-template-body">
          <div v-if="!currentTemplate.isContent && !currentTemplate.isImage" class="fg">
            <label>文件名</label>
            <input
              v-model="fileName"
              type="text"
              class="input"
              placeholder="report.xlsx"
            />
          </div>
          <div class="fg">
            <label>{{ currentTemplate.isImage ? '图片描述' : currentTemplate.isContent ? '主题/产品' : '内容描述' }}</label>
            <textarea
              v-model="description"
              class="input"
              :placeholder="currentTemplate.placeholder"
              rows="3"
            />
          </div>
          <div v-if="!currentTemplate.isImage" class="fg">
            <label>{{ currentTemplate.isContent ? '风格（可选）' : '特殊要求（可选）' }}</label>
            <input
              v-model="requirements"
              type="text"
              class="input"
              :placeholder="currentTemplate.isContent ? '如：真实分享、闺蜜风格' : '如：绿色表头、按月份汇总'"
            />
          </div>
          <button class="btn btn-primary btn-sm" style="width: 100%" @click="submit">生成</button>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.sidebar-section {
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.sidebar-section-hd {
  padding: 14px 16px 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid var(--border-light);
}

.sidebar-section-hd h3 {
  display: flex;
  align-items: baseline;
  gap: 6px;
}


.sec-title {
  font-family: var(--font-serif);
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.sec-sub {
  font-family: var(--font-sans);
  font-size: 0.6rem;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 1.2px;
}

.quick-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 0 8px 12px;
}

.quick-btn {
  padding: 10px 8px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--bg-card);
  cursor: pointer;
  text-align: center;
  font-size: 0.75rem;
  color: var(--text-secondary);
  transition: all 150ms;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.quick-btn:hover {
  border-color: var(--primary);
  color: var(--primary);
  background: var(--primary-light);
}

.quick-btn .icon {
  font-size: 1.125rem;
}

.quick-template {
  padding: 8px;
  border-top: 1px solid var(--border);
}

.quick-template-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 0;
  font-size: 0.8125rem;
  font-weight: 500;
}

.close-btn {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-muted);
  padding: 2px;
  display: flex;
  align-items: center;
}

.close-btn:hover {
  color: var(--text-primary);
}

.quick-template-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fg {
  margin-bottom: 8px;
}

.fg label {
  display: block;
  font-size: 0.75rem;
  margin-bottom: 4px;
  color: var(--text-secondary);
}

.quick-template-body .input {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 0.8125rem;
  background: var(--bg-card);
  color: var(--text-primary);
  resize: vertical;
}

.quick-template-body .input:focus {
  border-color: var(--primary);
  outline: none;
}

.template-enter-active,
.template-leave-active {
  transition: all var(--transition-fast);
}

.template-enter-from,
.template-leave-to {
  opacity: 0;
  max-height: 0;
}
</style>
