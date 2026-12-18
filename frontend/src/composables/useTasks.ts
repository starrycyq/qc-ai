/**
 * 最近任务
 */
import { ref } from 'vue';
import { tasksApi } from '../utils/api';
import type { TaskItem } from '../types/api';

const tasks = ref<TaskItem[]>([]);
const loading = ref(false);

async function loadTasks() {
  loading.value = true;
  try {
    tasks.value = await tasksApi.list();
  } catch {
    tasks.value = [];
  } finally {
    loading.value = false;
  }
}

export function useTasks() {
  return { tasks, loading, loadTasks };
}
