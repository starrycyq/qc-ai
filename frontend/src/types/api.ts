/**
 * 后端 API 类型定义
 */

export interface FileInfo {
    name: string;
    size: number;
    createdAt: string;
    modifiedAt: string;
}

export interface TaskItem {
    description: string;
    time: string;
    intent?: string;
    files_created?: string[];
}

export interface ShareItem {
    id: string;
    fileName: string;
    fileSize: number;
    expiresAt: string;
    maxDownloads?: number;
    downloadCount: number;
}

export interface AppConfig {
    provider: string;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
}

export interface MonitoringStats {
    totalExecutions: number;
    successfulExecutions: number;
    failedExecutions: number;
    averageExecutionTime?: number;
    timeoutCount: number;
    memoryLimitCount: number;
    securityViolationCount: number;
}

export type HealthStatus = 'healthy' | 'warning' | 'critical';

export interface HealthInfo {
    status: HealthStatus;
    cpuUsage?: number;
    memoryUsage?: number;
    uptime?: number;
    recommendations?: string[];
}

export interface ErrorLog {
    id: string;
    errorType: string;
    message: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    timestamp: string;
}


export interface Session {
    id: string;
    title?: string;
    createdAt?: string;
    updatedAt?: string;
}

export interface ChatMessage {
    id?: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp?: string;
}

export interface ChatStreamChunk {
    chunk?: string;
    full?: string;
    progress?: string;
    done?: boolean;
    sessionId?: string;
    error?: string;
    files?: Array<{ name: string; size: number }>;
    outline?: { data: unknown; filename: string };
}

export interface ShareCreateResult {
    id: string;
    fileName: string;
    fileSize: number;
    expiresAt: string;
    downloadUrl: string;
    qrCodeUrl: string;
}

export interface NetworkInfo {
    ipv4: string | null;
    ipv6: string | null;
    port: number;
    token: string;
    qrImageV4: string | null;
    qrImageV6: string | null;
    serverUrl: string;
}
