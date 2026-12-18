/**
 * 后端 API 客户端
 * 统一使用普通 fetch（桌面端 WebView2 和手机浏览器都支持跨域）
 */
import type {
    AppConfig,
    ChatMessage,
    ErrorLog,
    FileInfo,
    HealthInfo,

    MonitoringStats,
    Session,
    ShareCreateResult,
    ShareItem,
    TaskItem,
} from '../types/api';

declare global {
    interface Window {
        __AI_AGENT_BACKEND__?: string;
    }
}

const BASE = typeof window !== 'undefined'
    ? window.__AI_AGENT_BACKEND__ ??
    (location.port === '3000' ? '' : 'http://127.0.0.1:3000')
    : '';

const urlToken = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('token') || ''
    : '';

function withToken(path: string): string {
    if (!urlToken) return path;
    const sep = path.includes('?') ? '&' : '?';
    return `${path}${sep}token=${encodeURIComponent(urlToken)}`;
}

async function handle<T>(res: Response, path: string): Promise<T> {
    if (!res.ok) {
        const err = await res.json().catch(() => ({} as { error?: string }));
        throw new Error(err.error || `${path} failed: ${res.status}`);
    }
    return res.json() as Promise<T>;
}

export const api = {
    base: BASE,

    async get<T>(path: string): Promise<T> {
        const p = withToken(path);
        const res = await fetch(BASE + p);
        return handle<T>(res, path);
    },

    async post<T>(path: string, data?: unknown): Promise<T> {
        const p = withToken(path);
        const res = await fetch(BASE + p, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: data === undefined ? undefined : JSON.stringify(data),
        });
        return handle<T>(res, path);
    },

    async put<T>(path: string, data: unknown): Promise<T> {
        const p = withToken(path);
        const res = await fetch(BASE + p, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        return handle<T>(res, path);
    },

    async del<T>(path: string): Promise<T> {
        const p = withToken(path);
        const res = await fetch(BASE + p, { method: 'DELETE' });
        return handle<T>(res, path);
    },
};

// ===== 业务方法封装 =====

export const filesApi = {
    list: () => api.get<{ files: FileInfo[] }>('/api/output').then((r) => r.files),
    clean: () => api.post<{ success: boolean }>('/api/output/clean', {}),
    downloadUrl: (name: string) => withToken(`${BASE}/api/download/${encodeURIComponent(name)}`),
    uploadUrl: () => withToken(`${BASE}/api/upload`),
    previewImageUrl: (name: string) => withToken(`${BASE}/api/preview/image/${encodeURIComponent(name)}`),
    previewExcelUrl: (name: string) => withToken(`${BASE}/api/preview/excel/${encodeURIComponent(name)}`),
    previewPdfUrl: (name: string) => withToken(`${BASE}/api/preview/pdf/${encodeURIComponent(name)}`),
    upload: (file: File): Promise<{ success: boolean; fileName: string; size: number }> => {
        const fd = new FormData();
        fd.append('file', file);
        return fetch(withToken(`${BASE}/api/upload`), { method: 'POST', body: fd }).then((r) => {
            if (!r.ok) return r.json().then((e: { error?: string }) => { throw new Error(e.error || '上传失败'); });
            return r.json();
        });
    },
};

export const tasksApi = {
    list: () => api.get<{ tasks: TaskItem[] }>('/api/tasks').then((r) => r.tasks),
};

export const configApi = {
    get: () => api.get<AppConfig>('/api/config'),
    save: (cfg: AppConfig) => api.post<{ message: string }>('/api/config', cfg),
    test: (cfg: Pick<AppConfig, 'apiKey' | 'baseUrl' | 'model'>) =>
        api.post<{ message: string }>('/api/config/test', cfg),
};

export const monitoringApi = {
    stats: () => api.get<MonitoringStats>('/api/monitoring/stats'),
    health: () => api.get<HealthInfo>('/api/monitoring/health'),
    errors: (limit = 20) => api.get<ErrorLog[]>(`/api/monitoring/errors?limit=${limit}`),
    clear: () => api.post<{ success: boolean }>('/api/monitoring/clear', {}),
};


export const sessionsApi = {
    list: () => api.get<{ sessions: Session[] }>('/api/sessions').then((r) => r.sessions),
    create: () => api.post<{ session: Session }>('/api/sessions', {}),
    rename: (id: string, title: string) => api.put<{ success: boolean }>(`/api/sessions/${id}`, { title }),
    delete: (id: string) => api.del<{ success: boolean }>(`/api/sessions/${id}`),
    messages: (id: string, limit = 100) => api.get<{ messages: ChatMessage[] }>(`/api/chat/${id}?limit=${limit}`).then((r) => r.messages),
};

export const shareApi = {
    list: () => api.get<{ shares: ShareItem[] }>('/api/share/list').then((r) => r.shares),
    get: (id: string) => api.get<ShareItem>(`/api/share/${id}`),
    getQr: (id: string) => api.get<ShareCreateResult>(`/api/share/${id}/qr`),
    del: (id: string) => api.del<{ success: boolean }>(`/api/share/${id}`),
    createByFileName: (fileName: string, expiresIn = 3600, maxDownloads?: number): Promise<ShareCreateResult> =>
        api.post<ShareCreateResult>('/api/share/file', { fileName, expiresIn, maxDownloads }),
    upload: (file: File, expiresIn: number, maxDownloads?: number): Promise<ShareCreateResult> => {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('expiresIn', String(expiresIn));
        if (maxDownloads) fd.append('maxDownloads', String(maxDownloads));
        return fetch(withToken(`${BASE}/api/share/upload`), { method: 'POST', body: fd }).then((r) => {
            if (!r.ok) return r.json().then((e: { error?: string }) => { throw new Error(e.error || '上传失败'); });
            return r.json() as Promise<ShareCreateResult>;
        });
    },
};


export const networkApi = {
    switch: (url: string) => api.post<{ success: boolean }>('/api/network/switch', { url }),
};
export const imageApi = {
    models: () => api.get<{ models: Array<{ id: string; name: string; description: string }> }>('/api/image/models').then(r => r.models),
    generate: (prompt: string, model?: string) => api.post<{ success: boolean; imageUrl: string; taskId: string }>('/api/image/generate', { prompt, model }),
};
