import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import AutoImport from 'unplugin-auto-import/vite';
import Components from 'unplugin-vue-components/vite';
import path from 'node:path';

const BACKEND_URL = process.env.VITE_BACKEND_URL || 'http://localhost:3000';

export default defineConfig(({ mode }) => ({
    esbuild: {
        drop: mode === 'production' ? ['console', 'debugger'] : [],
    },
    plugins: [
        vue(),
        AutoImport({
            imports: ['vue', 'pinia'],
            dts: 'src/auto-imports.d.ts',
        }),
        Components({
            dts: 'src/components.d.ts',
        }),
    ],
    resolve: {
        alias: {
            '@': path.resolve(__dirname, 'src'),
        },
    },
    clearScreen: false,
    publicDir: '../public',
    server: {
        host: '0.0.0.0',
        port: 5173,
        strictPort: true,
        proxy: {
            '/api': {
                target: BACKEND_URL,
                changeOrigin: true,
                ws: true,
            },
            '/css': BACKEND_URL,
            '/js': BACKEND_URL,
            '/health': BACKEND_URL,
        },
    },
    build: {
        target: 'es2022',
        outDir: 'dist',
        emptyOutDir: true,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (id.includes('node_modules/marked') || id.includes('node_modules/highlight.js')) {
                        return 'markdown';
                    }
                    if (id.includes('node_modules/vue') || id.includes('node_modules/pinia')) {
                        return 'vue-vendor';
                    }
                },
            },
        },
    },
}));
