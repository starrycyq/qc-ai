/**
 * Electron 启动脚本
 * 清除 ELECTRON_RUN_AS_NODE 环境变量后启动 Electron（避免以 Node 模式运行）
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronPath = require('electron');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const args = ['dist/main.js', ...process.argv.slice(2)];
const child = spawn(electronPath, args, {
    stdio: 'inherit',
    env,
    windowsHide: false,
});

child.on('close', (code) => process.exit(code ?? 0));
child.on('error', (err) => {
    console.error('Failed to start Electron:', err.message);
    process.exit(1);
});
