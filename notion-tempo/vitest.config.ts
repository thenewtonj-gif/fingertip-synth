import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['notion-tempo/*.test.ts'], environment: 'node' } });
