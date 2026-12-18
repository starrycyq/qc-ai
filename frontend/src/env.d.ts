/// <reference types="vite/client" />

declare module '*.vue' {
    import type { DefineComponent } from 'vue';
    const component: DefineComponent<{}, {}, any>;
    export default component;
}

interface Window {
    // 后端地址注入（由 preload 或手动设置）
    __AI_AGENT_BACKEND__?: string;
    // Electron preload 注入的窗口控制 API
    qc?: {
        isMaximized: () => boolean;
        onMaximizeChange: (callback: (maximized: boolean) => void) => () => void;
    };
}
