/**
 * 格式化工具
 */

export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}


export function formatTime(dateStr: string | number | Date): string {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);

    if (mins < 1) return '刚刚';
    if (mins < 60) return `${mins} 分钟前`;
    if (hours < 24) return `${hours} 小时前`;
    if (hours < 48) return '昨天';
    return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
}

export function formatUptime(seconds: number): string {
    const s = Math.floor(seconds || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}小时${m}分${sec}秒`;
    if (m > 0) return `${m}分${sec}秒`;
    return `${sec}秒`;
}

export function formatUptimeShort(seconds: number): string {
    const s = Math.floor(seconds || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}h${m}m`;
    if (m > 0) return `${m}m${sec}s`;
    return `${sec}s`;
}

export function formatDateTime(dateStr: string | number | Date): string {
    return new Date(dateStr).toLocaleString('zh-CN');
}

/**
 * 获取文件扩展名（小写，不含点）
 */
export function getExt(fileName: string): string {
    const idx = fileName.lastIndexOf('.');
    return idx === -1 ? '' : fileName.slice(idx + 1).toLowerCase();
}

const FILE_ICON_CLASSES = ['xlsx', 'pptx', 'pdf', 'docx', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];

export function getFileIconClass(fileName: string): string {
    const ext = getExt(fileName);
    return FILE_ICON_CLASSES.includes(ext) ? ext : 'default';
}

export function getFileIconText(fileName: string): string {
    const ext = getExt(fileName);
    return ext ? ext.toUpperCase().slice(0, 3) : 'FILE';
}

const TASK_TAG_MAP: Array<{ keys: string[]; tag: string; cls: string }> = [
    { keys: ['excel', 'xlsx'], tag: 'Excel', cls: 'excel' },
    { keys: ['ppt', 'pptx'], tag: 'PPT', cls: 'ppt' },
    { keys: ['pdf'], tag: 'PDF', cls: 'pdf' },
    { keys: ['word', 'docx'], tag: 'Word', cls: 'word' },
];

export function getTaskTag(intent?: string): { tag: string; cls: string } | null {
    if (!intent) return null;
    const lower = intent.toLowerCase();
    for (const t of TASK_TAG_MAP) {
        if (t.keys.some((k) => lower.includes(k))) return { tag: t.tag, cls: t.cls };
    }
    return { tag: '任务', cls: 'other' };
}
