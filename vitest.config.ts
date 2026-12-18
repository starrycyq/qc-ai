import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        include: ['tests/**/*.test.ts'],
        testTimeout: 15000,
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            // 主入口含 server.listen 副作用，常规不单元测试，从覆盖率统计中排除
            exclude: ['src/index.ts'],
            reporter: ['text-summary', 'json'],
            all: false,
            reportOnFailure: true,
        },
    },
});
