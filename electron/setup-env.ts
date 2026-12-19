// 持久化数据目录设置 — 必须在所有后端模块之前加载
// 不依赖任何 import，确保在 bundle 中排在最前面
if (process.env.APPDATA) {
    process.env.QC_DATA_DIR = process.env.APPDATA.replace(/\\/g, '/') + '/QC';
} else if (process.env.HOME) {
    process.env.QC_DATA_DIR = process.env.HOME + '/.config/QC';
}
// 注意：不删除代理环境变量。Python urllib 的 getproxies() 在 Windows 上
// 合并注册表和环境变量——删掉环境变量后只剩 all 键，HTTPS 连接不走代理会超时。
// Node.js 后端不直连国际站 API（LLM 调用走 Python），保留代理变量无副作用。
