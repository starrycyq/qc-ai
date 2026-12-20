# CHANGELOG

## 2026-12-20 · 纯 Node.js 重写（去除 Python 依赖）

- 全部 Python 脚本（`scripts/{probe,build,doc-store}.py` 九个）已删除，迁移为 `src/primitives/ppt/doc-store.ts`（纯 Node.js）
- 文档探查/构建：docx/pptx 用 jszip+cheerio 解析 OOXML，xlsx 用 exceljs，pdf 用 pdf-lib（PDF 改写暂不支持精确定位，明确报错不静默）
- LLM 调用：Python urllib → Node.js openai SDK + undici ProxyAgent（走系统代理）
- 打包版不再需要系统安装 Python 或任何 Python 库
- 修复子智能体审查发现的 probe/build bug：docx 属性转义、pptx 字号/shape_id 读取、slide 数字排序、xlsx sheet 索引/合并区域解析
- 测试迁移到纯 Node.js（docx npm 包造测试文档，exceljs/pdf-lib 造 xlsx/pdf）

## 2026-12-18 · 开源准备（剔除模板、脚本归位、致谢）

### 剔除的素材（版权/体积原因，仓库不带任何模板）

- `templates/ppt/GordenPPTSkill/`（109MB，非商用授权模板素材）——契约格式与构建思路源自它（MIT），但模板本身非商用，剔除
- `templates/ppt/qc-templates/`（自建模板）——模板库属生态层：用户自带/社区贡献/留存文档即模板，仓库不带
- 模板引擎改为消费用户留存文档（`user-docs/<docId>`），`ppt_generate` 基于留存文档生成

### 脚本归位（.temp → scripts/，开源仓库正式位置）

- `scripts/{probe,build,doc-store}.py` 九个脚本从 `.temp/` 移到 `scripts/`（运行时依赖，路径改为相对脚本目录）
- `.gitignore` 补 `user-docs/`、`.temp/`（运行时数据/临时文件不入库）

### 致谢

- **GordenPPTSkill**（MIT）——detail.json 契约格式、出框检测、选页换字范式均源自其工程实践（构建脚本独立实现，详见 README 致谢章节）

## 2026-12-18 · 全面审查清理（旧代码/旧文档消除）

### 删除的旧代码（通用时代分层架构，已被决策 Agent 取代）

- `src/agents/router.ts` — 关键词意图路由（丢上下文，"把第一句话改成X"识别不了）
- `src/agents/controller.ts` — 流程控制器（纯逻辑转发）
- `src/agents/flow.ts` — 流程引擎（消息→路由→派发→任务agent，每层丢信息）
- `src/agents/{ppt,excel,pdf,docx,data,code}.ts` — 六个旧任务 Agent（程序化生成路线）
- `src/agents/doc-rewrite.ts` — 旧文档改写 Agent（被 decision.ts 取代）
- `src/agents/{chat,context,archive,file-manager,file-search}.ts` — 旧流程专用 Agent
- `src/agents/init.ts` — 旧 Agent 池初始化 + processWithAgents/processDirect
- `src/routes/parse.ts` — 旧解析路由（解析成 spec 给 LLM，已被 doc-store 探查+改写取代）
- `src/primitives/ppt/{renderer,schema,validator,parser,index,types}.ts` — 旧 PPT 程序化渲染栈（设计系统路线，被用户否过"太丑"）
- `src/primitives/ppt/spec/*` — 设计系统时代文档（slide-types/capacity-rules/layout-catalog/design-spec 等）

### 保留的（新架构）

- `src/agents/decision.ts` — 决策 Agent（LLM 即路由器，全量上下文注入，6 工具）
- `src/agents/memory.ts` — 记忆 Agent（template-engine 依赖）
- `src/primitives/ppt/template-engine.ts` — 模板引擎（契约+构建，四格式分发）
- chat 路由统一走 decideAndExecute（agent 参数已移除）

### 教训

1. **分层关键词路由在上下文重的场景必然失败**："那个PPT""把第一句话改成X"这类指代靠对话历史，关键词路由没有历史——每层转发都在丢信息。LLM 即路由器（一次调用拿全量上下文自己选工具）才是对的。
2. **双轨并存是技术债**：旧路线（程序化渲染）已被否但仍占代码——用户实测撞上"路由歧义/双 PPT 生成"才暴露，收敛要趁早。
3. **清理要连测试一起删**：删旧代码后 routes-extra 的 /api/parse 测试仍挂——代码和测试是一体的。

> AI生成
