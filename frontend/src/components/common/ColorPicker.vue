<script setup lang="ts">
import { useTheme } from '../../composables/useTheme';
const { currentColor, setColor, COLOR_THEMES } = useTheme();
</script>

<template>
  <div class="color-picker">
    <button
      v-for="t in COLOR_THEMES"
      :key="t.key"
      class="color-dot"
      :class="{ active: currentColor === t.key }"
      :style="{ background: t.color }"
      :title="t.label"
      @click="setColor(t.key)"
    >
      <span v-if="currentColor === t.key" class="check">&#10003;</span>
    </button>
  </div>
</template>

<style scoped>
.color-picker {
  display: flex;
  gap: 5px;
  align-items: center;
  padding: 3px 6px;
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
}

.color-dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1.5px solid transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--transition-fast);
  padding: 0;
}

.color-dot:hover {
  border-color: var(--border-strong);
}

.color-dot.active {
  border-color: var(--text-primary);
}

.check {
  color: white;
  font-size: 9px;
  line-height: 1;
}
</style>
