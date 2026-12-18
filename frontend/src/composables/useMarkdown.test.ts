import { describe, it, expect } from 'vitest';
import { renderMarkdown } from './useMarkdown';

describe('renderMarkdown', () => {
    it('净化 XSS img onerror 注入', () => {
        const html = renderMarkdown('<img src=x onerror=alert(1)>');
        expect(html).not.toContain('onerror');
        expect(html).not.toContain('alert(1)');
        // img 标签本身可保留，但危险属性必须移除
        expect(html).not.toMatch(/onerror/i);
    });

    it('净化 script 标签', () => {
        const html = renderMarkdown('<script>alert("xss")</script>');
        expect(html).not.toContain('<script');
        expect(html).not.toContain('alert');
    });

    it('净化 javascript: 协议链接', () => {
        const html = renderMarkdown('[click](javascript:alert(1))');
        expect(html).not.toContain('javascript:');
        expect(html).not.toContain('alert(1)');
    });

    it('净化事件处理属性 onclick', () => {
        const html = renderMarkdown('<div onclick="alert(1)">text</div>');
        expect(html).not.toContain('onclick');
        expect(html).not.toContain('alert(1)');
    });

    it('渲染正常 markdown 标题', () => {
        const html = renderMarkdown('# 标题');
        expect(html).toContain('<h1');
        expect(html).toContain('标题');
    });

    it('渲染正常 markdown 段落', () => {
        const html = renderMarkdown('这是一段文字');
        expect(html).toContain('这是一段文字');
    });

    it('渲染代码块并高亮', () => {
        const html = renderMarkdown('```js\nconst x = 1;\n```');
        expect(html).toContain('code-block');
        expect(html).toContain('hljs');
        expect(html).toContain('language-js');
    });

    it('渲染无语言代码块', () => {
        const html = renderMarkdown('```\nplain code\n```');
        expect(html).toContain('code-block');
        expect(html).toContain('plain code');
    });

    it('空输入返回空字符串', () => {
        const html = renderMarkdown('');
        expect(html).toBe('');
    });

    it('null/undefined 输入安全处理', () => {
        const html = renderMarkdown(null as unknown as string);
        expect(html).toBe('');
    });

    it('渲染列表', () => {
        const html = renderMarkdown('- 项目一\n- 项目二');
        expect(html).toContain('<ul');
        expect(html).toContain('项目一');
        expect(html).toContain('项目二');
    });

    it('渲染加粗和斜体', () => {
        const html = renderMarkdown('**粗体** and *斜体*');
        expect(html).toContain('<strong>');
        expect(html).toContain('<em>');
    });

    it('保留合法 img 标签', () => {
        const html = renderMarkdown('<img src="logo.png" alt="logo">');
        expect(html).toContain('<img');
        expect(html).toContain('logo.png');
        expect(html).not.toContain('onerror');
    });
});
