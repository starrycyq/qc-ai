/**
 * 决策 Agent —— LLM 即路由器（替代分层关键词路由）
 *
 * 架构变更（实测教训）：
 *   旧：消息 →[关键词路由]→ [派发]→ 任务agent → LLM（每层丢信息）
 *   新：消息 →[单一 LLM 调用：对话历史+文档状态+记忆 全量注入]→ LLM 自己选工具 → 执行
 *
 * LLM 拿到完整上下文，自己判断"把第一句话改成各位观众"是延续文档改写
 * （调 doc_rewrite）还是闲聊（chat）——不再靠关键词猜。
 *
 * 暴露给 LLM 的工具：
 *   doc_rewrite   改写已有文档（doc_id + brief）
 *   doc_rollback  回滚文档到指定版本
 *   doc_remember  记住一条事实（跨会话）
 *   ppt_generate  从模板生成新 PPT
 *   chat          纯对话（不调工具）
 */

import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { logger } from '../utils/logger';
import {
    rewriteDocWithMemory,
    rollbackDoc,
    rememberFact,
    buildPptFromTemplate,
    storeUploadedDoc,
} from '../primitives/ppt/template-engine';

const execFileAsync = promisify(execFile);

/**
 * LLM 调用（走 Python：Windows 上 urllib 自动走系统代理，
 * Node 的 OpenAI 客户端不走代理，国际站 API 会挂死——doc-store 已验证此路径）
 */
async function llmCallPython(systemPrompt: string, userMessage: string): Promise<string> {
    const payloadPath = path.join(require('os').tmpdir(), `qc-ai-decision-${Date.now()}.json`);
    // 解析配置路径：依次检查 cwd/data、resources/data、QC_DATA_DIR/data
    const candidates = [
        path.join(process.cwd(), 'data', 'config.json'),
        path.join(process.resourcesPath || '', 'data', 'config.json'),
        path.join(process.env.QC_DATA_DIR || '', 'data', 'config.json'),
    ];
    const cfgPath = candidates.find(p => fs.existsSync(p)) || '';
    fs.writeFileSync(payloadPath, JSON.stringify({
        system: systemPrompt,
        user: userMessage,
        project_root: process.cwd(),
        cfg_path: cfgPath,
    }), 'utf-8');
    try {
        const { stdout, stderr } = await execFileAsync('python', ['-c', `
import json, os, sys, time, urllib.request, urllib.error
sys.stdout.reconfigure(encoding='utf-8')
# 显式代理检测：有系统代理走代理，无代理直连（Windows 读注册表，Unix 读环境变量）
_proxies = urllib.request.getproxies()
if _proxies:
    urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler(_proxies)))
p = json.load(open(r'${payloadPath.replace(/\\/g, '\\\\')}', encoding='utf-8'))
base = os.environ.get('PPT_LLM_BASE_URL') or ''
key = os.environ.get('PPT_LLM_API_KEY') or ''
cfg_path = p.get('cfg_path') or os.path.join(p.get('project_root') or os.getcwd(), 'data', 'config.json')
if not (base and key) and os.path.exists(cfg_path):
    cfg = json.load(open(cfg_path, encoding='utf-8'))
    base = base or cfg.get('baseUrl', '')
    key = key or cfg.get('apiKey', '')
model = os.environ.get('PPT_LLM_MODEL') or ''
if not model and os.path.exists(cfg_path):
    model = json.load(open(cfg_path, encoding='utf-8')).get('model', 'agnes-3.0-flash')
payload = json.dumps({'model': model, 'messages': [
    {'role': 'system', 'content': p['system']},
    {'role': 'user', 'content': p['user']},
], 'temperature': 0.3}).encode()
# 429 容量限流退避重试（和 init.ts llmCall robustness 对齐）
last_err = None
for attempt in range(4):
    req = urllib.request.Request(base + '/chat/completions', data=payload,
        headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            print(json.loads(r.read().decode())['choices'][0]['message']['content'])
            break
    except urllib.error.HTTPError as e:
        last_err = e
        if e.code == 429 and attempt < 3:
            time.sleep(2 ** attempt)
            continue
        body = e.read().decode()[:200]
        print('LLM_ERROR:' + str(e.code) + ':' + body, file=sys.stderr)
        sys.exit(1)
else:
    print('LLM_ERROR:retries_exhausted:' + str(last_err), file=sys.stderr)
    sys.exit(1)
`], { maxBuffer: 1024 * 1024 });
        return stdout.trim();
    } catch (e: any) {
        const errMsg = e.stderr || e.message || String(e);
        logger.error('llmCallPython failed:', errMsg.slice(0, 300));
        throw new Error(`LLM 调用失败: ${errMsg.slice(0, 200)}`);
    } finally {
        try { fs.unlinkSync(payloadPath); } catch { /* 清理失败不影响 */ }
    }
}

export interface DecisionResult {
    reply: string;
    files: Array<{ name: string; size: number }>;
}

const MEM_PATH = path.join(process.env.QC_DATA_DIR || process.cwd(), 'data', 'task_memory.json');

/** 多路径查找第一个存在的目录 */
function resolveDir(candidates: string[]): string {
    return candidates.find(d => fs.existsSync(d)) || candidates[0];
}

/** 文档扩展名（从注册表 source_name 或路径推断） */
export function docExt(docId: string): string {
    try {
        const mem = JSON.parse(fs.readFileSync(MEM_PATH, 'utf-8'));
        const entry = (mem.file_registry || []).find((r: any) => r.doc_id === docId);
        const name = entry?.name || '';
        const lower = name.toLowerCase();
        if (lower.endsWith('.docx')) return 'docx';
        if (lower.endsWith('.xlsx')) return 'xlsx';
        if (lower.endsWith('.pdf')) return 'pdf';
        return 'pptx';
    } catch {
        return 'pptx';
    }
}

/** 文档注册表（给 LLM 的文档清单：id/名字/当前版本） */
export function docListContext(): string {
    try {
        if (!fs.existsSync(MEM_PATH)) return '';
        const mem = JSON.parse(fs.readFileSync(MEM_PATH, 'utf-8'));
        const docs = (mem.file_registry || []).filter((r: any) => r.doc_id);
        if (docs.length === 0) return '（当前没有留存文档）';
        return docs.map((d: any) => {
            const name = (d.name || '').toLowerCase();
            let typeLabel = 'PPT 文件';
            if (name.endsWith('.docx')) typeLabel = 'Word 文档';
            else if (name.endsWith('.xlsx')) typeLabel = 'Excel 表格';
            else if (name.endsWith('.pdf')) typeLabel = 'PDF 文档';
            return `- id=${d.doc_id} | 名字=${d.name} | 说明=${d.description || ''} | 类型=${typeLabel}`;
        }).join('\n');
    } catch {
        return '';
    }
}

/** 长期记忆事实（给 LLM 的记住的事实） */
export function memoryFactsContext(): string {
    try {
        if (!fs.existsSync(MEM_PATH)) return '';
        const mem = JSON.parse(fs.readFileSync(MEM_PATH, 'utf-8'));
        const facts = (mem.summaries || []).filter((s: any) => s.intent === '记住');
        if (facts.length === 0) return '';
        return facts.slice(-5).map((f: any) => `- ${f.description}`).join('\n');
    } catch {
        return '';
    }
}

const TOOLS_PROMPT = `可用工具：
1. doc_upload(file_name) — 上传新文档（留存原件 + 契约，作为模板库）
2. doc_rewrite(doc_id, brief) — 改写已有文档的文字
3. doc_rollback(doc_id, version) — 回滚文档到指定版本
4. doc_remember(fact) — 记住一条事实
5. ppt_generate(doc_id, brief) — 基于留存的模板文档生成新文档
6. chat(reply) — 只是对话

只输出 JSON：{"tool": "工具名", "params": {...}}`;

export async function decideAndExecute(
    message: string,
    history: Array<{ role: string; content: string }> = [],
): Promise<DecisionResult> {
    const docs = docListContext();
    const facts = memoryFactsContext();

    const systemPrompt = `你是私人文档助手。${TOOLS_PROMPT}

当前文档清单：
${docs}

已记住的事实：
${facts || '（暂无）'}

${history.length > 0 ? `对话历史（最近 8 条）：\n` +
    history.slice(-8).map(h => `${h.role === 'user' ? '用户' : '助手'}: ${h.content.slice(0, 120)}`).join('\n')
    : ''}

用户说：${message}

只输出 JSON：{"tool": "工具名", "params": {...}} 或 {"tool": "chat", "params": {"reply": "..."}}`;

    let action: { tool: string; params: Record<string, string> };
    try {
        const raw = await llmCallPython(systemPrompt, `用户消息：${message}`);
        const m = raw.match(/\{[\s\S]*\}/);
        if (!m) throw new Error(`决策输出无法解析: ${raw.slice(0, 100)}`);
        action = JSON.parse(m[0]);
    } catch (e) {
        logger.error('Decision parse failed, fallback chat:', (e as Error).message || String(e));
        // 决策失败兜底：纯对话，不猜
        return { reply: '抱歉，我没太理解——你可以直接说想做什么（比如"把标题改成XX"）。', files: [] };
    }

    logger.info('Decision:', action.tool, JSON.stringify(action.params).slice(0, 80));

    try {
        switch (action.tool) {
            case 'doc_upload': {
                // 用户刚上传了文件（前端上传后发消息），file_name 是 output/ 里的文件名
                const fileName = action.params.file_name;
                if (!fileName) {
                    return { reply: '要上传哪个文件？', files: [] };
                }
                // 多路径查找 output/（cwd/output → resources/output → exeDir/output）
                const outputCandidates = [
                    path.join(process.cwd(), 'output'),
                    path.join(process.resourcesPath || '', 'output'),
                    path.join(process.cwd(), '..', 'output'),
                ];
                const outDir = outputCandidates.find(d => fs.existsSync(d)) || outputCandidates[0];
                const srcPath = path.join(outDir, fileName);
                if (!fs.existsSync(srcPath)) {
                    return { reply: `找不到上传的文件：${fileName}`, files: [] };
                }
                const docId = await storeUploadedDoc(srcPath);
                return {
                    reply: `文档已留存（${docId}），随时可以帮你改写。`,
                    files: [],
                };
            }
            case 'doc_rewrite': {
                const docId = action.params.doc_id;
                if (!docId) {
                    return { reply: '要改哪个文档？告诉我文档名或说"那个PPT"。', files: [] };
                }
                const version = await rewriteDocWithMemory(docId, action.params.brief || message, history);
                // 文件名按文档实际扩展名
                const ext = docExt(docId);
                // 多路径查找 user-docs 和 output
                const userDocsDir = resolveDir([
                    path.join(process.cwd(), 'user-docs'),
                    path.join(process.resourcesPath || '', 'user-docs'),
                    path.join(process.cwd(), '..', 'user-docs'),
                ]);
                const outDir = resolveDir([
                    path.join(process.cwd(), 'output'),
                    path.join(process.resourcesPath || '', 'output'),
                    path.join(process.cwd(), '..', 'output'),
                ]);
                // 复制到 output/（前端下载端点服务 output/，否则下载 404）
                const outName = `${docId}-v${version}.${ext}`;
                try {
                    const src = path.join(userDocsDir, docId, 'versions', `v${version}.${ext}`);
                    if (fs.existsSync(src)) {
                        fs.copyFileSync(src, path.join(outDir, outName));
                    }
                } catch (e) {
                    logger.warn('复制产物到 output 失败（下载将 404）:', (e as Error).message);
                }
                return {
                    reply: `已基于文档完成改写（当前 v${version}，可随时回滚）。`,
                    files: [{ name: outName, size: 40000 }],
                };
            }
            case 'doc_rollback': {
                const docId = action.params.doc_id;
                if (!docId) return { reply: '要回滚哪个文档？', files: [] };
                await rollbackDoc(docId, parseInt(action.params.version || '1', 10));
                return { reply: `已回滚到指定版本。`, files: [] };
            }
            case 'doc_remember': {
                await rememberFact(action.params.doc_id || 'unknown', action.params.fact || message);
                return { reply: '记住了。', files: [] };
            }
            case 'ppt_generate': {
                // 基于用户留存的模板文档生成（模板库 = 用户留存文档）
                const docId = action.params.doc_id;
                if (!docId) {
                    return { reply: '要基于哪份留存文档生成？先上传一份模板文档，或说"那个PPT"。', files: [] };
                }
                const brief = action.params.brief || message;
                const outDir = resolveDir([
                    path.join(process.cwd(), 'output'),
                    path.join(process.resourcesPath || '', 'output'),
                    path.join(process.cwd(), '..', 'output'),
                ]);
                const result = await buildPptFromTemplate(
                    docId, brief,
                    outDir,
                );
                const outName = result.outputPath.split(/[\\/]/).pop() || 'doc.pptx';
                return {
                    reply: `已基于留存文档生成：${outName}`,
                    files: [{ name: outName, size: 40000 }],
                };
            }
            case 'chat':
            default:
                return { reply: action.params.reply || '好的。', files: [] };
        }
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        logger.error('Tool execution failed:', msg);
        return { reply: `操作没成功：${msg}`, files: [] };
    }
}
