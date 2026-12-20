/**
 * QC v2.4.9 - 主入口
 */

import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { param, validationResult } from 'express-validator';

import { getDataDir, deleteChat } from './utils/store';
import { logger, httpLogger } from './utils/logger';
import { HealthCheckResponse } from './types/index';
import { getAccessToken, localOnlyMiddleware } from './utils/middleware';
import { initWebSocket, broadcastToMobile, closeWebSocket } from './utils/websocket';
import { startSessionCleanup } from './utils/session';
import { initShareManager } from './utils/file-share';
import apiRoutes from './routes';
import { initNetworkRoutes } from './routes/network';
import { MemoryAgent } from './agents/memory';
import { config } from './config';
import { monitoringService } from './utils/monitoring';
import { fixEncoding } from './utils/encoding';

// ===== 基础配置 =====
const PORT = config.port;
const NODE_ENV = config.nodeEnv;
const ACCESS_TOKEN = getAccessToken();

const app = express();
const server = http.createServer(app);

// ===== 中间件 =====
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: false,
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true }
}));
app.use(httpLogger());

// CORS: 仅允许本地和局域网 Origin
app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
        // 只允许本地和局域网来源
        const isLocal = origin.startsWith('http://localhost') ||
            origin.startsWith('http://127.0.0.1') ||
            origin.startsWith('http://192.168.') ||
            origin.startsWith('http://10.') ||
            origin.startsWith('http://172.16.') ||
            /^http:\/\/\[?fe80/.test(origin) ||
            /^http:\/\/\[?fd/i.test(origin) ||
            /^http:\/\/\[?fc/i.test(origin);
        if (isLocal) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Access-Control-Allow-Credentials', 'true');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        }
    }
    if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
    }
    next();
});

const limiter = rateLimit({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.max,
    message: { error: '请求过于频繁，请稍后再试' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req: Request) => {
        const ip = req.ip || req.socket.remoteAddress || '';
        const n = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
        return n === '127.0.0.1' || n === '::1' || n.startsWith('192.168.') || n.startsWith('10.') ||
            (n.startsWith('172.') && parseInt(n.split('.')[1]) >= 16 && parseInt(n.split('.')[1]) <= 31) || ip.startsWith('fe80::');
    },
    handler: (_req: Request, res: Response) => { res.status(429).json({ error: '请求过于频繁，请稍后再试' }); },
});
app.use('/api/', limiter);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ===== 网络检测 =====
function getLocalIPv4(): string | null {
    const candidates: { addr: string; priority: number }[] = [];
    for (const name of Object.keys(os.networkInterfaces())) {
        for (const iface of os.networkInterfaces()[name]!) {
            if (iface.family === 'IPv4' && !iface.internal) {
                const addr = iface.address;
                if (addr.startsWith('169.254.') || addr.startsWith('100.64.') || addr.startsWith('100.105.')) continue;
                if (addr.startsWith('192.168.') || addr.startsWith('10.')) candidates.push({ addr, priority: 3 });
                else if (addr.startsWith('172.')) candidates.push({ addr, priority: 1 });
                else candidates.push({ addr, priority: 2 });
            }
        }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.priority - a.priority);
    return candidates[0].addr;
}

function getLocalIPv6(): string | null {
    const candidates: { addr: string; priority: number }[] = [];
    for (const name of Object.keys(os.networkInterfaces())) {
        for (const iface of os.networkInterfaces()[name]!) {
            if (iface.family === 'IPv6' && !iface.internal) {
                const addr = iface.address.toLowerCase();
                if (addr.startsWith('fe80:') || addr.startsWith('fd7a:115c:a1e0')) continue;
                candidates.push({ addr, priority: addr.startsWith('fc') || addr.startsWith('fd') ? 1 : 2 });
            }
        }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.priority - a.priority);
    return candidates[0].addr;
}

const localIPv4 = getLocalIPv4();
const localIPv6 = getLocalIPv6();
const ipv4Url = localIPv4 ? `http://${localIPv4}:${PORT}` : null;
const ipv6Url = localIPv6 ? `http://[${localIPv6}]:${PORT}` : null;
const serverUrl = ipv6Url || ipv4Url || `http://localhost:${PORT}`;
const serverHost = localIPv6 || localIPv4 || 'localhost';
let currentQRUrl = serverUrl;

// 初始化网络路由依赖
initNetworkRoutes({
    getCurrentQRUrl: () => currentQRUrl,
    setCurrentQRUrl: (url) => { currentQRUrl = url; },
    getIpv4Url: () => ipv4Url,
    getIpv6Url: () => ipv6Url,
    getToken: () => ACCESS_TOKEN,
    getPort: () => PORT,
    getRawIpv4: () => localIPv4,
    getRawIpv6: () => localIPv6,
});

// ===== 静态文件 =====
const isElectron = !!process.versions.electron;
const cwd = process.cwd();
const exeDir = isElectron ? cwd : path.dirname(process.execPath);
const resourcesPath = (process as unknown as { resourcesPath?: string }).resourcesPath || '';

function resolveFrontendDist(): string | null {
    const candidates = [
        path.join(cwd, 'frontend', 'dist'),
        path.join(exeDir, 'frontend', 'dist'),
        path.join(cwd, 'src', 'frontend', 'dist'),
        path.join(exeDir, 'dist'),
        path.join(exeDir, 'resources', 'dist'),
        path.join(exeDir, 'resources', 'frontend', 'dist'),
        path.join(cwd, 'dist'),
    ];
    if (resourcesPath) {
        candidates.push(path.join(resourcesPath, 'frontend', 'dist'));
    }
    for (const p of candidates) {
        if (fs.existsSync(p)) return p;
    }
    return null;
}
function resolvePublicPath(): string | null {
    const candidates = [path.join(cwd, 'public'), path.join(exeDir, 'public'), path.join(cwd, 'src', 'public')];
    if (resourcesPath) {
        candidates.push(path.join(resourcesPath, 'public'));
    }
    for (const p of candidates) {
        if (fs.existsSync(p)) return p;
    }
    return null;
}

const frontendDist = resolveFrontendDist();
const publicPath = resolvePublicPath();

// public 目录优先（manifest/icon/sw.js 等 PWA 资源），其次 Vue dist
if (publicPath) app.use(express.static(publicPath));
if (frontendDist) app.use(express.static(frontendDist));

initWebSocket(server, ACCESS_TOKEN);

// ===== 验证工具 =====
const handleValidationErrors = (req: Request, res: Response, next: NextFunction): void => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) { res.status(400).json({ error: '参数验证失败', details: errors.array() }); return; }
    next();
};

// ===== 页面路由 =====
app.get('/health', (_req: Request, res: Response) => {
    const health: HealthCheckResponse = { status: 'ok', timestamp: new Date().toISOString(), uptime: process.uptime(), memory: process.memoryUsage(), version: '2.4.9', environment: NODE_ENV, platform: process.platform };
    res.json(health);
});

// 移动端分享下载页面
app.get('/share/:id', async (req: Request, res: Response): Promise<void> => {
    try {
        const { getShare } = await import('./utils/file-share');
        const shareId = req.params.id;
        const share = getShare(shareId);

        if (!share) {
            res.status(404).send(`
                <!DOCTYPE html>
                <html lang="zh-CN">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>分享不存在</title>
                    <style>
                        body { font-family: system-ui, -apple-system, sans-serif; padding: 40px 20px; text-align: center; background: #f8fafc; }
                        .error-box { background: white; border-radius: 12px; padding: 30px; max-width: 400px; margin: 0 auto; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
                        h1 { color: #ef4444; margin-bottom: 10px; font-size: 1.5rem; }
                        p { color: #64748b; margin: 0; }
                    </style>
                </head>
                <body>
                    <div class="error-box">
                        <h1>分享不存在</h1>
                        <p>此分享可能已过期或已被删除</p>
                    </div>
                </body>
                </html>
            `);
            return;
        }

        const token = req.query.token || '';
        const safeToken = encodeURIComponent(String(token));
        const downloadUrl = `${req.protocol}://${req.get('host')}/api/share/download/${shareId}?token=${safeToken}`;
        const fixedFileName = fixEncoding(share.fileName);
        const safeFileName = escapeHtml(fixedFileName);
        const safeExt = escapeHtml(fixedFileName.split('.').pop()?.toUpperCase().slice(0, 3) || 'FILE');

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(`
            <!DOCTYPE html>
            <html lang="zh-CN">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <meta name="theme-color" content="#059669">
                <title>文件分享 - ${safeFileName}</title>
                <style>
                    * { margin: 0; padding: 0; box-sizing: border-box; }
                    body { font-family: system-ui, -apple-system, sans-serif; background: linear-gradient(135deg, #059669 0%, #10b981 100%); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
                    .container { background: white; border-radius: 20px; padding: 30px; max-width: 400px; width: 100%; box-shadow: 0 10px 40px rgba(0,0,0,0.1); text-align: center; }
                    .file-icon { width: 80px; height: 80px; background: #d1fae5; border-radius: 16px; margin: 0 auto 20px; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; font-weight: 700; color: #065f46; }
                    .file-name { font-size: 1.125rem; font-weight: 600; color: #0f172a; margin-bottom: 8px; word-break: break-all; }
                    .file-size { font-size: 0.875rem; color: #64748b; margin-bottom: 20px; }
                    .download-btn { display: inline-block; width: 100%; padding: 16px 24px; background: #059669; color: white; text-decoration: none; border-radius: 12px; font-weight: 600; font-size: 1rem; transition: all 200ms; }
                    .download-btn:hover { background: #047857; transform: translateY(-2px); }
                    .meta { font-size: 0.75rem; color: #94a3b8; margin-top: 20px; }
                    .warning { background: #fef3c7; color: #92400e; padding: 12px; border-radius: 8px; font-size: 0.875rem; margin-top: 20px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="file-icon">${safeExt}</div>
                    <div class="file-name">${safeFileName}</div>
                    <div class="file-size">${formatFileSize(share.fileSize)}</div>
                    <a href="${downloadUrl}" class="download-btn" download="${safeFileName}">下载文件</a>
                    <div class="meta">分享时间: ${new Date(share.createdAt).toLocaleString('zh-CN')}</div>
                    <div class="meta">过期时间: ${new Date(share.expiresAt).toLocaleString('zh-CN')}</div>
                    ${share.maxDownloads ? `<div class="meta">剩余下载次数: ${share.maxDownloads - share.downloadCount}</div>` : ''}
                </div>
            </body>
            </html>
        `);
    } catch (error) {
        logger.error('Failed to render share page:', error);
        res.status(500).json({ error: '服务器内部错误' });
    }
});

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function escapeHtml(str: string): string {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// 移动端 fallback 页面（当 frontend/dist 不可用时）
function mobileFallbackHTML(): string {
    const svg = (p: string) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
    const icons = {
        grid: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/>'),
        presentation: svg('<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>'),
        doc: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'),
        chart: svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'),
        search: svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
        chat: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    };
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover, interactive-widget=resizable-content">
<meta name="theme-color" content="#E11D48">
<title>QC</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html{height:100%}
@supports (height:100dvh){html{height:100dvh}}
body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;height:var(--app-height,100%);display:flex;flex-direction:column;overflow:hidden}
.header{background:linear-gradient(135deg,#E11D48,#9333EA);color:#fff;padding:12px 16px;flex-shrink:0;display:flex;align-items:center;gap:10px}
.header .logo{width:32px;height:32px;background:rgba(255,255,255,0.18);border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.7rem}
.header h1{font-size:1rem;font-weight:600;flex:1}
.header .status{font-size:0.7rem;opacity:0.85}
.quick-bar{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:10px 12px;background:#fff;border-bottom:1px solid #e5e7eb;flex-shrink:0}
.quick-btn{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 4px;border:1px solid #e5e7eb;border-radius:12px;background:#f8fafc;color:#64748b;cursor:pointer;transition:all .15s}
.quick-btn:active{border-color:#E11D48;background:#fce7f3;color:#E11D48;transform:scale(0.96)}
.quick-btn:disabled{opacity:0.5;cursor:not-allowed}
.quick-btn svg{display:block}
.quick-label{font-size:0.7rem;font-weight:500}
.chat{flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:10px;-webkit-overflow-scrolling:touch;min-height:0}
.msg{max-width:85%;padding:10px 14px;border-radius:14px;font-size:0.9rem;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.msg.user{align-self:flex-end;background:linear-gradient(135deg,#E11D48,#9333EA);color:#fff;border-bottom-right-radius:4px}
.msg.ai{align-self:flex-start;background:#fff;color:#1e293b;border-bottom-left-radius:4px;box-shadow:0 1px 3px rgba(0,0,0,0.08)}
.msg.error{align-self:flex-start;background:#fef2f2;color:#dc2626;border:1px solid #fecaca}
.typing{display:inline-flex;gap:4px;align-items:center}
.typing span{width:7px;height:7px;background:#999;border-radius:50%;animation:bounce 1.4s infinite}
.typing span:nth-child(2){animation-delay:0.2s}
.typing span:nth-child(3){animation-delay:0.4s}
@keyframes bounce{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-6px)}}
.input-bar{padding:10px 12px;background:#fff;border-top:1px solid #e5e7eb;display:flex;gap:8px;flex-shrink:0;padding-bottom:calc(10px + env(safe-area-inset-bottom))}
.input-bar textarea{flex:1;border:1px solid #ddd;border-radius:12px;padding:10px 14px;font-size:0.9rem;resize:none;height:44px;max-height:100px;font-family:inherit;line-height:1.4}
.input-bar button{width:44px;height:44px;border:none;border-radius:12px;background:linear-gradient(135deg,#E11D48,#9333EA);color:#fff;font-size:1.2rem;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.input-bar button:disabled{opacity:0.5;cursor:not-allowed}
.files{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}
.files a{font-size:0.75rem;color:#E11D48;text-decoration:none;padding:4px 10px;background:#fce7f3;border-radius:8px}
</style>
</head>
<body>
<div class="header">
  <div class="logo">QC</div>
  <h1>QC</h1>
  <div class="status" id="status">就绪</div>
</div>
<div class="quick-bar">
  <button class="quick-btn" onclick="cmd('我想生成一个 Excel 表格，请问我需要描述哪些信息？')">${icons.grid}<span class="quick-label">Excel</span></button>
  <button class="quick-btn" onclick="cmd('我想制作一个 PPT 演示文稿，请问我需要描述哪些信息？')">${icons.presentation}<span class="quick-label">PPT</span></button>
  <button class="quick-btn" onclick="cmd('我想生成一个 PDF 文档，请问我需要描述哪些信息？')">${icons.doc}<span class="quick-label">PDF</span></button>
  <button class="quick-btn" onclick="cmd('我想做数据分析，请问我需要描述哪些信息？')">${icons.chart}<span class="quick-label">数据分析</span></button>
  <button class="quick-btn" onclick="cmd('我想搜索文件，请问我需要描述哪些信息？')">${icons.search}<span class="quick-label">搜索</span></button>
  <button class="quick-btn" onclick="cmd('你好，介绍一下你自己')">${icons.chat}<span class="quick-label">闲聊</span></button>
</div>
<div class="chat" id="chat"></div>
<div class="input-bar">
<textarea id="input" placeholder="描述你的需求..." rows="1"></textarea>
<button id="send" onclick="send()">➤</button>
</div>
<script>
const token=new URLSearchParams(location.search).get('token')||'';
function setAppH(){document.documentElement.style.setProperty('--app-height',window.innerHeight+'px');}
setAppH();window.addEventListener('resize',setAppH);window.addEventListener('orientationchange',setAppH);
const chatEl=document.getElementById('chat');
const inputEl=document.getElementById('input');
const sendBtn=document.getElementById('send');
const statusEl=document.getElementById('status');
let sending=false;let sessionId=null;let lastAutoScroll=0;
inputEl.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}});
inputEl.addEventListener('input',()=>{inputEl.style.height='44px';inputEl.style.height=Math.min(inputEl.scrollHeight,100)+'px';});
chatEl.addEventListener('scroll',()=>{if(Date.now()-lastAutoScroll<150)return;const a=document.activeElement;if(a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA')){a.blur();}});
function addMsg(role,text){const d=document.createElement('div');d.className='msg '+(role==='user'?'user':'ai');d.textContent=text;chatEl.appendChild(d);lastAutoScroll=Date.now();chatEl.scrollTop=chatEl.scrollHeight;return d;}
function addTyping(){const d=document.createElement('div');d.className='msg ai';d.innerHTML='<div class="typing"><span></span><span></span><span></span></div>';chatEl.appendChild(d);lastAutoScroll=Date.now();chatEl.scrollTop=chatEl.scrollHeight;return d;}
function cmd(text){if(sending)return;sendDirect(text);}
async function send(){
  const text=inputEl.value.trim();if(!text||sending)return;
  sendDirect(text);
}
async function sendDirect(text){
  sending=true;sendBtn.disabled=true;inputEl.value='';inputEl.style.height='44px';statusEl.textContent='思考中...';
  addMsg('user',text);const typing=addTyping();
  try{
    const body={message:text,stream:true};if(sessionId)body.sessionId=sessionId;
    const res=await fetch('/api/chat?token='+token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!res.ok)throw new Error('HTTP '+res.status);
    const reader=res.body.getReader();const decoder=new TextDecoder();let buffer='';let full='';typing.remove();let aiMsg=null;
    while(true){const{done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});
      const lines=buffer.split('\\n');buffer=lines.pop()||'';
      for(const line of lines){if(!line.startsWith('data: '))continue;
        try{const data=JSON.parse(line.slice(6));
          if(data.sessionId)sessionId=data.sessionId;
          if(data.progress){if(!aiMsg){aiMsg=addMsg('ai','');}aiMsg.textContent=data.progress;}
          if(data.chunk){if(!aiMsg){aiMsg=addMsg('ai','');}full+=data.chunk;aiMsg.textContent=full;}
          if(data.files&&aiMsg){const f=document.createElement('div');f.className='files';data.files.forEach(file=>{const a=document.createElement('a');a.href=(file.downloadUrl||('/api/download/'+file.name))+'?token='+token;a.textContent=file.name;a.download=file.name;f.appendChild(a);});aiMsg.appendChild(f);}
          if(data.error){addMsg('error',data.error);}
        }catch{}}
    }
  }catch(e){typing.remove();addMsg('error',e.message);}
  sending=false;sendBtn.disabled=false;statusEl.textContent='就绪';inputEl.focus();
}
</script>
</body>
</html>`;
}

app.get('/', (_req: Request, res: Response) => {
    if (frontendDist) { res.sendFile(path.join(frontendDist, 'index.html')); return; }
    res.send(mobileFallbackHTML());
});

// 兼容旧 /desktop 链接：Vue 应用通过 useViewport 自动切换桌面/移动视图
app.get('/desktop', (_req: Request, res: Response) => {
    res.redirect('/');
});

// ===== 简单 API =====
app.get('/api/token', localOnlyMiddleware, (_req: Request, res: Response) => { res.json({ token: ACCESS_TOKEN }); });
app.get('/api/ip', (_req: Request, res: Response) => { res.json({ ip: serverHost, url: serverUrl, dataDir: getDataDir() }); });

app.delete('/api/chat/:id', param('id').isUUID().withMessage('无效的 ID 格式'), handleValidationErrors, async (req: Request, res: Response) => {
    try { const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id; const chats = await deleteChat(id); res.json({ success: true, chats }); }
    catch (error) { logger.error('Failed to delete chat:', error); res.status(500).json({ error: '删除失败' }); }
});

// 任务历史 API
app.get('/api/tasks', localOnlyMiddleware, (_req: Request, res: Response) => {
    try {
        const memoryAgent = new MemoryAgent();
        const tasks = memoryAgent.getRecentTasks(20);
        res.json({ tasks });
    } catch (error) {
        logger.error('Failed to get tasks:', error);
        res.json({ tasks: [] });
    }
});

// ===== 留存文档列表（移动端文档面板用）=====
app.get('/api/docs', async (_req: Request, res: Response) => {
    try {
        const { DOCS_ROOT } = await import('./primitives/ppt/doc-store');
        const docsDir = DOCS_ROOT;
        const docs: Array<{ doc_id: string; name: string; current_version: number; versions: Array<{ version: number; note: string; time: string }> }> = [];
        if (fs.existsSync(docsDir)) {
            for (const entry of fs.readdirSync(docsDir, { withFileTypes: true })) {
                if (!entry.isDirectory()) continue;
                const metaPath = path.join(docsDir, entry.name, 'meta.json');
                if (!fs.existsSync(metaPath)) continue;
                const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
                docs.push({
                    doc_id: meta.doc_id || entry.name,
                    name: meta.source_name || entry.name,
                    current_version: meta.current_version || 1,
                    versions: (meta.versions || []).map((v: { version: number; note: string; time: string }) => ({
                        version: v.version, note: v.note || '', time: v.time || '',
                    })),
                });
            }
        }
        res.json({ docs });
    } catch (error) {
        logger.error('Failed to list docs:', error);
        res.json({ docs: [] });
    }
});

// ===== 挂载路由 =====
app.use('/api', apiRoutes);

// ===== SPA Fallback =====
// 未匹配的 GET 请求（非 API、非 share、非 health）返回 Vue index.html
app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api/') || req.path.startsWith('/share/') || req.path === '/health') return next();
    if (!frontendDist) { res.send(mobileFallbackHTML()); return; }
    res.sendFile(path.join(frontendDist, 'index.html'));
});

// ===== 错误处理 =====
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => { logger.error('Unhandled error:', err); res.status(500).json({ error: '服务器内部错误' }); });


// ===== 启动服务 =====
export const serverReady = new Promise<void>((resolve, reject) => {
    server.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
            logger.error(`端口 ${PORT} 已被占用`);
        } else {
            logger.error('Server error:', err);
        }
        reject(err);
    });

    server.listen(PORT, async () => {
        logger.info(`AI Agent server running on port ${PORT} (dual-stack)`, { env: NODE_ENV, url: serverUrl });
        startSessionCleanup();
        initShareManager();
        resolve();
    });
});

// ===== 优雅关闭 =====
export function shutdown(): void {
    logger.info('Shutting down...');
    closeWebSocket();
    monitoringService.shutdown();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000);
}

// Electron 主进程管理生命周期；独立运行时自行处理信号
if (!process.versions.electron) {
    process.on('SIGTERM', () => shutdown());
    process.on('SIGINT', () => shutdown());
}
process.on('uncaughtException', (error) => { logger.error('Uncaught Exception:', error); monitoringService.recordError(error); if (!process.versions.electron) setTimeout(() => process.exit(1), 1000); });
process.on('unhandledRejection', (reason) => { logger.error('Unhandled Rejection:', reason); if (reason instanceof Error) monitoringService.recordError(reason); });

export { broadcastToMobile };
