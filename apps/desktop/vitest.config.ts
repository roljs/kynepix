import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@kynepix/source'] },
  test: {
    include: ['src/**/*.test.ts', 'test/unit/**/*.test.ts'],
    environment: 'node',
  },
});
