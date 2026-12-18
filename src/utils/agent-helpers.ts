/**
 * Agent 公共辅助函数
 * 提取自 ppt/docx/pdf/excel/file-search/file-manager 的重复逻辑
 */

/**
 * 从 LLM 响应文本中提取 JSON 字符串
 * 优先匹配 ```json 代码块，退而求其次匹配第一个 { 到最后一个 }
 */
export function extractJson(text: string): string | null {
    const jsonBlockMatch = text.match(/```json\s*([\s\S]*?)```/);
    if (jsonBlockMatch) return jsonBlockMatch[1].trim();

    const jsonStart = text.indexOf('{');
    const jsonEnd = text.lastIndexOf('}');
    if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
        return text.slice(jsonStart, jsonEnd + 1);
    }
    return null;
}

/**
 * 从用户消息中提取文件名
 * @param message 用户消息
 * @param extPattern 扩展名正则模式（如 'pptx?' 匹配 ppt/pptx）
 * @param ext 默认扩展名（如 'pptx'）
 * @param defaultName 未匹配时的默认文件名（可选）
 */
export function extractFilename(message: string, extPattern: string, ext: string, defaultName?: string): string | null {
    const match = message.match(new RegExp(`"([^"]+\\.${extPattern})"`, 'i'));
    if (match) return match[1];
    const match2 = message.match(/"([^"]+)"/);
    if (match2) return match2[1] + '.' + ext;
    return defaultName ?? null;
}

/**
 * 格式化文件大小
 */
export function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
