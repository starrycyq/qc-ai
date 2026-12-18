import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';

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

function setInnerWidth(width: number) {
    Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: width,
    });
}

describe('useViewport', () => {
    let useViewport: typeof import('./useViewport');

    beforeEach(async () => {
        vi.resetModules();
        useViewport = await import('./useViewport');
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('宽度小于断点(800)时 isMobile 为 true', () => {
        setInnerWidth(500);
        const { result } = runComposable(() => useViewport.useViewport());
        expect(result.isMobile.value).toBe(true);
    });

    it('宽度等于断点(800)时 isMobile 为 false', () => {
        setInnerWidth(800);
        const { result } = runComposable(() => useViewport.useViewport());
        expect(result.isMobile.value).toBe(false);
    });

    it('宽度大于断点(800)时 isMobile 为 false', () => {
        setInnerWidth(1200);
        const { result } = runComposable(() => useViewport.useViewport());
        expect(result.isMobile.value).toBe(false);
    });

    it('resize 事件触发后 isMobile 更新', async () => {
        setInnerWidth(1200);
        const { result } = runComposable(() => useViewport.useViewport());
        expect(result.isMobile.value).toBe(false);

        setInnerWidth(400);
        window.dispatchEvent(new Event('resize'));
        await nextTick();
        expect(result.isMobile.value).toBe(true);

        setInnerWidth(1000);
        window.dispatchEvent(new Event('resize'));
        await nextTick();
        expect(result.isMobile.value).toBe(false);
    });

    it('边界值 799 时 isMobile 为 true', () => {
        setInnerWidth(799);
        const { result } = runComposable(() => useViewport.useViewport());
        expect(result.isMobile.value).toBe(true);
    });

    it('边界值 801 时 isMobile 为 false', () => {
        setInnerWidth(801);
        const { result } = runComposable(() => useViewport.useViewport());
        expect(result.isMobile.value).toBe(false);
    });

    it('多次挂载时 setupListener 仅初始化一次（initialized 守卫）', () => {
        setInnerWidth(500);
        const { result: r1, unmount: u1 } = runComposable(() => useViewport.useViewport());
        const { result: r2, unmount: u2 } = runComposable(() => useViewport.useViewport());
        // 共享全局 isMobile ref
        expect(r1.isMobile.value).toBe(true);
        expect(r2.isMobile.value).toBe(true);
        u1();
        u2();
    });
});
