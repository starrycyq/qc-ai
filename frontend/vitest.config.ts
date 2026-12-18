import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';

export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            '@': path.resolve(import.meta.dirname, 'src'),
        },
    },
    test: {
        environment: 'jsdom',
        globals: true,
        include: ['src/**/*.{test,spec}.ts'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json-summary'],
            include: [
                'src/composables/useMarkdown.ts',
                'src/composables/useTheme.ts',
                'src/composables/useShares.ts',
                'src/composables/useViewport.ts',
                'src/composables/useChat.ts',
                'src/components/chat/ChatContainer.vue',
            ],
        },
    },
});
