import { defineConfig } from 'vitest/config';
import { kynepixSandbox } from '../renderer-three/sandbox-plugin.mjs';

const conditions = ['@kynepix/source'];

export default defineConfig({
  plugins: [kynepixSandbox()],
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: conditions } },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    server: { deps: { inline: [/@kynepix\//] } },
  },
});
