/**
 * 主题切换 + 颜色主题
 */
import { computed, onMounted } from 'vue';

type Theme = 'light' | 'dark';
type ColorTheme = 'red' | 'orange' | 'yellow' | 'green' | 'cyan' | 'blue' | 'purple';

export const COLOR_THEMES: { key: ColorTheme; label: string; color: string }[] = [
    { key: 'red', label: '赤', color: '#c41e3a' },
    { key: 'orange', label: '橙', color: '#ea580c' },
    { key: 'yellow', label: '黄', color: '#eab308' },
    { key: 'green', label: '绿', color: '#16a34a' },
    { key: 'cyan', label: '青', color: '#0891b2' },
    { key: 'blue', label: '蓝', color: '#2563eb' },
    { key: 'purple', label: '紫', color: '#7c3aed' },
];

function safeGet(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
}

function safeSet(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* 隐私模式或空间不足 */ }
}

function getStored(): Theme {
    const v = safeGet('ai-agent-theme');
    return v === 'dark' ? 'dark' : 'light';
}

function getStoredColor(): ColorTheme {
    const v = safeGet('ai-agent-color');
    return (COLOR_THEMES.find(c => c.key === v)?.key || 'red') as ColorTheme;
}

function apply(theme: Theme) {
    document.documentElement.setAttribute('data-theme', theme);
    safeSet('ai-agent-theme', theme);
}

function applyColor(color: ColorTheme) {
    document.documentElement.setAttribute('data-color', color);
    safeSet('ai-agent-color', color);
}

export function useTheme() {
    const isDark = computed(() => document.documentElement.getAttribute('data-theme') === 'dark');
    const currentColor = computed(() => document.documentElement.getAttribute('data-color') || 'red');

    function toggle() {
        const next: Theme = isDark.value ? 'light' : 'dark';
        apply(next);
    }

    function set(theme: Theme) {
        apply(theme);
    }

    function setColor(color: ColorTheme) {
        applyColor(color);
    }

    onMounted(() => {
        apply(getStored());
        applyColor(getStoredColor());
    });

    return { isDark, currentColor, toggle, set, setColor, COLOR_THEMES };
}
