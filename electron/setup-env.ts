// 持久化数据目录设置 — 必须在所有后端模块之前加载
// 不依赖任何 import，确保在 bundle 中排在最前面
if (process.env.APPDATA) {
    process.env.QC_DATA_DIR = process.env.APPDATA.replace(/\\/g, '/') + '/QC';
} else if (process.env.HOME) {
    process.env.QC_DATA_DIR = process.env.HOME + '/.config/QC';
}
// 注意：保留代理环境变量。Node.js 的 undici ProxyAgent 读取 HTTPS_PROXY/HTTP_PROXY
// 走系统代理（LLM 调用需要），删掉会导致国际站 API 连接超时。
