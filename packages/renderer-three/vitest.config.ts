import { defineConfig } from 'vitest/config';

const conditions = ['@kynepix/source'];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: conditions } },
  test: {
    include: ['src/**/*.test.ts', 'test/unit/**/*.test.ts'],
    environment: 'node',
    server: { deps: { inline: [/@kynepix\//] } },
  },
});
