import { defineConfig } from 'vite';
import { kynepixSandbox } from './sandbox-plugin.mjs';

export default defineConfig({
  plugins: [kynepixSandbox()],
  root: 'harness',
  resolve: { conditions: ['@kynepix/source'] },
  server: { port: 5174, strictPort: true },
});
