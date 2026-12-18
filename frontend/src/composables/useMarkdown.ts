/**
 * Markdown 渲染 - 集中配置 marked
 */
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import sql from 'highlight.js/lib/languages/sql';
import markdownLang from 'highlight.js/lib/languages/markdown';
import 'highlight.js/styles/github-dark.css';
import { escapeHtml } from '../utils/escape';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('markdown', markdownLang);

let initialized = false;

function initMarked() {
    if (initialized) return;
    initialized = true;

    const renderer = new marked.Renderer();
    renderer.code = ({ text, lang }: { text: string; lang?: string }) => {
        const langLabel = lang || 'code';
        const escaped = escapeHtml(text);
        const highlighted =
            lang && hljs.getLanguage(lang) ? hljs.highlight(text, { language: lang }).value : escaped;
        return `<div class="code-block"><div class="code-block-header"><span class="lang-tag">${escapeHtml(langLabel)}</span></div><pre><code class="hljs language-${escapeHtml(langLabel)}">${highlighted}</code></pre></div>`;
    };
    marked.use({ renderer, breaks: true, gfm: true });
}

export function renderMarkdown(content: string): string {
    initMarked();
    try {
        const html = marked.parse(content || '', { async: false }) as string;
        return DOMPurify.sanitize(html, { ADD_ATTR: ['target', 'rel', 'src', 'alt'], ADD_TAGS: ['img'] });
    } catch {
        return escapeHtml(content);
    }
}
