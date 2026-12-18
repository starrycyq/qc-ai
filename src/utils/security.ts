/**
 * 安全工具模块 - 本地桌面应用版本
 * 路径验证、输入清理、危险代码检测
 */

import path from 'path';
import { PathValidationResult } from '../types/index';

/**
 * 统一的危险代码模式列表 (与 executor.ts 共享)
 */
export const DANGEROUS_PATTERNS = [
    { pattern: /eval\s*\(/i, name: 'eval()' },
    { pattern: /new\s+Function\s*\(/i, name: 'Function constructor' },
    { pattern: /require\s*\(\s*['"]child_process['"]\s*\)/i, name: 'child_process' },
    { pattern: /require\s*\(\s*['"]fs['"]\s*\)\s*\.\s*unlink/i, name: 'file deletion' },
    { pattern: /require\s*\(\s*['"]vm['"]\s*\)/i, name: 'vm module' },
    { pattern: /require\s*\(\s*['"]vm2['"]\s*\)/i, name: 'vm2 module' },
    { pattern: /require\s*\(\s*['"]cluster['"]\s*\)/i, name: 'cluster module' },
    { pattern: /require\s*\(\s*['"]worker_threads['"]\s*\)/i, name: 'worker_threads module' },
    { pattern: /process\.exit/i, name: 'process.exit' },
    { pattern: /process\.binding/i, name: 'process.binding' },
    { pattern: /process\.dlopen/i, name: 'process.dlopen' },
    { pattern: /global\./i, name: 'global object access' },
    { pattern: /globalThis\./i, name: 'globalThis access' },
    { pattern: /import\s*\(/i, name: 'dynamic import' },
    { pattern: /__proto__/i, name: 'prototype pollution' },
    { pattern: /constructor\s*\(\s*\)/i, name: 'constructor access' },
];

/**
 * 验证文件路径，防止目录遍历攻击
 */
export function validateFilePath(filename: string, baseDir: string): PathValidationResult {
    // 允许中文、字母、数字、点、下划线、连字符、空格
    const sanitized = filename.replace(/[<>:"|?*\x00-\x1f]/g, '');

    if (!sanitized) {
        return { valid: false, error: 'Invalid filename' };
    }

    // 检查路径遍历（清理前先检查）
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
        // 允许在文件名中使用斜杠的情况（子目录），但要验证最终路径
    }

    const fullPath = path.resolve(baseDir, sanitized);
    const resolvedBase = path.resolve(baseDir);
    const relative = path.relative(resolvedBase, fullPath);

    if (relative.startsWith('..') || path.isAbsolute(relative)) {
        return { valid: false, error: 'Access denied: path traversal detected' };
    }

    return { valid: true, path: fullPath, basename: sanitized };
}

/**
 * 允许的扩展名
 */
export const ALLOWED_EXTENSIONS = {
    SPREADSHEET: ['.xlsx', '.xls', '.csv'] as const,
    PRESENTATION: ['.pptx', '.ppt'] as const,
    DOCUMENT: ['.pdf', '.docx', '.txt', '.json'] as const,
    IMAGE: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'] as const,
    ARCHIVE: ['.zip'] as const,
    ALL: ['.xlsx', '.xls', '.pptx', '.ppt', '.pdf', '.docx', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.zip', '.csv', '.txt', '.json'] as const,
};

/**
 * 验证是否为有效的文件扩展名
 */
export function isValidExtension(ext: string): boolean {
    return ALLOWED_EXTENSIONS.ALL.includes(ext as typeof ALLOWED_EXTENSIONS.ALL[number]);
}

/**
 * 敏感数据脱敏（用于日志）
 */
export function maskSensitiveData(data: Record<string, unknown>): Record<string, unknown> {
    const sensitiveKeys = ['apiKey', 'password', 'token', 'secret', 'key', 'auth'];
    const masked: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(data)) {
        const lowerKey = key.toLowerCase();
        if (sensitiveKeys.some(sk => lowerKey.includes(sk))) {
            if (typeof value === 'string' && value.length > 8) {
                masked[key] = value.slice(0, 4) + '****' + value.slice(-4);
            } else {
                masked[key] = '****';
            }
        } else if (typeof value === 'object' && value !== null) {
            masked[key] = maskSensitiveData(value as Record<string, unknown>);
        } else {
            masked[key] = value;
        }
    }

    return masked;
}
