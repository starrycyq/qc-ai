import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './styles/main.css';

const app = createApp(App);
app.use(createPinia());
app.mount('#app');

// 桌面 Electron 环境有 window.qc，不注册 SW；移动端浏览器注册 SW（PWA）
if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.qc) {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('SW register failed:', err);
    });
}
