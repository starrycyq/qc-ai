<script setup lang="ts">
import AppModal from '../common/AppModal.vue';
import { useMonitoring } from '../../composables/useMonitoring';
import Icon from '../common/Icon.vue';
import { formatUptime } from '../../utils/format';

const { loadMonitoring, clearMonitoring, stats, health, errors } = useMonitoring();

function onOpen() {
  loadMonitoring();
}

async function onClear() {
  await clearMonitoring();
}
</script>

<template>
  <AppModal id="monitor" title="系统监控" icon="chart" wide @open="onOpen">
    <template #actions>
      <button class="btn btn-sm btn-secondary" @click="loadMonitoring()">
        <Icon name="refresh" :size="12" />
        <span>刷新</span>
      </button>
      <button class="btn btn-sm btn-danger" @click="onClear">
        <Icon name="trash" :size="12" />
        <span>清除</span>
      </button>
    </template>

    <div class="mon-grid">
      <div class="mcard">
        <div class="ml">总执行</div>
        <div class="mv">{{ stats?.totalExecutions ?? 0 }}</div>
      </div>
      <div class="mcard">
        <div class="ml">成功</div>
        <div class="mv ok">{{ stats?.successfulExecutions ?? 0 }}</div>
      </div>
      <div class="mcard">
        <div class="ml">失败</div>
        <div class="mv fail">{{ stats?.failedExecutions ?? 0 }}</div>
      </div>
      <div class="mcard">
        <div class="ml">平均耗时</div>
        <div class="mv small">{{ (stats?.averageExecutionTime ?? 0).toFixed(2) }}ms</div>
      </div>
      <div class="mcard">
        <div class="ml">超时</div>
        <div class="mv warn">{{ stats?.timeoutCount ?? 0 }}</div>
      </div>
      <div class="mcard">
        <div class="ml">内存超限</div>
        <div class="mv warn">{{ stats?.memoryLimitCount ?? 0 }}</div>
      </div>
      <div class="mcard">
        <div class="ml">安全违规</div>
        <div class="mv fail">{{ stats?.securityViolationCount ?? 0 }}</div>
      </div>
    </div>

    <div class="health-row">
      <span class="health-tag" :class="health?.status || 'healthy'">
        {{ health?.status === 'healthy' ? '系统健康' : health?.status === 'warning' ? '系统警告' : '系统异常' }}
      </span>
      <div class="health-meta">
        CPU: {{ (health?.cpuUsage ?? 0).toFixed(2) }}% &nbsp; 内存: {{ (health?.memoryUsage ?? 0).toFixed(2) }}%<br />
        运行: {{ formatUptime(health?.uptime ?? 0) }}
      </div>
    </div>

    <div v-if="health?.recommendations?.length" class="recs">
      <div v-for="(r, i) in health.recommendations" :key="i" class="rec">[!] {{ r }}</div>
    </div>

    <div class="flex-between">
      <h3>错误日志</h3>
      <button class="btn btn-sm btn-secondary" @click="loadMonitoring()">刷新</button>
    </div>
    <div class="errors">
      <p v-if="!errors || errors.length === 0" class="no-data">暂无错误日志</p>
      <div v-for="e in errors" :key="e.id" class="err-item" :class="e.severity">
        <div class="err-hd">
          <span class="err-type">{{ e.errorType }}</span>
          <span class="err-time">{{ new Date(e.timestamp).toLocaleString('zh-CN') }}</span>
        </div>
        <div class="err-msg">{{ e.message }}</div>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.mon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.mcard {
  padding: 14px;
  background: var(--bg-input);
  border-radius: var(--radius-md);
  text-align: center;
}

.ml {
  font-size: 0.75rem;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.mv {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--text-primary);
}

.mv.small {
  font-size: 1rem;
}

.mv.ok {
  color: var(--success);
}

.mv.fail {
  color: var(--error);
}

.mv.warn {
  color: var(--warning);
}

.health-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px;
  background: var(--bg-input);
  border-radius: var(--radius-md);
  margin-bottom: 12px;
}

.health-tag {
  padding: 4px 12px;
  border-radius: var(--radius-full);
  font-size: 0.8125rem;
  font-weight: 500;
}

.health-tag.healthy {
  background: var(--success-bg);
  color: #15803d;
}

.health-tag.warning {
  background: var(--warning-bg);
  color: #92400e;
}

.health-tag.critical {
  background: var(--error-bg);
  color: #991b1b;
}

.health-meta {
  font-size: 0.75rem;
  color: var(--text-muted);
  text-align: right;
  line-height: 1.6;
}

.recs {
  margin-bottom: 12px;
}

.rec {
  padding: 8px 12px;
  background: var(--warning-bg);
  color: #92400e;
  border-radius: var(--radius-sm);
  font-size: 0.8125rem;
  margin-bottom: 4px;
}

.flex-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.flex-between h3 {
  font-size: 0.875rem;
  font-weight: 600;
}

.errors {
  max-height: 240px;
  overflow-y: auto;
}

.no-data {
  text-align: center;
  color: var(--text-muted);
  font-size: 0.875rem;
  padding: 24px;
}

.err-item {
  padding: 10px 12px;
  background: var(--bg-input);
  border-radius: var(--radius-sm);
  margin-bottom: 6px;
  border-left: 3px solid var(--text-muted);
}

.err-item.critical {
  border-left-color: var(--error);
}

.err-item.high {
  border-left-color: var(--warning);
}

.err-hd {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.err-type {
  font-weight: 600;
  color: var(--text-secondary);
}

.err-msg {
  font-size: 0.8125rem;
  color: var(--text-primary);
}
</style>
