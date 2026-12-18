/**
 * 全局类型定义
 */

// 聊天消息
export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    createdAt: string;
    updatedAt?: string;
}

// AI 配置
export interface AIConfig {
    model: string;
    apiKey: string;
    baseUrl: string;
    maxContextMessages: number;
    provider?: string;
}

// 代码执行结果
export interface ExecutionResult {
    success: boolean;
    result?: unknown;
    logs: LogEntry[];
    files?: GeneratedFile[];
    downloadUrl?: string;
    executionId: string;
    duration: number;
    error?: string;
    stack?: string;
}

// 日志条目
export interface LogEntry {
    type: 'log' | 'error' | 'warn';
    message: string;
    timestamp: string;
}

// 生成的文件
export interface GeneratedFile {
    name: string;
    path: string;
    size: number;
    type: string;
}

// 进度回调
export interface ProgressInfo {
    step: number;
    total: number;
    message: string;
    percent: number;
}

// 文件信息
export interface FileInfo {
    name: string;
    size: number;
    createdAt: Date;
    modifiedAt: Date;
}

// 路径验证结果
export interface PathValidationResult {
    valid: boolean;
    path?: string;
    basename?: string;
    error?: string;
}


// 健康检查响应
export interface HealthCheckResponse {
    status: string;
    timestamp: string;
    uptime: number;
    version: string;
    environment: string;
    memory: NodeJS.MemoryUsage;
    platform: string;
}


// 文件分享记录
export interface FileShare {
    id: string;              // 分享ID(短码)
    filePath: string;        // 文件绝对路径
    fileName: string;        // 文件名
    fileSize: number;        // 文件大小(字节)
    createdAt: Date;         // 创建时间
    expiresAt: Date;         // 过期时间
    downloadCount: number;   // 下载次数
    maxDownloads?: number;   // 最大下载次数(可选)
}

// 创建分享请求
export interface CreateShareRequest {
    filePath: string;        // 文件路径
    expiresIn?: number;      // 过期时间(秒),默认3600
    maxDownloads?: number;   // 最大下载次数
}

// 分享响应
export interface ShareResponse {
    shareId: string;         // 分享ID
    fileName: string;        // 文件名
    fileSize: number;        // 文件大小
    downloadUrl: string;     // 下载URL
    expiresAt: Date;         // 过期时间
    qrCodeUrl: string;       // 二维码URL
}
