import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: { include: ['lib/**/*.test.ts', 'components/**/*.test.tsx'], environment: 'node' },
});
