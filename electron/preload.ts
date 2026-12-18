/**
 * QC Electron 预加载脚本
 *
 * 通过 contextBridge 安全地暴露窗口控制 API 给渲染进程
 * 替代 Tauri 的 @tauri-apps/api/window
 */

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('qc', {
    /** 查询窗口是否最大化 */
    isMaximized: (): boolean => ipcRenderer.sendSync('window:isMaximized') as boolean,

    /** 监听窗口最大化状态变化，返回取消监听函数 */
    onMaximizeChange: (callback: (maximized: boolean) => void): (() => void) => {
        const handler = (_event: Electron.IpcRendererEvent, maximized: boolean): void => callback(maximized);
        ipcRenderer.on('window:maximize', handler);
        return () => ipcRenderer.removeListener('window:maximize', handler);
    },
});
