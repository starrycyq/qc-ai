// 持久化数据目录设置 — 必须在所有后端模块之前加载
// 不依赖任何 import，确保在 bundle 中排在最前面
if (process.env.APPDATA) {
    process.env.QC_DATA_DIR = process.env.APPDATA.replace(/\\/g, '/') + '/QC';
} else if (process.env.HOME) {
    process.env.QC_DATA_DIR = process.env.HOME + '/.config/QC';
}
// 清除代理环境变量 — 防止 Node.js 后端的 HTTP 请求走系统代理导致连接卡死
// Electron 的 session.setProxy 只影响 Chromium 渲染进程，不影响 Node.js 主进程
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
delete process.env.http_proxy;
delete process.env.https_proxy;
