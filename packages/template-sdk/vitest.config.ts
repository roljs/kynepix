import { defineConfig } from 'vitest/config';

const conditions = ['@kynepix/source'];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: conditions } },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    server: { deps: { inline: [/@kynepix\//] } },
  },
});
