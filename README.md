# QC v2.4.9

跨端自治 AI 执行体 — Electron + Node.js + Vue 3

> QC 以 **Electron** 作为桌面应用外壳，主进程直接运行 **Express** 后端（无 sidecar），前端使用 **Vue 3 + Vite**。支持 **IPv6 公网远程控制**——本机常驻服务，手机/远程设备通过 IPv6 地址 + 访问令牌远程控制电脑，也可局域网扫码访问。

## 目录

- [功能特性](#功能特性)
- [技术架构](#技术架构)
- [快速开始](#快速开始)
- [项目结构](#项目结构)
- [标识符协议](#标识符协议)
- [API 文档](#api-文档)
- [配置说明](#配置说明)
- [安全机制](#安全机制)
- [开发指南](#开发指南)
- [架构路线](#架构路线)

---

## 功能特性

### 核心功能

| 功能 | 描述 |
|------|------|
| **AI 对话** | 流式 / 非流式响应，自动上下文管理，思考过程可折叠展示 |
| **多会话管理** | 创建 / 重命名 / 切换 / 删除会话，会话标题自动从首条消息生成 |
| **代码执行** | 安全沙箱执行 JavaScript 代码，支持顶层 await |
| **文件生成** | Excel / PPT / PDF / Word — LLM 输出内容 JSON → 原语库确定性渲染，中文原生支持 |
| **文件解析** | 已有 .xlsx / .pptx 文件解析回原语库 spec，支持 AI 编辑后重新生成 |
| **文件预览** | 浏览器内直接预览图片 / Excel / PDF |
| **文件分享** | 短链分享，支持过期时间与下载次数限制，自动生成二维码 |
| **错误反馈循环** | 代码执行失败自动重试，AI 自动修复错误（最多 3 次） |
| **环境切换** | AI 可自主判断并切换桌面端 / 移动端环境 |
| **快捷指令** | Excel / PPT / PDF / Word / 数据分析 / 搜索 / 模板修改 + 内容工作流（小红书 / 公众号 / 抖音 / 资讯）+ AI 图片生成 |
| **系统监控** | CPU / 内存 / 运行时间 / 错误日志 / 性能指标 / 健康状态 |
| **多 AI 提供商** | 内置 9 种提供商切换：魔搭 ModelScope / DeepSeek / 通义千问 / GLM / Moonshot / 文心 / 零一万物 / MiniMax / 自定义 |
| **AI 图片生成** | 基于 ModelScope 异步任务 API，通义极速 / 通义标准 / Qwen-Image 等模型，TOOLS 区一键触发 |
| **亮纸主题** | 米白纸质感界面 + rose 主色 + Lucide 图标，专注明亮风格 |
| **语音输入** | 移动端支持 Web Speech API 语音转文字 |
| **PWA 支持** | 移动端可添加到主屏幕作为 PWA 应用 |

### 双端设计

| 端 | 访问方式 | 主要功能 |
|---|---------|---------|
| **桌面端** | Electron 窗口（Vue 前端，后端 sendFile 托管） | 三栏布局：文件管理 / 快捷指令 / 聊天 / 系统监控 / 配置管理 / 文件分享 / 网络切换 / AI 提供商配置 / 七色主题 |
| **移动端** | `http://<IPv6地址>:PORT/?token=XXX` 或局域网扫码 | 聊天对话 / 代码执行 / 文件下载 / 会话切换 / 语音输入 / 文件预览 |


### 系统托盘（Electron 原生）

- 由 Electron 主进程提供原生系统托盘（[`electron/main.ts`](electron/main.ts)）
- 菜单：显示主窗口 / 退出应用
- 双击托盘图标显示主窗口
- 应用图标使用 `public/icon.ico`（Windows）/ `icon.icns`（macOS）/ `icon.png`（Linux）

---

## 技术架构

```
┌──────────────────────────────────────┐
│      Electron Window (Chromium)      │
│  ┌────────────────────────────────┐  │
│  │   渲染进程 (Vue 3 + Vite)      │  │
│  │   - 三栏布局桌面端            │  │
│  └────────────┬───────────────────┘  │
│               │ fetch /api           │
│  ┌────────────▼───────────────────┐  │
│  │  主进程 (Node.js + Express)    │  │
│  │  - 窗口/托盘/系统集成          │  │
│  │  ┌─────────┐ ┌─────────┐       │  │
│  │  │  Auth   │ │  Chat   │       │  │
│  │  │  Routes │ │  Routes │       │  │
│  │  └─────────┘ └─────────┘       │  │
│  │  ┌─────────┐ ┌─────────┐       │  │
│  │  │ Execute │ │  Share  │       │  │
│  │  │ Routes  │ │ Routes  │       │  │
│  │  └─────────┘ └─────────┘       │  │
│  └────────────┬───────────────────┘  │
│               │                      │
│         ┌──────────────────┐         │
│         ▼                  ▼         │
│  ┌─────────────┐  ┌─────────────┐   │
│  │ Agent Flow  │  │  Executor   │   │
│  │  (LLM 编排) │  │  (VM 沙箱)  │   │
│  └─────────────┘  └─────────────┘   │
│               │                      │
│  ┌────────────▼───────────────────┐  │
│  │   Mobile Browser (局域网扫码)  │  │
│  │   /?token=XXX                 │  │
│  └────────────────────────────────┘  │
└──────────────────────────────────────┘
```

### 技术栈

| 层级 | 技术 | 版本 | 说明 |
|------|------|------|------|
| 桌面外壳 | Electron | 33+ | 原生窗口 / 托盘 / 系统集成 |
| 前端框架 | Vue 3 + Vite | 3.5+ / 5.4+ | 桌面端三栏布局 |
| 运行时 | Node.js | 24+ | 主进程后端运行时 |
| 语言 | TypeScript | 5.5+ | 全栈类型安全 |
| 后端框架 | Express | 4.21+ | HTTP 服务（主进程内运行） |
| 打包工具 | electron-builder | 25+ | 跨平台安装包 |
| 日志系统 | Winston | 3.19+ | 多通道日志 |
| 参数验证 | express-validator | 7.3+ | 请求体校验 |
| 速率限制 | express-rate-limit | 8.4+ | API 防刷 |
| 安全头 | Helmet | 8.1+ | HTTP 安全响应头 |
| 实时通信 | ws | 8.16+ | 向移动端推送执行进度 |

| Markdown | marked | 18.0+ | 聊天消息渲染 |
| 代码高亮 | highlight.js | 11.11+ | 代码块语法高亮 |

### 决策 Agent（LLM 即路由器）

后端使用单一决策 Agent 编排——LLM 拿到全量上下文（对话历史 + 文档清单 + 记忆事实），自己选择工具执行：

1. **上下文组装** — 对话历史（短期记忆）+ 文档清单（id/名字/类型/版本链）+ 已记住的事实（长期记忆）
2. **LLM 决策** — 一次调用，LLM 输出 `{"tool": "...", "params": {...}}` 选择工具：
   - `doc_upload` — 上传新文档（留存原件 + 契约）
   - `doc_rewrite` — 定向改写已有文档（PPT/Word/Excel/PDF 四格式）
   - `doc_rollback` — 回滚文档到指定版本
   - `doc_remember` — 记住一条事实（跨会话）
   - `ppt_generate` — 从模板生成新 PPT
   - `chat` — 纯对话
3. **工具执行** — doc-store 按扩展名分发探查/构建，template-engine 管契约
4. **结果回传** — 回复 + 文件卡片（前端点击直接查看/下载）

> 旧分层架构（IntentRouter → FlowController → 任务 Agent 池）已退役——关键词路由丢上下文，
> "把第一句话改成X"这类指代识别不了；LLM 即路由器才是对的（详见 CHANGELOG）。

### 文档处理链路（四格式同构）

```
用户消息 → 决策 Agent → 工具选择
  └─ doc_rewrite → doc-store（版本化存储，纯 Node.js）
       ├─ 探查：doc-store.ts probe() → 语义契约（槽位/角色/容量/地址）
       ├─ LLM 填 edits.json（状态感知：版本号 + diff）
       └─ 构建：doc-store.ts buildDoc() 按 address 改写 → 新版本（旧版保留，可回滚）
```

### 模板引擎（契约 + 构建脚本）

文档处理走"契约 + 构建"路线——不碰 XML、不重写渲染，视觉 100% 由模板原文件承载：

| 组件 | 位置 | 能力 |
|------|------|------|
| **探查** | `src/primitives/ppt/doc-store.ts` | 任意文档 → 语义契约（槽位/角色/容量/可编辑标记/run 级地址） |
| **模板引擎** | `src/primitives/ppt/template-engine.ts` | 契约加载 + edits 校验 + 构建分发（四格式）+ 模板生成 |
| **构建** | `src/primitives/ppt/doc-store.ts` | 按 address 改写 → 新版本（原件只读，版本只追加） |
| **模板库** | 用户留存文档（`user-docs/`） | 开源仓库不带模板——模板库属生态层：用户自带/社区贡献/留存文档即模板 |

**设计原则**：LLM 只负责"填哪格写什么"（edits.json），排版风险由契约（容量上限/NO-EDIT 保护）+ 构建脚本兜底。
旧程序化渲染栈（renderer/schema/validator + spec 设计文档）已删除——设计系统被否过"太丑"，契约路线才是对的（详见 CHANGELOG）。

### 致谢

- **GordenPPTSkill**（[GordenSun/GordenPPTSkill](https://github.com/GordenSun/GordenPPTSkill)，MIT）——本项目的契约格式与构建思路源自它的工程实践：
  - `detail.json` 契约格式（slot 语义/容量/NO-EDIT 保护/联动规则）——我们的探查契约沿用其字段设计
  - run 级文字替换 + 出框检测的思路（`src/primitives/ppt/doc-store.ts` 独立实现，非代码复制）
  - "选页 + 换字 + 校验"的工作流范式
  - 其内置模板（非商用授权）已从本仓库剔除——本仓库不带任何模板，模板库走生态层（用户自带/社区贡献）

---

## 快速开始

### 1. 安装前置依赖

- [Node.js](https://nodejs.org) 20+（推荐 24+）


### 2. 安装依赖

```bash
# 后端 + Electron
npm install

# 前端
cd frontend && npm install && cd ..
```

### 3. 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env` 文件（至少配置 `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `MODEL`，或在桌面端配置页面选择 AI 提供商并填入密钥）。

### 4. 开发模式

```bash
# Electron 窗口开发（推荐）
npm run dev:app

# 浏览器开发（后端 + 前端分离）
npm run dev
```

启动流程：
1. esbuild bundle Electron 主进程（`dist/main.js` + `dist/preload.js`）
2. Vite 启动 Vue 前端开发服务器（端口 5173）
3. Electron 主进程启动 Express 后端（端口 3000）并创建窗口加载 `http://localhost:5173`
4. Vue 前端通过 Vite 代理 `/api` 与后端通信

> **纯后端开发**：若仅需调试后端 API，可运行 `npm run dev:server`，然后通过浏览器访问 `http://localhost:3000`。

### 5. 构建生产版本

```bash
# 构建并打包安装包（自动检测平台）
npm run dist

# 或指定平台
npm run dist:win    # Windows NSIS 安装包
npm run dist:linux  # Linux AppImage + deb
npm run dist:mac    # macOS dmg
```

构建产物位于 `release/` 目录：
- Windows: `.exe` NSIS 安装包
- Linux: `.AppImage` 与 `.deb`
- macOS: `.dmg`

---

## 项目结构

```
qc-ai/
├── src/                          # Express 后端（主进程内运行）
│   ├── index.ts                 # 主入口 (Express + 优雅关闭)
│   ├── config.ts                # 集中配置模块 (env 解析)
│   ├── types/
│   │   └── index.ts             # 共享 TypeScript 类型定义
│   ├── agents/                  # 决策 Agent（LLM 即路由器）
│   │   ├── base.ts              # BaseAgent 抽象基类
│   │   ├── decision.ts          # 决策 Agent（全量上下文 → LLM 选工具 → 执行）
│   │   └── memory.ts            # MemoryAgent 记忆管理（长期记忆）
│   ├── primitives/              # 模板引擎（契约 + 构建分发）
│   │   ├── pdf/                 # PDF 原语（9 种 section + 中文字体）
│   │   ├── excel/               # Excel 原语（多 sheet + 图表 + 文件解析）
│   │   ├── ppt/                 # PPT 原语（13 种 slide + 5 种主题 + 文件解析）
│   │   └── docx/                # Word 原语（段落/标题/表格/图片）
│   ├── routes/                  # Express 路由
│   │   ├── index.ts             # 路由聚合
│   │   ├── chat.ts              # /api/chat/*（非流式 JSON + 打字机效果）
│   │   ├── config.ts            # /api/config/*（openai SDK 测试连接）
│   │   ├── execute.ts           # /api/execute/*
│   │   ├── files.ts             # /api/download /preview /output
│   │   ├── sessions.ts          # /api/sessions/*
│   │   ├── network.ts           # /api/network/*
│   │   ├── monitoring.ts        # /api/monitoring/*
│   │   ├── history.ts           # /api/history/*
│   │   ├── parse.ts             # /api/parse（文件解析 → 原语库 spec）
│   │   ├── image.ts             # /api/image/*（ModelScope 异步图片生成）
│   │   └── share.ts             # /api/share/*
│   ├── utils/                   # 工具模块
│   │   ├── cache.ts             # node-cache 封装
│   │   ├── encoding.ts          # 文件名编码修复
│   │   ├── execution-history.ts # 执行历史管理
│   │   ├── executor.ts          # VM 沙箱代码执行引擎
│   │   ├── file-share.ts        # 文件分享管理
│   │   ├── identifier.ts        # 标识符系统 v3.0
│   │   ├── logger.ts            # Winston 日志
│   │   ├── middleware.ts        # Express 中间件
│   │   ├── monitoring.ts        # 系统监控服务
│   │   ├── security.ts          # 路径校验 / 危险代码检测
│   │   ├── session.ts           # 多会话管理
│   │   ├── sse.ts               # SSE 客户端管理
│   │   ├── store.ts             # JSON 文件存储
│   │   └── websocket.ts         # WebSocket 推送
├── electron/                      # Electron 应用 Shell
│   ├── main.ts                   # 主进程（Express 后端 + 窗口/托盘）
│   ├── preload.ts                # 预加载脚本（contextBridge 暴露窗口控制 API）
│   ├── setup-env.ts              # 环境设置（QC_DATA_DIR + 清除代理变量）
│   └── ambient.d.ts              # CJS 全局变量类型声明
├── frontend/                     # Vue 3 + Vite 前端
│   ├── src/
│   │   ├── App.vue              # 根组件（响应式切换桌面/移动视图）
│   │   ├── main.ts              # Vue 入口
│   │   ├── views/               # 页面视图
│   │   │   ├── DesktopView.vue  # 桌面端三栏布局
│   │   │   └── MobileView.vue   # 移动端布局
│   │   ├── components/
│   │   │   ├── chat/            # 聊天（ChatContainer/ChatMessage/ChatInput/OutlineConfirm/ThinkingSteps）
│   │   │   ├── desktop/         # 桌面面板（Sidebar/RightPanel/Header/BottomBar/QuickActions/FileList/ShareList/TaskList/SessionDropdown）
│   │   │   ├── mobile/          # 移动组件（Header/SessionDrawer/PreviewModal）
│   │   │   ├── modals/          # 弹窗（Config/Share/Qr/About/Monitor）
│   │   │   └── common/          # 通用（Icon/FileIcon/ColorPicker/QrImage/ThemeToggle/EmptyState/HealthDot/AppModal/ToastContainer）
│   │   ├── composables/         # 状态逻辑（useChat/useConfig/useQuickTemplate/useMarkdown/useSessions 等 16 个）
│   │   ├── types/api.ts         # API 类型定义
│   │   ├── utils/               # 工具（api/icons/format/escape）
│   │   ├── styles/main.css      # 设计 token 与基础样式
│   │   └── env.d.ts
│   ├── index.html
│   ├── vite.config.ts            # 配置代理到 Express 后端
│   ├── package.json
│   └── tsconfig.json
├── public/                      # PWA 静态资源 + 应用图标
│   ├── icon.svg / icon.png / icon.ico / icon.icns
│   ├── manifest.json            # PWA 清单
│   └── sw.js                    # Service Worker
├── scripts/
│   ├── start-electron.mjs       # Electron 启动脚本（清除 ELECTRON_RUN_AS_NODE）
│   └── generate-icon.ts         # 图标生成脚本
├── tests/                       # vitest 单元测试（43 个文件）
│   ├── helpers/app.ts           # 测试辅助
│   ├── api-e2e.test.ts          # store 配置 / session 生命周期
│   ├── cache.test.ts            # 缓存模块
│   ├── config.test.ts           # 配置管理
│   ├── docx-agent.test.ts       # Word Agent 端到端生成
│   ├── docx-primitives.test.ts  # Word 原语库渲染
│   ├── encoding.test.ts         # 文件名编码修复
│   ├── excel-agent.test.ts      # Excel Agent 端到端生成
│   ├── executor.test.ts         # 代码执行引擎 / 危险模式检测
│   ├── http-routes.test.ts      # HTTP 路由集成
│   ├── identifier.test.ts       # 标识符解析 / 构建
│   ├── middleware.test.ts       # IP 白名单 / token 获取
│   ├── monitoring.test.ts       # 监控服务
│   ├── parser.test.ts           # Excel/PPT 文件解析 → 原语库 spec
│   ├── ppt-parser.test.ts       # PPT 文件解析
│   ├── router.test.ts           # IntentRouter 意图识别
│   ├── security.test.ts         # 路径校验 / 危险模式
│   ├── sse.test.ts              # SSE 流式推送
│   ├── store.test.ts            # JSON 文件存储
│   ├── sw.test.ts               # Service Worker
│   └── websocket.test.ts        # WebSocket 连接 / 消息处理
├── data/                        # 运行时数据 (gitignore)
│   ├── messages/                # 会话消息 JSON
│   ├── uploads/                 # 上传文件
│   ├── chats.json
│   ├── config.json
│   ├── execution-history.json
│   ├── monitoring.json
│   ├── sessions.json
│   └── shares.json
├── logs/                        # 日志 (gitignore)
│   ├── combined.log
│   └── error.log
├── output/                      # 生成的文件目录 (gitignore)
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

---

## 标识符协议

系统使用 HTML 风格的标签格式进行 AI 与系统之间的通信。完整实现见 [`src/utils/identifier.ts`](src/utils/identifier.ts)（v3.0）。

### 代码执行标识符

AI 输出代码时使用：

```html
<backend>
const ExcelJS = require('exceljs');
const workbook = new ExcelJS.Workbook();
// ...
await workbook.xlsx.writeFile('file.xlsx');
</backend>
```

系统执行后返回：

```html
<result>
执行成功
</result>
<files>
- file.xlsx (6.4KB)
</files>
```

执行失败时返回：

```html
<error>
错误信息
</error>
<logs>
[error] 详细日志
</logs>
```

### 意图识别标识符

`IntentRouter` 用 LLM 分析用户输入，输出：

```html
<intent action="create_file" format="excel" confidence="0.95">用户想生成销售数据表</intent>
```

`action` 取值：`create_file` / `analyze` / `search` / `chat`
`format` 取值：`excel` / `ppt` / `pdf` / `image` / `data` / `code`

### 环境切换标识符

AI 可根据任务需要切换环境：

```html
<switch environment="desktop" reason="需要处理大量数据" />
<switch environment="mobile" reason="需要推送到手机查看" />
```

### 上下文标识符

`ContextBuilder` 组装的上下文（系统内部使用）：

```html
<context>
<memory>历史任务摘要</memory>
<files>已生成文件列表</files>
<preferences>用户偏好</preferences>
</context>
```

### 归档标识符

任务完成后 `ArchiveAgent` 提取关键信息：

```html
<archive>
<task_summary>任务摘要</task_summary>
<files_created>创建的文件</files_created>
<key_facts>关键事实</key_facts>
</archive>
```

### 错误反馈循环

当 AI 没有使用正确的标识符格式时：

```
AI: ```javascript
    const x = 1;
    ```

系统: 你没有使用正确的标识符格式。请使用 <backend> 标签包裹代码。

AI: <backend>
    const x = 1;
    </backend>

系统: <result>执行成功</result>
```

当代码执行失败时（最多重试 3 次）：

```
AI: <backend>
    pptx.save('file.pptx');
    </backend>

系统: <error>pptx.save is not a function</error>

AI: <backend>
    await pptx.writeFile({ fileName: 'file.pptx' });
    </backend>

系统: <result>执行成功</result>
```

---

## API 文档

### 基础信息

- **基础 URL**: `http://localhost:3000`
- **认证方式**:
  - 本地访问：IP 白名单（`127.0.0.1` / `::1` / `192.168.*` / `10.*` / `172.16-31.*` / `fe80::*`）
  - 远程访问：URL 参数 `?token=XXX`
  - `REQUIRE_AUTH=false` 时关闭远程 token 验证（仅适合个人使用）

### 中间件

| 中间件 | 行为 |
|---|---|
| `localOnlyMiddleware` | 仅允许本地 / 局域网 IP 访问，用于敏感 API |
| `tokenMiddleware` | 本地 IP 直接放行；远程请求需 `?token=` 匹配 `ACCESS_TOKEN` |
| `handleValidationErrors` | 收集 `express-validator` 校验错误，统一返回 400 |

### 页面路由

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/` | - | 健康检查 / 入口 |
| GET | `/desktop` | - | 重定向到 Vue 前端（兼容旧链接） |
| GET | `/share/:id` | - | 移动端分享下载页面 |
| GET | `/health` | - | 健康检查端点 |

### 配置 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/api/config` | localOnly | 获取当前配置（含 `model` / `baseUrl` / `provider` / `maxContextMessages` 等） |
| POST | `/api/config` | localOnly | 保存配置（支持部分更新） |
| POST | `/api/config/test` | localOnly | 测试 AI API 连通性（15 秒超时） |
| GET | `/api/token` | localOnly | 获取当前访问令牌 |

### 聊天 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| POST | `/api/chat` | token | 发送消息并获取 AI 回复（支持流式与非流式） |
| GET | `/api/chat/events` | - | SSE 事件流端点（订阅系统事件） |
| GET | `/api/chat/:sessionId` | token | 获取指定会话的消息列表 |
| DELETE | `/api/chat/:id` | - | 删除单条聊天记录 |
| GET | `/api/tasks` | localOnly | 获取最近 20 条任务摘要（来自 MemoryAgent） |

**`POST /api/chat` 请求体**:

```json
{
  "message": "string (必需, max: 10000)",
  "stream": "boolean (可选, 默认 false)",
  "sessionId": "UUID (可选, 不传则自动创建)"
}
```

**流式响应** (SSE):

```
data: {"progress": "intent", "detail": "识别用户意图"}

data: {"chunk": "部分内容", "full": "完整内容"}

data: {"files": [{...}]}

data: {"done": true, "sessionId": "uuid"}
```

### 会话管理 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/api/sessions` | localOnly | 获取所有会话列表 |
| POST | `/api/sessions` | localOnly | 创建新会话 |
| PUT | `/api/sessions/:id` | localOnly | 重命名会话（title, max 100） |
| DELETE | `/api/sessions/:id` | localOnly | 删除会话及其消息 |

### 代码执行 API

#### `POST /api/execute`

在安全沙箱中执行代码。

**权限**: 无限制（受执行速率限制 10 次/分钟）

**请求体**:
```json
{
  "code": "string (必需, max: 100KB)",
  "type": "string (可选: auto|excel|ppt|pdf|image|zip|csv|generic)",
  "pushToMobile": "boolean (可选)"
}
```

**响应**:
```json
{
  "success": true,
  "result": "执行结果",
  "logs": [
    { "type": "log|error|warn", "message": "...", "timestamp": "ISO8601" }
  ],
  "files": [
    { "name": "output.xlsx", "path": "...", "size": 12345, "type": "xlsx" }
  ],
  "downloadUrl": "/api/download/output.xlsx",
  "executionId": "exec_xxx",
  "duration": 1234
}
```

**沙箱环境可用模块**:
`exceljs` / `pptxgenjs` / `pdf-lib` / `sharp` / `archiver` / `axios` / `cheerio` / `dayjs` / `lodash` / `uuid` / `crypto` / `fs` / `path`

**沙箱环境可用变量**:
`console` / `Buffer` / `Date` / `Math` / `JSON` / `setTimeout` / `setInterval` / `process.cwd()` / `process.platform` / `__dirname`

**危险代码检测**:
禁止 `eval()` / `new Function()` / `require('child_process')` / `process.exit()` / `fs.unlink*` / `__proto__` 修改 / 动态 `import()`

### 文件 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/api/download/:filename` | - | 下载生成的文件 |
| GET | `/api/preview/image/:filename` | - | 预览图片（PNG/JPG/GIF/WebP/SVG） |
| GET | `/api/preview/excel/:filename` | - | 预览 Excel（HTML 表格渲染，最多 1000 行 50 列） |
| GET | `/api/preview/pdf/:filename` | - | 预览 PDF（embed 标签） |
| GET | `/api/output` | - | 列出 output 目录所有文件 |
| POST | `/api/output/clean` | - | 清空 output 目录 |

**允许下载的文件类型**:
`.xlsx` `.xls` `.pptx` `.ppt` `.pdf` `.png` `.jpg` `.jpeg` `.webp` `.gif` `.svg` `.zip` `.csv` `.txt` `.json`

### 网络 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/api/network` | localOnly | 获取 IPv4 / IPv6 / 当前 QR / token |
| POST | `/api/network/switch` | localOnly | 切换 QR 二维码指向的地址（IPv4 或 IPv6） |
| GET | `/api/ip` | - | 获取服务器主机与 URL（兼容旧接口） |

### 监控 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/api/monitoring/stats` | localOnly | 执行统计（成功/失败/平均时间/超时/安全违规） |
| GET | `/api/monitoring/errors` | localOnly | 错误日志列表（支持 `?limit=` 参数） |
| GET | `/api/monitoring/performance` | localOnly | 性能指标历史 |
| GET | `/api/monitoring/health` | localOnly | 系统健康状态（CPU/内存/运行时间/建议） |
| POST | `/api/monitoring/clear` | localOnly | 清除监控数据（body: `{type: "stats"|"errors"|"performance"}`） |

### 执行历史 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/api/history` | localOnly | 历史记录列表（支持 `?limit=&offset=`） |
| GET | `/api/history/search?q=` | localOnly | 搜索历史记录 |
| GET | `/api/history/stats` | localOnly | 历史统计 |
| GET | `/api/history/:id` | localOnly | 历史详情 |
| DELETE | `/api/history/:id` | localOnly | 删除单条历史 |
| DELETE | `/api/history` | localOnly | 清空全部历史 |

### 文件分享 API

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| POST | `/api/share` | localOnly | 通过文件路径创建分享 |
| POST | `/api/share/upload` | localOnly | 通过文件上传创建分享（multipart, max 100MB） |
| GET | `/api/share/list` | localOnly | 桌面端分享列表 |
| GET | `/api/share/:id` | - | 分享详情 |
| DELETE | `/api/share/:id` | localOnly | 删除分享 |
| GET | `/api/share/download/:id` | token | 下载分享文件（移动端） |

**创建分享请求体**:
```json
{
  "filePath": "string (必需)",
  "expiresIn": "number (可选, 60-86400 秒, 默认 3600)",
  "maxDownloads": "number (可选, >=1)"
}
```

**响应**:
```json
{
  "shareId": "短ID",
  "fileName": "原始文件名",
  "fileSize": 12345,
  "downloadUrl": "http://.../?token=...",
  "expiresAt": "ISO8601",
  "qrCodeUrl": "data:image/png;base64,..."
}
```

### 图片生成 API

基于 ModelScope 异步任务 API，需在配置页选择魔搭 ModelScope 厂商。

| 方法 | 路径 | 权限 | 描述 |
|---|---|---|---|
| GET | `/api/image/models` | token | 获取可用图片模型列表 |
| POST | `/api/image/generate` | token | 提交图片生成任务（异步轮询，约 2 分钟出图） |

**可用模型**:

| 模型 ID | 名称 | 说明 |
|---------|------|------|
| `Tongyi-MAI/Z-Image-Turbo` | 通义极速 | 速度快，推荐首选 |
| `Tongyi-MAI/Z-Image` | 通义标准 | 质量高 |
| `Qwen/Qwen-Image` | Qwen Image | 质量稳定 |
| `Qwen/Qwen-Image-2512` | Qwen Image 2512 | 新版本 |

**请求体**:
```json
{
  "prompt": "string (必需, max: 2000)",
  "model": "string (可选, 默认 Tongyi-MAI/Z-Image-Turbo)"
}
```

**响应**:
```json
{
  "success": true,
  "imageUrl": "https://modelscope-studios.oss-cn-zhangjiakou.aliyuncs.com/...",
  "taskId": "任务ID"
}
```

> 图片生成为异步任务，后端提交后轮询 ModelScope 任务状态（最多 60 次，每次间隔 3 秒），完成后返回图片 URL。前端通过 TOOLS 区"生成图片"按钮触发，等待期间显示"正在生成图片..."。

---

## 配置说明

### 环境变量

| 变量名 | 类型 | 默认值 | 描述 |
|--------|------|--------|------|
| `PORT` | number | 3000 | 服务器端口 (1-65535) |
| `NODE_ENV` | string | development | 运行环境 |
| `LOG_LEVEL` | string | info | 日志级别 (debug/info/warn/error) |
| `REQUIRE_AUTH` | boolean | true | 远程访问是否需要 token 验证（设为 'false' 关闭） |
| `ACCESS_TOKEN` | string | (随机生成) | 访问令牌，不设则每次启动随机生成 |
| `OPENAI_API_KEY` | string | - | AI API 密钥（也可在桌面端配置页填入） |
| `OPENAI_BASE_URL` | string | - | API 基础 URL |
| `MODEL` | string | - | AI 模型名称 |
| `RATE_LIMIT_WINDOW_MS` | number | 900000 | 速率限制窗口 (ms) |
| `RATE_LIMIT_MAX` | number | 100 | 窗口内最大请求数 |
| `EXECUTE_RATE_LIMIT_WINDOW_MS` | number | 60000 | 执行速率限制窗口 |
| `EXECUTE_RATE_LIMIT_MAX` | number | 10 | 执行窗口内最大请求数 |
| `CODE_EXECUTION_TIMEOUT` | number | 30000 | 代码执行超时 (ms, 1000-300000) |
| `CODE_EXECUTION_MEMORY_LIMIT` | number | 128 | 内存限制 (MB, 16-1024) |
| `MAX_CODE_LENGTH` | number | 100000 | 代码最大长度 (字符, 1000-1000000) |
| `MAX_CHAT_HISTORY` | number | 1000 | 最大聊天记录数 (10-100000) |
| `MAX_CONTEXT_MESSAGES` | number | 20 | 上下文最大消息数 (1-100) |
| `SNAPSHOT_RETENTION_DAYS` | number | 7 | 快照保留天数 (1-365) |
| `MAX_SNAPSHOTS` | number | 100 | 最大快照数 (10-10000) |
| `DATA_DIR` | string | (默认) | 数据目录路径 |
| `OUTPUT_DIR` | string | (默认) | 输出文件目录路径 |
| `LOGS_DIR` | string | (默认) | 日志目录路径 |

### 数据存储

所有数据存储在 `data/` 目录：

| 文件 | 描述 |
|------|------|
| `chats.json` | 聊天记录 |
| `config.json` | 用户配置（API Key、模型、提供商等） |
| `sessions.json` | 会话列表与消息索引 |
| `messages/*.json` | 各会话消息详情（按 sessionId 分文件存储） |
| `execution-history.json` | 代码执行历史 |
| `monitoring.json` | 监控数据 |
| `shares.json` | 文件分享记录 |
| `uploads/` | 上传的文件 |

---

## 安全机制

### 多层防护

```
┌─────────────────────────────────────────┐
│           1. 网络层防护                  │
│  • Helmet 安全头                        │
│  • CORS 限制                            │
│  • Rate Limiting (本地 IP 豁免)          │
└─────────────────────────────────────────┘
                    ▼
┌─────────────────────────────────────────┐
│           2. 访问控制                    │
│  • IP 白名单 (本地/局域网访问)           │
│  • Token 验证 (远程访问)                 │
│  • 敏感 API 仅限本地                     │
└─────────────────────────────────────────┘
                    ▼
┌─────────────────────────────────────────┐
│           3. 输入验证                    │
│  • express-validator                    │
│  • 长度限制                              │
│  • 类型检查                              │
│  • 分享页 HTML 转义（防 XSS）           │
└─────────────────────────────────────────┘
                    ▼
┌─────────────────────────────────────────┐
│           4. 代码执行安全                │
│  • VM 沙箱隔离                          │
│  • 模块白名单                            │
│  • 危险代码检测                          │
│  • 文件系统代理 (仅 output 目录)         │
│  • 执行超时与内存限制                    │
└─────────────────────────────────────────┘
```

### 危险代码检测

自动拦截以下模式：

| 模式 | 原因 |
|------|------|
| `eval()` | 可执行任意代码 |
| `new Function()` | 可执行任意代码 |
| `require('child_process')` | 可执行系统命令 |
| `process.exit()` | 可终止进程 |
| `fs.unlink*` / `fs.rm*` | 可删除文件 |
| `__proto__` / `prototype` 修改 | 原型链污染 |
| 动态 `import()` | 可加载未授权模块 |

---

## 开发指南

### 可用脚本

```bash
# Electron 窗口开发（推荐）
npm run dev:app

# 浏览器开发（后端 + 前端分离）
npm run dev

# 纯后端开发（仅 API，无窗口）
npm run dev:server

# 类型检查
npm run typecheck

# 构建生产版本 + 打包安装包
npm run dist
npm run dist:win    # Windows
npm run dist:linux  # Linux
npm run dist:mac    # macOS

# 运行测试
npm test
```

### 添加新的 API

1. 在 `src/routes/` 下新建路由文件
2. 在 `src/routes/index.ts` 中挂载
3. 添加 `express-validator` 校验
4. 选择适当的认证中间件（`localOnlyMiddleware` / `tokenMiddleware`）
5. 更新此 README 文档

### 添加新的工具（决策 Agent）

1. 在 `src/agents/decision.ts` 的 `TOOLS_PROMPT` 里加工具说明
2. 在 `decideAndExecute` 的 switch 里加执行分支
3. 工具内部调 `template-engine.ts`（文档类）或直接实现
4. 更新此 README 文档

### 添加新的执行类型

1. 在 `src/utils/executor.ts` 中添加处理逻辑
2. 更新 `ALLOWED_EXTENSIONS`（如需新文件类型）
3. 更新 API 文档

### 测试

```bash
npm test
```

测试覆盖范围：

| 文件 | 覆盖范围 |
|---|---|
| `api-e2e.test.ts` | store 配置 / session 生命周期 |
| `cache.test.ts` | 缓存模块 |
| `config.test.ts` | 配置管理 |
| `docx-agent.test.ts` | Word Agent 端到端生成 |
| `docx-primitives.test.ts` | Word 原语库渲染 |
| `encoding.test.ts` | 文件名编码修复 |
| `excel-agent.test.ts` | Excel Agent 端到端生成 |
| `executor.test.ts` | 代码执行引擎 / 危险模式检测 |
| `http-routes.test.ts` | HTTP 路由集成 |
| `identifier.test.ts` | 标识符解析 / 构建 |
| `middleware.test.ts` | IP 白名单 / token 获取 |
| `monitoring.test.ts` | 监控服务 |
| `parser.test.ts` | Excel/PPT 文件解析 → 原语库 spec |
| `ppt-parser.test.ts` | PPT 文件解析 |
| `router.test.ts` | IntentRouter 意图识别 |
| `security.test.ts` | 路径校验 / 危险模式 |
| `sse.test.ts` | SSE 流式推送 |
| `store.test.ts` | JSON 文件存储 |
| `sw.test.ts` | Service Worker |
| `websocket.test.ts` | WebSocket 连接 / 消息处理 |

---

## 架构路线

### 当前状态

- **桌面外壳**：Electron 33，原生窗口 / 系统托盘 / 系统集成（[`electron/`](electron/)）
- **后端**：Node.js + Express，主进程内直接运行，提供完整 REST API + SSE + WebSocket（[`src/`](src/)）
- **前端**：Vue 3 + Vite，三栏布局桌面端 + 响应式移动端（[`frontend/`](frontend/)）
- **移动端**：Vue 响应式视图，通过局域网扫码访问
- **托盘**：由 Electron 主进程原生实现

### 运行模式

| 模式 | 启动命令 | 说明 |
|---|---|---|
| **Electron 模式**（推荐） | `npm run dev:app` | 启动 Electron 窗口 + Vue 前端 + Express 后端（主进程内） |
| **浏览器模式**（调试用） | `npm run dev` | 后端 + 前端分离，通过浏览器访问 `http://localhost:5173` |
| **纯后端模式** | `npm run dev:server` | 仅启动 Express 后端，通过浏览器访问 `http://localhost:3000` |

---

## 许可证

MIT License

---

## 更新日志

### v2.4.0 — Electron 架构迁移 + ModelScope + 内容工作流

- **架构迁移 Tauri+Bun → Electron+Node.js**：三进程→两进程，消灭 sidecar 层
  - 新增 `electron/main.ts` — 主进程（Express 后端 + 窗口/托盘）
  - 新增 `electron/preload.ts` — contextBridge 暴露窗口控制 API
  - 新增 `electron/setup-env.ts` — QC_DATA_DIR 持久化 + 清除代理环境变量
  - 新增 `scripts/start-electron.mjs` — Electron 启动脚本
  - 删除 `src-tauri/`（Rust 外壳）
  - 后端 `src/index.ts` 导出 `serverReady`/`shutdown`，信号处理加 Electron 守卫
  - 前端 `DesktopView.vue` Tauri `getCurrentWindow` → `window.qc.onMaximizeChange`
  - 前端 `main.ts` SW 注册条件 `!__TAURI__` → `!window.qc`
  - 移除 `@tauri-apps/api` 依赖
- **构建链替换**：bun --compile → esbuild bundle + electron-builder
- **测试迁移**：bun:test → vitest（43 个测试文件全通过）
- **图标迁移**：`src-tauri/icons/` → `public/`（icon.ico/icns/png）
- **ModelScope 厂商接入**：新增魔搭 ModelScope 作为 AI 提供商（OpenAI 兼容 API）
  - 新增 `src/routes/image.ts` — 异步图片生成路由（提交 + 轮询，约 2 分钟出图）
  - 前端 `useConfig.ts` 新增 ModelScope 厂商 + 14 个文本模型
  - 支持 4 个图片模型：通义极速 / 通义标准 / Qwen-Image / Qwen-Image-2512
- **内容工作流快捷指令**：新增小红书 / 公众号 / 抖音 / 资讯 4 个内容模板
  - 新增 `useQuickTemplate.ts` — 结构化 Prompt 构建函数（系统角色 + XML 格式输出）
  - 内容工作流为纯 Prompt 工程，任何厂商均可使用
- **AI 图片生成**：TOOLS 区"生成图片"按钮（主入口）+ 聊天"画 xxx"正则匹配（兜底）
  - 前端 `useChat.ts` 新增 `parseImagePrompt` 检测 + 厂商拦截
  - DOMPurify 允许 img 标签 + CSS 图片样式
- **openai SDK 接入**：`src/agents/init.ts` 和 `src/routes/config.ts` 改用 openai 官方 SDK
- **非流式 JSON + 打字机**：后端改一次性 JSON 响应，前端逐字追加模拟流式观感
- **代理环境修复**：`setup-env.ts` 清除 HTTP_PROXY/HTTPS_PROXY，`main.ts` 设置 proxy-bypass-rules
- **Vue 3 响应式修复**：`useChat.ts` 通过 `messages.value[idx]` 获取 reactive 代理
- **代码与文档对齐**：删除 modelscope/ 子项目、code_review_report.md，更新 README

### v2.3.0

- **Word 文档生成**：新增 `src/primitives/docx/` 原语库（10 种 section + 页面方向 + 中文字体），新增 `DocxAgent`
- **文件解析 API**：新增 `POST /api/parse` 路由，已有 .xlsx / .pptx 文件可解析回原语库 spec，支持 AI 编辑后重新生成
  - 新增 `src/primitives/excel/parser.ts` — Excel 文件解析器
  - 新增 `src/primitives/ppt/parser.ts` — PPT 文件解析器
- **PlannerAgent**：新增任务规划 Agent，分解复杂任务为子步骤
- **文件名编码修复**：新增 `src/utils/encoding.ts`，修复中文文件名乱码
- **死代码清理**：移除 prompts.ts / agents/index.ts barrel / useHistory / historyApi / flowEngine 单例及 15+ 未使用导出
- **深色主题适配**：PPT renderer 所有颜色改为主题驱动，tech 主题深色背景下可见
- **README 对齐**：项目结构树 / 原语库表 / 测试列表 / Agent 说明全部对齐实际实现，移除未实现描述

### v2.2.0

- **文档生成原语库重构**：PDF/Excel/PPT 三个 Agent 从"LLM 生成代码 → 沙箱执行"改为"LLM 输出内容 JSON → 原语库确定性渲染"
  - 新增 `src/primitives/pdf/`：9 种 section（heading/paragraph/list/table/divider/image/code/quote/callout）+ 中文字体嵌入 + 自动换页
  - 新增 `src/primitives/excel/`：多 sheet + 表头样式 + 斑马纹 + 合并单元格 + 图表数据区域
  - 新增 `src/primitives/ppt/`：13 种 slide（title/content/section/two_column/chart/table/image/quote/timeline/stat/comparison/ending/agenda）+ 5 种主题
- **PPT 大纲确认流程**：PPT 生成改为两阶段——先输出大纲 JSON 供用户确认/编辑，确认后再生成详细内容并渲染
  - 前端新增 `OutlineConfirm.vue` 组件，支持逐页编辑大纲
  - 后端 SSE 流式返回大纲数据，前端确认后触发第二阶段生成
- **深色主题适配**：PPT renderer 所有颜色（边框/分隔线/成功错误色/静默色）改为主题驱动，tech 主题深色背景下可见
- **LLM 超时提升**：从 60s 提升到 120s，适配 PPT 详细内容生成
- **@pdf-lib/fontkit**：嵌入中文字体（simhei.ttf）必需依赖
- **子智能体审查修复**：25 个问题全部修复（2 严重 / 8 中等 / 15 小问题）

### v2.1.1

- **QC 品牌化**：产品名、窗口标题、安装包名统一为 QC，新 QC 字母渐变图标
- **七色主题**：赤橙黄绿青蓝紫七色切换，CSS 变量驱动
- **右侧面板折叠**：默认收起，顶部按钮联动隐藏，窗口最大化自动展开
- **路由去 LLM**：IntentRouter 改为纯关键词匹配，前端直接传 agent 参数跳过流程引擎
- **模型厂商预设**：7 家厂商（DeepSeek/通义千问/GLM/Moonshot/文心/零一万物/MiniMax）自动填充 baseUrl 与模型列表
- **CORS 中间件**：支持跨域请求（v2.4.0 Electron 迁移后由 Vite 代理替代）
- **Bun 打包模块修复**：pptxgenjs/exceljs/pdf-lib/lodash 显式 import 注入沙箱
- **后端异常明确提示**：区分"后端未连接"/"未配置 AI 模型"/"系统资源不足"
- **30 轮同会话长程测试全通过**

### v2.1.0

- **Tauri 桌面应用化**：采用 Tauri Shell + Bun Sidecar 架构，原生窗口 / 系统托盘 / 应用生命周期由 Rust 层接管（v2.4.0 已迁移到 Electron）
- **Vue 3 + Vite 前端骨架**：新增 `frontend/` 目录，三栏布局桌面端
- **Bun sidecar 集成**：Tauri 启动时拉起 Bun 后端，退出时优雅关闭（v2.4.0 已消灭 sidecar 层）
- 标识符系统升级到 v3.0（新增 `<intent>` / `<context>` / `<archive>`）
- 添加 Agent 流程引擎（MemoryAgent / IntentRouter / FlowController 等 18 个 Agent）
- 添加多会话管理（创建/重命名/切换/删除）
- 添加系统监控（CPU/内存/健康状态/错误日志）
- 添加执行历史（搜索/统计）
- 添加文件分享（短链/过期/下载次数限制/二维码）
- 添加 8 种 AI 提供商切换（DeepSeek/通义千问/GLM/Moonshot/文心/零一万物/MiniMax/自定义）
- 添加快捷指令模板（Excel/PPT/PDF/分析/搜索/模板修改）
- 添加七色主题切换（赤橙黄绿青蓝紫）与亮纸界面
- 添加语音输入
- 添加 PWA 支持（manifest + service worker）
- 扩展允许的 npm 模块列表
- 代码长度限制调整为 100KB
- 修复分享页 XSS 风险（`share.fileName` 现已 HTML 转义）
- 修复 `require()` 与 ES module 混用问题
- 统一版本号到 2.1.0
- 重写 README 文档对齐实际实现

### v2.0.0

- 重构为桌面应用（Bun + Tauri，v2.4.0 已迁移到 Electron + Node.js）
- 添加系统托盘支持
- 实现双端设计 (桌面/移动)
- 添加访问控制 (IP 白名单 + Token)
- 优化 UI 为现代浅绿色主题
- 修复 API 接口不一致问题
- 完善安全机制

> AI生成
