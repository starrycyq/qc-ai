/**
 * QC Electron 主进程
 *
 * 架构：主进程即 Node.js，直接启动 Express 后端（无 sidecar）
 * - 开发：加载 Vite dev server (localhost:5173)
 * - 生产：加载后端托管的 Vue 前端 (localhost:3000)
 */

import './setup-env';
import { app, BrowserWindow, Tray, Menu, nativeImage, dialog, ipcMain, session } from 'electron';
import path from 'node:path';

const isDev = !app.isPackaged;
const BACKEND_PORT = 3000;

// 单实例锁：防止第二个实例抢端口
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });
}

// 绕过代理直连本地后端，防止 SSE 流被代理缓冲导致前端卡死
app.commandLine.appendSwitch('proxy-bypass-rules', 'localhost,127.0.0.1,<local>');

// 资源路径：开发从项目根目录，生产从 resources 目录
const rootPath = isDev
    ? path.join(__dirname, '..')
    : process.resourcesPath;

// 图标路径：Windows 用 .ico（多尺寸），其他用 .png
const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
const iconPath = path.join(rootPath, 'public', iconFile);
const pngIconPath = path.join(rootPath, 'public', 'icon.png');

// 设置工作目录，让后端 resolveFrontendDist / resolvePublicPath 能找到资源
process.chdir(rootPath);

// 启动后端 Express 服务（import 即执行顶层代码，启动 server.listen）
import '../src/index.ts';
import { serverReady, shutdown } from '../src/index.ts';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

function createWindow(): void {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 820,
        minWidth: 1024,
        minHeight: 680,
        title: 'QC',
        center: true,
        icon: pngIconPath,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
        },
    });

    if (isDev) {
        mainWindow.loadURL('http://localhost:5173');
        mainWindow.webContents.openDevTools({ mode: 'detach' });
    } else {
        mainWindow.loadURL(`http://127.0.0.1:${BACKEND_PORT}`);
    }

    // 关闭窗口时隐藏到托盘而非退出
    mainWindow.on('close', (e) => {
        if (tray && !isQuitting) {
            e.preventDefault();
            mainWindow?.hide();
        }
    });

    mainWindow.on('closed', () => { mainWindow = null; });

    // 窗口最大化事件 → 通知渲染进程
    mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximize', true));
    mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximize', false));
}

function createTray(): void {

    const icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) return;

    tray = new Tray(icon);
    tray.setToolTip('QC - 运行中');
    tray.setContextMenu(Menu.buildFromTemplate([
        { label: '显示主窗口', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
        { type: 'separator' },
        { label: '退出', click: () => app.quit() },
    ]));
    tray.on('double-click', () => { mainWindow?.show(); mainWindow?.focus(); });
}

// IPC：渲染进程查询窗口最大化状态
ipcMain.on('window:isMaximized', (event) => {
    event.returnValue = mainWindow?.isMaximized() ?? false;
});

app.whenReady().then(async () => {
    // 移除默认菜单栏（File/Edit/View/Window/Help）
    Menu.setApplicationMenu(null);

    // 强制渲染进程直连，不走系统代理（防止代理缓冲导致请求卡死）
    await session.defaultSession.setProxy({ mode: 'direct' });

    try {
        await serverReady;
    } catch {
        dialog.showErrorBox(
            'QC 启动失败',
            `端口 ${BACKEND_PORT} 被占用。\n请关闭占用该端口的程序后重试，\n或设置 PORT 环境变量使用其他端口。`,
        );
        app.quit();
        return;
    }

    createWindow();
    createTray();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    // 有托盘时不退出（窗口已隐藏），macOS 也保持后台
    if (process.platform === 'darwin') return;
    if (tray) return;
    app.quit();
});

app.on('before-quit', () => {
    isQuitting = true;
    shutdown();
});
