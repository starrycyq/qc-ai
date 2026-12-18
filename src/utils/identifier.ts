/**
 * 标识符系统 v3.0
 * 核心控制指令解析器 - 不是给 AI 的标签，而是系统的控制指令
 */

// ===== 类型定义 =====

export type CodeBlockType = 'backend' | 'frontend' | 'patch' | 'unknown';
export type IntentAction = 'chat' | 'create_file' | 'modify_file' | 'analyze' | 'search' | 'combine' | 'manage_files';
export type AgentType = 'chat' | 'excel' | 'ppt' | 'pdf' | 'docx' | 'data' | 'image' | 'code' | 'file_manager' | 'file_search' | 'doc_rewrite';

export interface ParsedCodeBlock {
    type: CodeBlockType;
    code: string;
    identifier: string;
    startIndex: number;
    endIndex: number;
}

export interface ParsedIntent {
    action: IntentAction;
    format?: string;
    confidence: number;
    params: Record<string, string>;
    startIndex: number;
    endIndex: number;
}

export interface ParsedContext {
    memory?: string;
    files: Array<{ name: string; path?: string; size?: string }>;
    preferences: Record<string, string>;
    startIndex: number;
    endIndex: number;
}

export interface ParsedExecute {
    agent: AgentType;
    timeout: number;
    codeBlock?: ParsedCodeBlock;
    startIndex: number;
    endIndex: number;
}

export interface ParsedResult {
    status: 'success' | 'error' | 'partial';
    duration?: string;
    files: Array<{ name: string; size?: string }>;
    summary?: string;
    error?: string;
    startIndex: number;
    endIndex: number;
}

export interface ParsedArchive {
    taskSummary: string;
    filesCreated: string[];
    userFeedback?: string;
    memoryUpdate?: Record<string, string>;
    startIndex: number;
    endIndex: number;
}

export interface ParseResult {
    text: string;
    codeBlocks: ParsedCodeBlock[];
    intent?: ParsedIntent;
    context?: ParsedContext;
    execute?: ParsedExecute;
    results: ParsedResult[];
    archives: ParsedArchive[];
    hasExecutableCode: boolean;
    stopReason?: CodeBlockType;
}

// ===== 标识符正则模式 =====

const PATTERNS = {
    // 可执行代码块
    backend: /<backend>([\s\S]*?)<\/backend>/gi,
    frontend: /<frontend>([\s\S]*?)<\/frontend>/gi,
    patch: /<patch>([\s\S]*?)<\/patch>/gi,

    // 意图标识符 (支持自闭合标签)
    intent: /<intent\s+action=["'](\w+)["'](?:\s+format=["'](\w+)["'])?(?:\s+confidence=["']([\d.]+)["'])?\s*(?:>([\s\S]*?)<\/intent>|\/>)/gi,

    // 上下文标识符
    context: /<context>([\s\S]*?)<\/context>/gi,

    // 执行指令
    execute: /<execute\s+agent=["'](\w+)["'](?:\s+timeout=["'](\d+)["'])?\s*>([\s\S]*?)<\/execute>/gi,

    // 结果标识符
    result: /<result\s+status=["'](\w+)["'](?:\s+duration=["']([^"']+)["'])?\s*>([\s\S]*?)<\/result>/gi,

    // 归档标识符
    archive: /<archive>([\s\S]*?)<\/archive>/gi,

};

// ===== 解析函数 =====

/**
 * 解析所有标识符
 */
export function parseIdentifiers(text: string): ParseResult {
    const result: ParseResult = {
        text,
        codeBlocks: [],
        results: [],
        archives: [],
        hasExecutableCode: false,
    };

    // 解析代码块
    for (const [type, pattern] of Object.entries({ backend: PATTERNS.backend, frontend: PATTERNS.frontend, patch: PATTERNS.patch })) {
        const regex = new RegExp(pattern.source, pattern.flags);
        let match;
        while ((match = regex.exec(text)) !== null) {
            result.codeBlocks.push({
                type: type as CodeBlockType,
                code: match[1].trim(),
                identifier: type,
                startIndex: match.index,
                endIndex: match.index + match[0].length,
            });
            result.hasExecutableCode = true;
        }
    }

    // 按优先级排序
    const priority: Record<string, number> = { backend: 3, frontend: 2, patch: 1 };
    result.codeBlocks.sort((a, b) => (priority[b.type] || 0) - (priority[a.type] || 0));
    if (result.codeBlocks.length > 0) {
        result.stopReason = result.codeBlocks[0].type;
    }

    // 解析意图 (使用 exec 而不是 match，因为 g 标志)
    const intentRegex = new RegExp(PATTERNS.intent.source, 'i');
    const intentMatch = intentRegex.exec(text);
    if (intentMatch) {
        const paramsStr = intentMatch[4] || '';
        const params: Record<string, string> = {};
        const paramRegex = /<(\w+)>(.*?)<\/\1>/g;
        let paramMatch;
        while ((paramMatch = paramRegex.exec(paramsStr)) !== null) {
            params[paramMatch[1]] = paramMatch[2].trim();
        }
        result.intent = {
            action: intentMatch[1] as IntentAction,
            format: intentMatch[2] || undefined,
            confidence: parseFloat(intentMatch[3] || '0.8'),
            params,
            startIndex: intentMatch.index,
            endIndex: intentMatch.index + intentMatch[0].length,
        };
    }

    // 解析上下文 (使用 exec)
    const contextRegex = new RegExp(PATTERNS.context.source, 'i');
    const contextMatch = contextRegex.exec(text);
    if (contextMatch) {
        const content = contextMatch[1];
        const memoryMatch = content.match(/<memory>(.*?)<\/memory>/s);
        const fileMatches = [...content.matchAll(/<file\s+([^>]+)\/>/g)];
        const prefMatches = [...content.matchAll(/<pref\s+key=["']([^"']+)["']\s+value=["']([^"']+)["']\s*\/>/g)];

        result.context = {
            memory: memoryMatch?.[1]?.trim(),
            files: fileMatches.map(m => {
                const attrs: Record<string, string> = {};
                m[1].replace(/(\w+)=["']([^"']+)["']/g, (_, k, v) => { attrs[k] = v; return ''; });
                return { name: attrs.name || '', path: attrs.path, size: attrs.size };
            }),
            preferences: Object.fromEntries(prefMatches.map(m => [m[1], m[2]])),
            startIndex: contextMatch.index,
            endIndex: contextMatch.index + contextMatch[0].length,
        };
    }

    // 解析执行指令 (使用 exec)
    const executeRegex = new RegExp(PATTERNS.execute.source, 'i');
    const executeMatch = executeRegex.exec(text);
    if (executeMatch) {
        const codeContent = executeMatch[3];
        const backendRegex = /<backend>([\s\S]*?)<\/backend>/i;
        const backendMatch = backendRegex.exec(codeContent);
        const fallbackMatch = !backendMatch ? codeContent.match(/<([\w]+)>([\s\S]*?)<\/\1>/) : null;
        const codeBlockMatch = backendMatch || fallbackMatch;
        let codeBlock: ParsedCodeBlock | undefined;
        if (codeBlockMatch) {
            const code = backendMatch ? backendMatch[1].trim() : (fallbackMatch?.[2] || '').trim();
            codeBlock = {
                type: 'backend',
                code,
                identifier: 'backend',
                startIndex: 0,
                endIndex: 0,
            };
        }
        result.execute = {
            agent: executeMatch[1] as AgentType,
            timeout: parseInt(executeMatch[2] || '30000'),
            codeBlock,
            startIndex: executeMatch.index,
            endIndex: executeMatch.index + executeMatch[0].length,
        };
    }

    // 解析结果
    const resultRegex = new RegExp(PATTERNS.result.source, PATTERNS.result.flags);
    let resultMatch;
    while ((resultMatch = resultRegex.exec(text)) !== null) {
        const content = resultMatch[3];
        const fileMatches = [...content.matchAll(/<file\s+name=["']([^"']+)["'](?:\s+size=["']([^"']+)["'])?\s*\/>/g)];
        const summaryMatch = content.match(/<summary>(.*?)<\/summary>/s);
        const errorMatch = content.match(/<error>(.*?)<\/error>/s);

        result.results.push({
            status: resultMatch[1] as 'success' | 'error' | 'partial',
            duration: resultMatch[2] || undefined,
            files: fileMatches.map(m => ({ name: m[1], size: m[2] })),
            summary: summaryMatch?.[1]?.trim(),
            error: errorMatch?.[1]?.trim(),
            startIndex: resultMatch.index!,
            endIndex: resultMatch.index! + resultMatch[0].length,
        });
    }

    // 解析归档 (使用 exec)
    const archiveRegex = new RegExp(PATTERNS.archive.source, PATTERNS.archive.flags);
    let archiveMatch;
    while ((archiveMatch = archiveRegex.exec(text)) !== null) {
        const content = archiveMatch[1];
        const summaryMatch = content.match(/<task_summary>(.*?)<\/task_summary>/s);
        const filesMatch = content.match(/<files_created>(.*?)<\/files_created>/s);
        const feedbackMatch = content.match(/<user_feedback>(.*?)<\/user_feedback>/s);
        const memUpdateMatch = content.match(/<memory_update>([\s\S]*?)<\/memory_update>/s);

        const filesCreated = filesMatch?.[1]?.match(/["']([^"']+)["']/g)?.map(f => f.replace(/["']/g, '')) || [];
        const memoryUpdate: Record<string, string> = {};
        if (memUpdateMatch) {
            const addMatches = [...memUpdateMatch[1].matchAll(/<add_fact\s+key=["']([^"']+)["']\s+value=["']([^"']+)["']\s*\/>/g)];
            addMatches.forEach(m => { memoryUpdate[m[1]] = m[2]; });
        }

        result.archives.push({
            taskSummary: summaryMatch?.[1]?.trim() || '',
            filesCreated,
            userFeedback: feedbackMatch?.[1]?.trim(),
            memoryUpdate,
            startIndex: archiveMatch.index,
            endIndex: archiveMatch.index + archiveMatch[0].length,
        });
    }

    return result;
}

/**

 * XML 转义：转义 < > & " '，防止 XML 注入
 */
export function xmlEscape(str: string): string {
    return String(str).replace(/[<>&"']/g, c => {
        switch (c) {
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '&': return '&amp;';
            case '"': return '&quot;';
            default: return '&#39;';
        }
    });
}

/**
 * 构建意图标识符
 */
export function buildIntent(action: IntentAction, params: Record<string, string>, format?: string, confidence?: number): string {
    const attrs = `action="${action}"${format ? ` format="${xmlEscape(format)}"` : ''}${confidence ? ` confidence="${confidence}"` : ''}`;
    let paramsXml = '';
    if (Object.keys(params).length > 0) {
        paramsXml = '\n  <params>';
        for (const [key, value] of Object.entries(params)) {
            paramsXml += `\n    <${key}>${xmlEscape(value)}</${key}>`;
        }
        paramsXml += '\n  </params>';
    }
    return `<intent ${attrs}>${paramsXml}</intent>`;
}

/**
 * 构建上下文标识符
 */
export function buildContext(memory?: string, files?: Array<{ name: string; path?: string }>, preferences?: Record<string, string>): string {
    let xml = '<context>';
    if (memory) xml += `\n  <memory>${xmlEscape(memory)}</memory>`;
    if (files && files.length > 0) {
        xml += '\n  <files>';
        files.forEach(f => {
            xml += `\n    <file name="${xmlEscape(f.name)}"${f.path ? ` path="${xmlEscape(f.path)}"` : ''} />`;
        });
        xml += '\n  </files>';
    }
    if (preferences && Object.keys(preferences).length > 0) {
        xml += '\n  <preferences>';
        for (const [key, value] of Object.entries(preferences)) {
            xml += `\n    <pref key="${xmlEscape(key)}" value="${xmlEscape(value)}" />`;
        }
        xml += '\n  </preferences>';
    }
    xml += '\n</context>';
    return xml;
}

/**
 * 构建结果标识符
 */
export function buildResult(status: 'success' | 'error', files?: Array<{ name: string; size?: string }>, summary?: string, error?: string): string {
    let xml = `<result status="${status}">`;
    if (summary) xml += `\n  <summary>${xmlEscape(summary)}</summary>`;
    if (files && files.length > 0) {
        xml += '\n  <files>';
        files.forEach(f => { xml += `\n    <file name="${xmlEscape(f.name)}"${f.size ? ` size="${f.size}"` : ''} />`; });
        xml += '\n  </files>';
    }
    if (error) xml += `\n  <error>${xmlEscape(error)}</error>`;
    xml += '\n</result>';
    return xml;
}
