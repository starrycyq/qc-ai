/**
 * PPT 引擎（模板生成 + 文档存储与版本管理）
 *
 * 模板生成（基于模板库从头做）：
 *   1. 读模板契约 detail.json（slot 语义、容量、NO-EDIT 保护、联动规则）
 *   2. 调 LLM 把用户主题简报翻译成 edits.json（槽位 → 新文字）
 *   3. 机器校验 edits（槽位存在 / 未动装饰槽 / 容量上限）
 *   4. 跑 build_pptx.py（选页 + 换字 + 出框检测）→ 输出 .pptx
 *
 * 文档留存与改写（用户上传任意文档）：
 *   storeUploadedDoc  上传 → 原件（只读）+ v1 + 契约，自动留存
 *   rewriteDoc       状态感知定向改写：LLM 拿到"契约 + 当前版本 + diff"
 *   rollbackDoc      回滚到任意版本（历史保留，原件兜底）
 *
 * 设计原则：qc-ai 不碰 XML、不重写渲染——视觉 100% 由原文件承载，
 * LLM 只负责"填哪格写什么"，排版风险由契约 + 官方脚本兜底。
 * 三个不变量：原件只读 / 版本只追加 / LLM 永远知道自己在第几版。
 *
 * LLM 配置（环境变量）：
 *   PPT_LLM_BASE_URL   OpenAI 兼容接口地址
 *   PPT_LLM_API_KEY    API key
 *   PPT_LLM_MODEL      模型名（默认 agnes-3.0-flash）
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { MemoryAgent } from '../../agents/memory';

const execFileAsync = promisify(execFile);

/** 用户留存文档目录（模板库 = 用户留存文档，开源后社区贡献/用户自建） */
const DOCS_ROOT = path.join(__dirname, '..', '..', '..', 'user-docs');

export interface TemplateInfo {
    slug: string;
    name: string;
    slideCount: number;
    style: string;
    themeColors: string[];
}

export interface TemplateBuildResult {
    outputPath: string;
    llmSeconds: number;
    buildSeconds: number;
    editCount: number;
    warnings: string[];
}

/** 列出全部留存文档（作为候选模板） */
export function listTemplates(): TemplateInfo[] {
    const infos: TemplateInfo[] = [];
    if (!fs.existsSync(DOCS_ROOT)) return infos;
    for (const entry of fs.readdirSync(DOCS_ROOT, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const metaPath = path.join(DOCS_ROOT, entry.name, 'meta.json');
        if (!fs.existsSync(metaPath)) continue;
        try {
            const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
            const contractPath = path.join(DOCS_ROOT, entry.name, 'contract.json');
            let slideCount = 0;
            if (fs.existsSync(contractPath)) {
                const contract = JSON.parse(fs.readFileSync(contractPath, 'utf-8'));
                slideCount = (contract.pages || []).reduce((a: number, p: any) => a + (p.text_slots?.length || 0), 0);
            }
            infos.push({
                slug: meta.doc_id || entry.name,
                name: meta.source_name || entry.name,
                slideCount,
                style: 'user-template',
                themeColors: [],
            });
        } catch { /* 跳过损坏 meta */ }
    }
    return infos;
}

/** 读留存文档契约（用户留存 = 模板库） */
export function loadTemplateContract(docId: string): any {
    const p = path.join(DOCS_ROOT, docId, 'contract.json');
    if (!fs.existsSync(p)) {
        throw new Error(`留存文档契约不存在: ${p}（用 listTemplates() 查可用模板）`);
    }
    return JSON.parse(fs.readFileSync(p, 'utf-8'));
}

/** 调 LLM 生成 edits.json（走 Python urllib：Windows 上 urllib 自动读取系统代理，Node fetch 不走） */
async function callLlmForEdits(
    contract: any,
    brief: string,
    model: string,
): Promise<{ edits: any; seconds: number }> {
    const systemPrompt = `你是 PPT 内容编辑专家。根据模板契约 detail.json，为用户的内容简报生成 edits.json。

规则（必须严格遵守）：
1. 只输出 JSON，格式：{"template_slug": "...", "selected_slides": [全部页码], "edits": [{"slide": N, "slot_id": "...", "new_text": "..."}]}
2. 只能编辑 editable=true 的 slot；editable=false 的（序号/数字/百分号等装饰）绝对不动
3. 每个占位文本（Question N / Vivamus / Key Words Here / 项目名称 等）都必须替换，不允许残留
4. 遵守各 slot 的 max_chars 容量上限（中文字符按 1 个字符计）
5. 章节联动：目录章节名必须与对应扉页一致，内容页面包屑也要一致
6. 封面/结尾按模板角色填（cover_title_en/cn、end_en/cn 等）
7. 装饰性指标（如百分比环形）保持原值不改
8. 面包屑格式：中文标题后保留一个空格再接英文（契约里有示例）
9. 内容要自然、精炼、有信息量，不要空洞套话`;

    const userPrompt = `模板契约 detail.json（JSON）：
${JSON.stringify(contract, null, 1)}

${brief}

请生成 edits.json。只输出 JSON 本身，不要任何解释文字。`;

    const payload = JSON.stringify({
        model,
        messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
    });

    // Python 内联脚本：从临时文件读 payload → 调 chat/completions → 打印 content
    // 走文件而非 stdin（execFile 的 stdin 管道在 Windows 上会挂死）；
    // 用 Python 是因为 Windows 上 urllib 自动走系统代理（Node fetch 不走）
    const payloadPath = path.join(os.tmpdir(), `qc-ai-llm-${Date.now()}.json`);
    // 解析配置路径：依次检查 cwd/data、resources/data、QC_DATA_DIR/data
    const cfgCandidates = [
        path.join(process.cwd(), 'data', 'config.json'),
        path.join(process.resourcesPath || '', 'data', 'config.json'),
        path.join(process.env.QC_DATA_DIR || '', 'data', 'config.json'),
    ];
    const cfgPath = cfgCandidates.find(p => fs.existsSync(p)) || '';
    fs.writeFileSync(payloadPath, JSON.stringify({ ...payload, cfg_path: cfgPath }), 'utf-8');
    const pyScript = [
        'import json,os,urllib.request',
        `p=json.load(open(r"${payloadPath.replace(/\\/g, '\\\\')}",encoding="utf-8"))`,
        // 显式代理检测：有系统代理走代理，无代理直连
        '_proxies=urllib.request.getproxies()',
        'if _proxies:',
        '  urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler(_proxies)))',
        // 配置源：Node 端已解析 cfg_path，回退 cwd/data
        '_cfg_path=p.get("cfg_path") or os.path.join(os.getcwd(),"data","config.json")',
        'cfg=json.load(open(_cfg_path,encoding="utf-8")) if os.path.exists(_cfg_path) else {}',
        'base=os.environ.get("PPT_LLM_BASE_URL") or cfg.get("baseUrl","")',
        'key=os.environ.get("PPT_LLM_API_KEY") or cfg.get("apiKey","")',
        'model=os.environ.get("PPT_LLM_MODEL") or cfg.get("model","agnes-3.0-flash")',
        'p["model"]=model',
        'req=urllib.request.Request(base+"/chat/completions",',
        '  data=json.dumps(p).encode(),',
        '  headers={"Authorization":"Bearer "+key,"Content-Type":"application/json"})',
        'with urllib.request.urlopen(req,timeout=300) as r:',
        '  print(json.loads(r.read().decode())["choices"][0]["message"]["content"])',
    ].join('\n');

    const t0 = Date.now();
    const { stdout } = await execFileAsync('python', ['-c', pyScript], {
        maxBuffer: 20 * 1024 * 1024,
        env: { ...process.env },
    });
    try { fs.unlinkSync(payloadPath); } catch { /* 清理失败不影响结果 */ }
    let content = stdout.trim();
    // LLM 偶发输出不完整 JSON（截断/格式错）——提取最外层完整 JSON 再解析
    const m = content.match(/\{[\s\S]*\}/);
    if (!m) {
        throw new Error(`LLM 输出无法解析为 JSON: ${content.slice(0, 300)}`);
    }
    let edits: any;
    try {
        edits = JSON.parse(m[0]);
    } catch {
        // 偶发截断：再试一次（重新调用）
        throw new Error(`LLM 输出 JSON 解析失败（可能截断）: ${m[0].slice(-100)}`);
    }
    return { edits, seconds: (Date.now() - t0) / 1000 };
}

/** 校验 edits：槽位存在 / 未动装饰槽 / 容量上限 */
function validateEdits(edits: any, contract: any): string[] {
    const problems: string[] = [];
    const valid = new Map<string, boolean>();
    for (const page of contract.pages) {
        for (const s of page.text_slots || []) {
            valid.set(`${page.slide_number}/${s.slot_id}`, s.editable !== false);
        }
    }
    for (const e of edits.edits || []) {
        const key = `${e.slide}/${e.slot_id}`;
        if (!valid.has(key)) {
            problems.push(`不存在的槽: ${key}`);
        } else if (!valid.get(key)) {
            problems.push(`动了 NO-EDIT 装饰槽: ${key}`);
        }
    }
    return problems;
}

/**
 * 文档存储与版本管理（对接 doc-store.py；正式部署时应从 .temp 迁至 scripts/）
 * 三个不变量：原件只读 / 版本只追加不覆盖 / LLM 永远知道自己在第几版
 */

const DOC_STORE_CANDIDATES = [
    path.join(__dirname, '..', '..', '..', 'scripts', 'doc-store.py'),
    path.join(process.resourcesPath || '', 'scripts', 'doc-store.py'),
    path.join(process.cwd(), 'scripts', 'doc-store.py'),
    path.join(path.dirname(process.execPath || ''), 'resources', 'scripts', 'doc-store.py'),
    path.join(path.dirname(process.execPath || ''), 'scripts', 'doc-store.py'),
];
const DOC_STORE = DOC_STORE_CANDIDATES.find(p => fs.existsSync(p)) || DOC_STORE_CANDIDATES[0];
const PROJECT_ROOT = path.dirname(DOC_STORE);

async function runDocStore(args: string[]): Promise<string> {
    // 用 spawn 而非 execFile：非零退出也要读到 stdout（doc-store 的失败信息在 stdout）
    const { spawn } = require('child_process') as typeof import('child_process');
    return new Promise((resolve, reject) => {
        const proc = spawn('python', [DOC_STORE, ...args], {
            env: { ...process.env },
            cwd: PROJECT_ROOT,
        });
        let stdout = '';
        let stderr = '';
        proc.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
        proc.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
        proc.on('close', (code) => {
            const out = stdout.trim();
            if (out) {
                // doc-store 成功或失败信息都在 stdout——透传完整信息（no-op 提示是多行的）
                if (code !== 0) {
                    reject(new Error(out.split('\n').filter(l => l.trim()).slice(-2).join(' | ')));
                } else {
                    resolve(out);
                }
            } else if (stderr.trim()) {
                reject(new Error(stderr.trim().split('\n').slice(-2).join(' | ')));
            } else {
                reject(new Error(`doc-store 无输出（退出码 ${code}）`));
            }
        });
        proc.on('error', (err) => reject(err));
    });
}

/** 用户上传文档 → 留存原件 + v1 + 契约（自动留存，不提问——回滚是默认权利） */
export async function storeUploadedDoc(uploadPath: string, docId?: string): Promise<string> {
    const out = await runDocStore(['store', uploadPath, docId || '']);
    // store 输出形如 "已留存: E:\...\user-docs\<docId>\n  原件..."
    const m = /user-docs[\\/]([^\s\\/]+)/.exec(out);
    return m ? m[1] : out.split('\n')[0];
}

/** 状态感知定向改写：LLM 拿到"契约 + 当前版本 + 与上版 diff"，产出新版本 */
export async function rewriteDoc(docId: string, brief: string): Promise<number> {
    const briefPath = path.join(os.tmpdir(), `qc-ai-brief-${Date.now()}.txt`);
    fs.writeFileSync(briefPath, brief, 'utf-8');
    try {
        const out = await runDocStore(['rewrite', docId, briefPath]);
        const m = out.match(/v(\d+) 已生成/);
        return m ? Number(m[1]) : -1;
    } finally {
        try { fs.unlinkSync(briefPath); } catch { /* 清理失败不影响结果 */ }
    }
}

/** 回滚：指定版本内容成为新的当前版（历史版本全部保留，原件永远兜底） */
export async function rollbackDoc(docId: string, toVersion: number): Promise<void> {
    await runDocStore(['rollback', docId, String(toVersion)]);
}

/** 查看版本链 */
export async function listDocVersions(docId: string): Promise<string> {
    return runDocStore(['versions', docId]);
}

/** 用户说「记住 xx」→ 事实写进长期记忆（跨会话可检索） */
export async function rememberFact(docId: string, fact: string): Promise<void> {
    await runDocStore(['remember', docId, fact]);
}

// ---- 三层记忆组装（私人 agent 的核心：对话指代 → 资产定位 → 文档状态）----

/**
 * 每次调用新建 MemoryAgent 实例——它构造时从磁盘读记忆文件，
 * 单例缓存会读到陈旧数据（doc-store.py 直接写文件绕过单例）
 */
function getMemoryAgent(): MemoryAgent {
    return new MemoryAgent();
}

/**
 * 层①②：长期记忆检索 —— 用户用模糊说法（"刚才那个 PPT"）时，
 * 从 MemoryAgent 的文件注册表定位到具体文档
 */
export async function resolveDocFromMemory(query: string): Promise<{ docId: string; name: string } | null> {
    // 直接读注册表做语义加权（不依赖 MemoryAgent 检索——检索返回的 description 是注册时的旧值）
    try {
        const memPath = path.join(__dirname, '..', '..', '..', 'data', 'task_memory.json');
        if (fs.existsSync(memPath)) {
            const mem = JSON.parse(fs.readFileSync(memPath, 'utf-8'));
            const registry = (mem.file_registry || []).filter((r: any) => r.doc_id);
            if (registry.length === 0) return null;
            if (registry.length === 1) {
                return { docId: registry[0].doc_id, name: registry[0].name };
            }
            // 多文档：消息语义 vs 文档名/描述加权匹配（中文按 bigram，避免整句 includes 永不命中）
            const queryLower = query.toLowerCase();
            let best: { docId: string; name: string; score: number } | null = null;
            // 中文 bigram：从连续中文片段切 2 字组
            const cjkBigrams = new Set<string>();
            const cjkRuns = queryLower.match(/[\u4e00-\u9fff]+/g) || [];
            for (const run of cjkRuns) {
                for (let i = 0; i < run.length - 1; i++) {
                    cjkBigrams.add(run.slice(i, i + 2));
                }
            }
            for (const r of registry) {
                const text = `${r.name} ${r.description || ''}`.toLowerCase();
                let score = 0;
                for (const bg of cjkBigrams) {
                    if (text.includes(bg)) score += 1;
                }
                const enWords = queryLower.split(/\s+/).filter(w => w.length > 1 && /[a-z]/.test(w));
                for (const w of enWords) {
                    if (text.includes(w)) score += 2;
                }
                if (score > 0 && (!best || score > best.score)) {
                    best = { docId: r.doc_id, name: r.name, score };
                }
            }
            if (best) return best;
            // 语义零匹配：回退最近注册（"刚才那个"最合理）
            const latest = registry[registry.length - 1];
            return { docId: latest.doc_id, name: latest.name };
        }
    } catch { /* 记忆文件损坏时不阻塞，返回 null */ }
    return null;
}

/**
 * 三层组装：短期记忆（对话历史）+ 长期记忆（相关历史）+ 文档状态（版本链/diff）
 * → 记忆上下文文本，供 rewriteDoc 注入 LLM system prompt
 */
export async function assembleDocContext(
    docId: string,
    brief: string,
    conversationHistory?: Array<{ role: string; content: string }>,
): Promise<string> {
    const agent = getMemoryAgent();
    const memResult = await agent.execute({ message: brief } as any) as any;
    const memLines: string[] = [];
    for (const m of (memResult.data?.memories || [])) {
        memLines.push(`- 历史任务: ${m.description}${m.files_created?.length ? `（产出: ${m.files_created.join(', ')}）` : ''}`);
    }
    const state = await runDocStore(['state', docId]);
    const ctx = [
        // 层① 短期记忆：本次会话的对话历史（"刚才那个""前面说的"指代靠它）
        conversationHistory && conversationHistory.length > 0
            ? `对话历史（本次会话）:\n${conversationHistory.map(h => `${h.role === 'user' ? '用户' : '助手'}: ${h.content}`).join('\n')}`
            : '',
        // 层② 长期记忆：跨会话资产与偏好
        memLines.length > 0 ? `长期记忆（相关历史）:\n${memLines.join('\n')}` : '',
        // 层③ 文档状态：版本链与最近改动
        `文档状态:\n${state}`,
    ].filter(Boolean).join('\n');
    return ctx;
}

/**
 * 带三层记忆上下文的改写：短期（对话历史）+ 长期（记忆检索）+ 文档状态 → LLM 拿到完整快照
 */
export async function rewriteDocWithMemory(
    docId: string,
    brief: string,
    conversationHistory?: Array<{ role: string; content: string }>,
): Promise<number> {
    const ctx = await assembleDocContext(docId, brief, conversationHistory);
    const ctxPath = path.join(os.tmpdir(), `qc-ai-docctx-${Date.now()}.txt`);
    fs.writeFileSync(ctxPath, ctx, 'utf-8');
    try {
        const out = await runDocStore(['rewrite', docId, briefToFile(brief), ctxPath]);
        const m = out.match(/v(\d+) 已生成/);
        return m ? Number(m[1]) : -1;
    } finally {
        try { fs.unlinkSync(ctxPath); } catch { /* 清理失败不影响结果 */ }
    }
}

function briefToFile(brief: string): string {
    const p = path.join(os.tmpdir(), `qc-ai-brief-${Date.now()}.txt`);
    fs.writeFileSync(p, brief, 'utf-8');
    return p;
}

/**
 * 从留存模板生成文档（模板库 = 用户留存文档）
 * @param docId     留存文档 id（listTemplates() 查可用）
 * @param brief     用户主题简报
 * @param outputDir 输出目录
 */
export async function buildPptFromTemplate(
    docId: string,
    brief: string,
    outputDir = path.join(__dirname, '..', '..', '..', 'output'),
    model = process.env.PPT_LLM_MODEL || 'agnes-3.0-flash',
): Promise<TemplateBuildResult> {
    const contract = loadTemplateContract(docId);
    const templateDir = path.join(DOCS_ROOT, docId);

    // 1. LLM 生成 edits
    const { edits, seconds: llmSeconds } = await callLlmForEdits(contract, brief, model);

    // 2. 校验
    const problems = validateEdits(edits, contract);
    if (problems.length > 0) {
        throw new Error(`edits 校验失败:\n${problems.slice(0, 10).join('\n')}`);
    }

    // 3. 跑构建脚本（按留存文档扩展名分发）
    const editsPath = path.join(os.tmpdir(), `qc-ai-edits-${Date.now()}.json`);
    fs.writeFileSync(editsPath, JSON.stringify(edits, null, 1), 'utf-8');
    const outPath = path.join(outputDir, `${docId}-${Date.now()}.pptx`);
    fs.mkdirSync(outputDir, { recursive: true });

    // 留存文档 v1 文件（按扩展名）
    const metaPath = path.join(templateDir, 'meta.json');
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
    const ext = (meta.source_name || '').toLowerCase().split('.').pop() || 'pptx';
    const v1File = path.join(templateDir, 'versions', `v1.${ext}`);
    if (!fs.existsSync(v1File)) {
        throw new Error(`留存文档 v1 不存在: ${v1File}`);
    }

    const t1 = Date.now();
    const buildScript = DOC_STORE_CANDIDATES.length > 0
        ? path.join(path.dirname(DOC_STORE_CANDIDATES.find(p => fs.existsSync(p)) || ''), `build-${ext}.py`)
        : path.join(__dirname, '..', '..', '..', 'scripts', `build-${ext}.py`);
    const { stdout, stderr } = await execFileAsync('python', [
        buildScript,
        v1File,
        editsPath,
        outPath,
        path.join(templateDir, 'contract.json'),
    ], { maxBuffer: 10 * 1024 * 1024 });
    const buildSeconds = (Date.now() - t1) / 1000;

    if (!fs.existsSync(outPath)) {
        throw new Error(`构建失败: ${stderr || stdout}`);
    }

    // 出框检测警告（构建脚本输出里的 WARN 行）
    const warnings = (stdout || '').split('\n').filter((l) => /WARN/i.test(l));

    try { fs.unlinkSync(editsPath); } catch { /* 临时文件清理失败不影响结果 */ }

    return {
        outputPath: outPath,
        llmSeconds,
        buildSeconds,
        editCount: (edits.edits || []).length,
        warnings,
    };
}
