/**
 * 后端代码执行引擎 - 安全增强版
 * 支持顶层 await，限制只能使用特定模块
 * 包含超时控制、内存限制、危险模式检测、模块权限分级
 */

import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { logger } from './logger';
import { ExecutionResult, ProgressInfo, LogEntry } from '../types/index';
import { monitoringService } from './monitoring';
import { executionHistory, ExecutionHistoryItem } from './execution-history';
import { DANGEROUS_PATTERNS } from './security';
import { config } from '../config';
import { fixEncoding } from './encoding';

import pptxgenjs from 'pptxgenjs';
import ExcelJS from 'exceljs';
import { PDFDocument, rgb } from 'pdf-lib';
import _ from 'lodash';

const BUNDLED_MODULES: Record<string, unknown> = {
    'pptxgenjs': pptxgenjs,
    'exceljs': ExcelJS,
    'pdf-lib': { PDFDocument, rgb },
    'lodash': _,
};

const OUTPUT_DIR = path.join(process.cwd(), 'output');
const TEMP_DIR = path.join(process.cwd(), 'temp');

if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
}

const progressCallbacks = new Map<string, ((progress: ProgressInfo) => void) | null>();

export function setProgressCallback(executionId: string, callback: ((progress: ProgressInfo) => void) | null): void {
    if (callback) {
        progressCallbacks.set(executionId, callback);
    } else {
        progressCallbacks.delete(executionId);
    }
}

function reportProgress(executionId: string, step: number, total: number, message: string): void {
    const callback = progressCallbacks.get(executionId);
    if (callback) {
        callback({ step, total, message, percent: Math.round((step / total) * 100) });
    }
}

function createConsoleProxy(logs: LogEntry[]) {
    return {
        log: (...args: unknown[]) => {
            const msg = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
            logs.push({ type: 'log', message: msg, timestamp: new Date().toISOString() });
        },
        error: (...args: unknown[]) => {
            const msg = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
            logs.push({ type: 'error', message: msg, timestamp: new Date().toISOString() });
        },
        warn: (...args: unknown[]) => {
            const msg = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
            logs.push({ type: 'warn', message: msg, timestamp: new Date().toISOString() });
        },
    };
}

const ALLOWED_MODULES = [
    'exceljs',
    'pptxgenjs',
    'pdf-lib',
    'sharp',
    'archiver',
    'fs',
    'path',
    'axios',
    'node-fetch',
    'dayjs',
    'lodash',
    'cheerio',
    'uuid',
    'crypto',
];

const MODULE_PERMISSIONS = {
    safe: ['dayjs', 'lodash', 'uuid', 'crypto', 'cheerio'],
    filesystem: ['fs', 'path'],
    network: ['axios', 'node-fetch'],
    document: ['exceljs', 'pptxgenjs', 'pdf-lib', 'sharp'],
    archive: ['archiver'],
};

const ALLOWED_PATHS = [OUTPUT_DIR, TEMP_DIR];

const EXECUTION_CONFIG = {
    TIMEOUT_MS: config.execution.timeoutMs,
    MAX_MEMORY_MB: config.execution.maxMemoryMb,
    MAX_CODE_LENGTH: config.execution.maxCodeLength,
};

export function validateFilePath(filePath: string): boolean {
    try {
        const resolved = path.resolve(filePath);
        return ALLOWED_PATHS.some(allowed => resolved.startsWith(allowed));
    } catch {
        return false;
    }
}

function checkModulePermission(moduleName: string, code: string): { allowed: boolean; reason?: string } {
    if (!ALLOWED_MODULES.includes(moduleName)) {
        return {
            allowed: false,
            reason: `模块 "${moduleName}" 不在白名单中`
        };
    }

    if (MODULE_PERMISSIONS.filesystem.includes(moduleName)) {
        const dangerousFsOps = [
            { pattern: /\.unlink\s*\(/i, name: 'unlink (删除文件)' },
            { pattern: /\.rmdir\s*\(/i, name: 'rmdir (删除目录)' },
            { pattern: /\.rm\s*\(/i, name: 'rm (删除文件/目录)' },
            { pattern: /\.chmod\s*\(/i, name: 'chmod (修改权限)' },
            { pattern: /\.chown\s*\(/i, name: 'chown (修改所有者)' },
        ];

        for (const { pattern, name } of dangerousFsOps) {
            if (pattern.test(code)) {
                return {
                    allowed: false,
                    reason: `文件系统操作 "${name}" 被禁止`
                };
            }
        }
    }

    return { allowed: true };
}

function checkMemoryUsage(initialMemory: number, maxMemoryMB: number): boolean {
    const currentMemory = process.memoryUsage().heapUsed;
    const memoryMB = (currentMemory - initialMemory) / 1024 / 1024;
    return memoryMB <= maxMemoryMB;
}

interface ExecutionContext {
    executionId: string;
    startTime: number;
    initialMemory: number;
    logs: LogEntry[];
    timeoutId?: ReturnType<typeof setTimeout>;
    memoryCheckInterval?: ReturnType<typeof setInterval>;
}

function cleanupExecution(context: ExecutionContext) {
    if (context.timeoutId) {
        clearTimeout(context.timeoutId);
    }
    if (context.memoryCheckInterval) {
        clearInterval(context.memoryCheckInterval);
    }
}

export async function executeBackendCode(code: string, language = 'javascript', externalExecutionId?: string): Promise<ExecutionResult> {
    const startTime = Date.now();
    const executionId = externalExecutionId || `exec_${crypto.randomUUID()}`;
    const initialMemory = process.memoryUsage().heapUsed;
    const logs: LogEntry[] = [];

    logger.info('Starting code execution', { executionId, language, codeLength: code.length });

    if (code.length > EXECUTION_CONFIG.MAX_CODE_LENGTH) {
        return {
            success: false,
            error: `代码长度超过限制 (最大 ${EXECUTION_CONFIG.MAX_CODE_LENGTH / 1024}KB)`,
            executionId,
            duration: 0,
            logs: [],
        };
    }

    for (const { pattern, name } of DANGEROUS_PATTERNS) {
        if (pattern.test(code)) {
            logger.warn('Dangerous pattern detected', { executionId, pattern: name });
            monitoringService.recordSecurityViolation();
            monitoringService.recordExecution(false, 0, new Error(`Dangerous pattern: ${name}`));
            return {
                success: false,
                error: `代码包含危险操作: ${name}`,
                executionId,
                duration: 0,
                logs: [],
            };
        }
    }

    const usedModules = new Set<string>();
    const modulePattern = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    let match;
    while ((match = modulePattern.exec(code)) !== null) {
        usedModules.add(match[1]);
    }

    for (const moduleName of usedModules) {
        const permission = checkModulePermission(moduleName, code);
        if (!permission.allowed) {
            logger.warn('Module permission denied', {
                executionId,
                module: moduleName,
                reason: permission.reason
            });
            monitoringService.recordSecurityViolation();
            monitoringService.recordExecution(false, 0, new Error(permission.reason || `Module ${moduleName} not allowed`));
            return {
                success: false,
                error: permission.reason || `模块 "${moduleName}" 权限不足`,
                executionId,
                duration: 0,
                logs: [],
            };
        }
    }

    if (language === 'python' || language === 'shell') {
        return {
            success: false,
            error: `${language} execution not supported in this version`,
            executionId,
            duration: Date.now() - startTime,
            logs: [],
        };
    }

    return new Promise<ExecutionResult>((resolve) => {
        const context: ExecutionContext = {
            executionId,
            startTime,
            initialMemory,
            logs,
        };

        context.timeoutId = setTimeout(() => {
            cleanupExecution(context);

            logger.warn('Execution timeout', { executionId });
            monitoringService.recordTimeout();
            monitoringService.recordExecution(false, EXECUTION_CONFIG.TIMEOUT_MS, new Error('Execution timeout'));
            resolve({
                success: false,
                error: `代码执行超时 (最大 ${EXECUTION_CONFIG.TIMEOUT_MS / 1000} 秒)`,
                executionId,
                duration: Date.now() - startTime,
                logs,
            });
        }, EXECUTION_CONFIG.TIMEOUT_MS);

        context.memoryCheckInterval = setInterval(() => {
            if (!checkMemoryUsage(initialMemory, EXECUTION_CONFIG.MAX_MEMORY_MB)) {
                cleanupExecution(context);

                logger.warn('Memory limit exceeded', { executionId });
                monitoringService.recordMemoryLimit();
                monitoringService.recordExecution(false, Date.now() - startTime, new Error('Memory limit exceeded'));
                resolve({
                    success: false,
                    error: `内存使用超过限制 (${EXECUTION_CONFIG.MAX_MEMORY_MB}MB)`,
                    executionId,
                    duration: Date.now() - startTime,
                    logs,
                });
            }
        }, 1000);

        executeCodeInternal(code, logs, executionId)
            .then(async (result) => {
                cleanupExecution(context);

                const duration = Date.now() - startTime;
                logger.info('Code execution completed', { executionId, duration });
                monitoringService.recordExecution(true, duration);

                let files = await scanOutputDir();

                const historyItem: ExecutionHistoryItem = {
                    id: `hist_${crypto.randomUUID()}`,
                    timestamp: new Date(),
                    code,
                    language,
                    success: true,
                    result,
                    duration,
                    files,
                    executionId,
                };
                executionHistory.addExecution(historyItem);

                resolve({
                    success: true,
                    result,
                    logs,
                    files,
                    executionId,
                    duration,
                });
            })
            .catch((error) => {
                cleanupExecution(context);

                const duration = Date.now() - startTime;
                const errorMessage = error instanceof Error ? error.message : String(error);
                logger.error('Code execution failed', { executionId, error: errorMessage });
                monitoringService.recordExecution(false, duration, error instanceof Error ? error : new Error(errorMessage));

                const historyItem: ExecutionHistoryItem = {
                    id: `hist_${crypto.randomUUID()}`,
                    timestamp: new Date(),
                    code,
                    language,
                    success: false,
                    error: errorMessage,
                    duration,
                    executionId,
                };
                executionHistory.addExecution(historyItem);

                resolve({
                    success: false,
                    error: errorMessage,
                    stack: error instanceof Error ? error.stack : undefined,
                    executionId,
                    duration,
                    logs,
                });
            });
    });
}

async function scanOutputDir(): Promise<Array<{ name: string; path: string; size: number; type: string }>> {
    let files: Array<{ name: string; path: string; size: number; type: string }> = [];
    try {
        const dirExists = await fsp.stat(OUTPUT_DIR).then(() => true).catch(() => false);
        if (dirExists) {
            const names = await fsp.readdir(OUTPUT_DIR);
            const stats = await Promise.all(
                names.map(async (f) => {
                    const fullPath = path.join(OUTPUT_DIR, f);
                    try {
                        const stat = await fsp.stat(fullPath);
                        return {
                            name: fixEncoding(f),
                            path: fullPath,
                            size: stat.size,
                            type: path.extname(f).slice(1),
                        };
                    } catch {
                        return null;
                    }
                })
            );
            files = stats.filter((s): s is NonNullable<typeof s> => s !== null);
        }
    } catch {
        // 文件枚举失败不影响执行结果
    }
    return files;
}

let executionChain: Promise<unknown> = Promise.resolve();

async function executeCodeInternal(code: string, logs: LogEntry[], executionId: string): Promise<unknown> {
    const run = executionChain.then(() => executeCodeInternalUnsafe(code, logs, executionId));
    executionChain = run.catch(() => undefined);
    return run;
}

async function executeCodeInternalUnsafe(code: string, logs: LogEntry[], executionId: string): Promise<unknown> {
    reportProgress(executionId, 1, 3, 'Creating sandbox...');

    const originalCwd = process.cwd();
    try {
        process.chdir(OUTPUT_DIR);
    } catch {
        // 某些环境可能不支持 chdir
    }

    function restoreCwd() {
        try {
            if (process.cwd() !== originalCwd) {
                process.chdir(originalCwd);
            }
        } catch {
            // 忽略恢复失败
        }
    }

    const sandbox: Record<string, unknown> = {
        console: createConsoleProxy(logs),
        Buffer,
        Date,
        Math,
        JSON,
        Object,
        Array,
        String,
        Number,
        Boolean,
        Promise,
        Error,
        RegExp,
        Map,
        Set,
        ArrayBuffer,
        Uint8Array,
        Int8Array,
        Uint16Array,
        Int16Array,
        Uint32Array,
        Int32Array,
        Float32Array,
        Float64Array,
        setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
        clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
        setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
        clearInterval: (id: ReturnType<typeof setInterval>) => clearInterval(id),
        require: (moduleName: string) => {
            const permission = checkModulePermission(moduleName, code);
            if (!permission.allowed) {
                throw new Error(permission.reason || `模块 "${moduleName}" 不被允许`);
            }

            if (BUNDLED_MODULES[moduleName]) {
                return BUNDLED_MODULES[moduleName];
            }

            const moduleExports = require(moduleName);

            if (moduleName === 'fs') {
                const DANGEROUS_OPS = ['unlink', 'unlinkSync', 'rmdir', 'rmdirSync', 'rm', 'rmSync', 'chmod', 'chmodSync', 'chown', 'chownSync'];
                const WRITE_OPS = new Set([
                    'writeFile', 'writeFileSync', 'copyFile', 'copyFileSync',
                    'mkdir', 'mkdirSync', 'rename', 'renameSync',
                    'appendFile', 'appendFileSync', 'truncate', 'truncateSync',
                    'symlink', 'symlinkSync', 'createWriteStream',
                    'open', 'openSync',
                ]);
                const isPathAllowed = (p: string): boolean => {
                    const resolved = path.resolve(p);
                    return ALLOWED_PATHS.some(allowed => resolved === allowed || resolved.startsWith(allowed + path.sep));
                };
                const wrapWrite = (original: (...a: unknown[]) => unknown, propStr: string) =>
                    function (this: unknown, ...args: unknown[]) {
                        const targetPath = args[0];
                        if (typeof targetPath === 'string') {
                            const isWriteMode = propStr === 'open' || propStr === 'openSync'
                                ? typeof args[1] === 'string' && /[wax+]/.test(args[1] as string)
                                : true;
                            if (isWriteMode && !isPathAllowed(targetPath)) {
                                throw new Error(`文件写入 "${targetPath}" 不在允许的目录内（仅允许 output/ 和 temp/）`);
                            }
                        }
                        return original.apply(this, args);
                    };
                const fsProxy = new Proxy(moduleExports, {
                    get(target, prop) {
                        const propStr = typeof prop === 'string' ? prop : '';
                        if (DANGEROUS_OPS.includes(propStr)) {
                            throw new Error(`文件系统操作 "${propStr}" 被禁止`);
                        }
                        if (WRITE_OPS.has(propStr)) {
                            const original = target[prop];
                            if (typeof original === 'function') {
                                return wrapWrite(original as (...a: unknown[]) => unknown, propStr);
                            }
                        }
                        if (propStr === 'promises') {
                            // fs.promises 也走 Proxy，拦截写操作
                            const promises = target[prop] as Record<string, unknown>;
                            return new Proxy(promises, {
                                get(t, p) {
                                    const pStr = typeof p === 'string' ? p : '';
                                    if (DANGEROUS_OPS.includes(pStr)) {
                                        throw new Error(`文件系统操作 "${pStr}" 被禁止`);
                                    }
                                    if (WRITE_OPS.has(pStr)) {
                                        const orig = t[pStr as keyof typeof t];
                                        if (typeof orig === 'function') {
                                            return wrapWrite(orig as (...a: unknown[]) => unknown, pStr);
                                        }
                                    }
                                    return t[pStr as keyof typeof t];
                                }
                            });
                        }
                        return target[prop];
                    }
                });
                return fsProxy;
            }

            return moduleExports;
        },
        process: new Proxy(
            {
                cwd: () => OUTPUT_DIR,
                env: {},
                platform: process.platform,
            },
            {
                get(target, prop) {
                    const blockedProps = ['exit', 'kill', 'abort', 'dlopen', 'binding', 'mainModule', 'pid', 'ppid', 'uid', 'gid', 'groups', 'umask', 'hrtime', 'cpuUsage', 'resourceUsage', 'send', 'channel', 'disconnect'];
                    if (typeof prop === 'string' && blockedProps.includes(prop)) {
                        throw new Error(`process.${prop} 不允许在沙箱中使用`);
                    }
                    return (target as Record<string | symbol, unknown>)[prop];
                },
            }
        ),
        __dirname: OUTPUT_DIR,
        __filename: '',
    };

    try {
        reportProgress(executionId, 2, 3, 'Executing code...');

        const wrappedCode = `
            return (async () => {
                try {
                    ${code}
                } catch (e) {
                    console.error(e);
                    throw e;
                }
            })();
        `;

        const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
        const fn = new AsyncFunction(...Object.keys(sandbox), wrappedCode);
        const result = await fn(...Object.values(sandbox));

        reportProgress(executionId, 3, 3, 'Complete');

        return result;
    } finally {
        restoreCwd();
    }
}

export async function cleanOutputDir(): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
        const dirExists = await fsp.stat(OUTPUT_DIR).then(() => true).catch(() => false);
        if (dirExists) {
            const files = await fsp.readdir(OUTPUT_DIR);
            await Promise.all(files.map(f => fsp.unlink(path.join(OUTPUT_DIR, f)).catch(() => { })));
        }
        logger.info('Output directory cleaned');
        return { success: true, message: 'Output directory cleaned' };
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to clean output directory:', errorMessage);
        return { success: false, error: errorMessage };
    }
}

export { OUTPUT_DIR, TEMP_DIR, EXECUTION_CONFIG };
