import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { useTheme, COLOR_THEMES } from './useTheme';

/**
 * 在组件 setup 上下文中运行 composable，触发 onMounted。
 */
function runComposable<T>(composable: () => T): { result: T; unmount: () => void } {
    let result!: T;
    const Comp = defineComponent({
        setup() {
            result = composable();
            return () => h('div');
        },
    });
    const wrapper = mount(Comp);
    return { result, unmount: () => wrapper.unmount() };
}

function mockMatchMedia(matches: boolean) {
    window.matchMedia = vi.fn().mockReturnValue({ matches }) as any;
}

describe('useTheme', () => {
    beforeEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');
        document.documentElement.removeAttribute('data-color');
        mockMatchMedia(false);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');
        document.documentElement.removeAttribute('data-color');
    });

    describe('safeGet try-catch', () => {
        it('localStorage.getItem 抛异常时 useTheme 不崩溃并默认 light', () => {
            const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
                throw new Error('SecurityError');
            });
            const { result, unmount } = runComposable(() => useTheme());
            expect(result.isDark.value).toBe(false);
            expect(document.documentElement.getAttribute('data-theme')).toBe('light');
            unmount();
            spy.mockRestore();
        });

        it('localStorage.getItem 正常时始终默认 light 主题', () => {
            localStorage.setItem('ai-agent-theme', 'dark');
            localStorage.setItem('ai-agent-color', 'blue');
            const { result, unmount } = runComposable(() => useTheme());
            expect(result.isDark.value).toBe(false);
            expect(result.currentColor.value).toBe('blue');
            unmount();
        });
    });

    describe('safeSet try-catch', () => {
        it('localStorage.setItem 抛异常时 toggle 不崩溃且 DOM 属性仍更新', () => {
            const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
                throw new Error('QuotaExceededError');
            });
            const { result, unmount } = runComposable(() => useTheme());
            expect(() => result.toggle()).not.toThrow();
            // isDark computed 无响应式依赖，检查 DOM 属性验证实际状态
            expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
            unmount();
            spy.mockRestore();
        });

        it('localStorage.setItem 正常时持久化主题', () => {
            const { result, unmount } = runComposable(() => useTheme());
            result.set('dark');
            expect(localStorage.getItem('ai-agent-theme')).toBe('dark');
            result.setColor('blue');
            expect(localStorage.getItem('ai-agent-color')).toBe('blue');
            unmount();
        });

        it('setItem 抛异常时 set/setColor 不崩溃且 DOM 属性更新', () => {
            const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
                throw new Error('QuotaExceededError');
            });
            const { result, unmount } = runComposable(() => useTheme());
            expect(() => result.set('dark')).not.toThrow();
            expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
            expect(() => result.setColor('blue')).not.toThrow();
            expect(document.documentElement.getAttribute('data-color')).toBe('blue');
            unmount();
            spy.mockRestore();
        });
    });

    describe('主题切换', () => {
        it('toggle 从 light 切换到 dark', () => {
            const { result, unmount } = runComposable(() => useTheme());
            expect(result.isDark.value).toBe(false);
            result.toggle();
            expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
            unmount();
        });

        it('set 直接设置主题（DOM 属性）', () => {
            const { result, unmount } = runComposable(() => useTheme());
            result.set('dark');
            expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
            result.set('light');
            expect(document.documentElement.getAttribute('data-theme')).toBe('light');
            unmount();
        });

        it('set dark 后 isDark 首次读取为 true', () => {
            const { result, unmount } = runComposable(() => useTheme());
            result.set('dark');
            // isDark 首次求值时读取当前 DOM 状态
            expect(result.isDark.value).toBe(true);
            unmount();
        });
    });

    describe('颜色主题', () => {
        it('setColor 切换 data-color 属性', () => {
            const { result, unmount } = runComposable(() => useTheme());
            for (const theme of COLOR_THEMES) {
                result.setColor(theme.key);
                expect(document.documentElement.getAttribute('data-color')).toBe(theme.key);
            }
            unmount();
        });

        it('COLOR_THEMES 包含 7 种颜色', () => {
            expect(COLOR_THEMES).toHaveLength(7);
            const keys = COLOR_THEMES.map((t) => t.key);
            expect(keys).toEqual(['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple']);
        });

        it('每种颜色主题有 label 和 color 值', () => {
            for (const t of COLOR_THEMES) {
                expect(t.label).toBeTruthy();
                expect(t.color).toMatch(/^#[0-9a-f]{6}$/i);
            }
        });
    });

    describe('prefers-color-scheme', () => {
        it('系统暗色偏好时仍应用 light（不自动切暗色）', () => {
            mockMatchMedia(true);
            const { result, unmount } = runComposable(() => useTheme());
            expect(result.isDark.value).toBe(false);
            expect(document.documentElement.getAttribute('data-theme')).toBe('light');
            unmount();
        });

        it('系统亮色偏好时应用 light', () => {
            mockMatchMedia(false);
            const { result, unmount } = runComposable(() => useTheme());
            expect(result.isDark.value).toBe(false);
            expect(document.documentElement.getAttribute('data-theme')).toBe('light');
            unmount();
        });
    });
});
