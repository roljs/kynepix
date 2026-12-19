import { defineConfig } from 'vite';

export default defineConfig({
  root: 'harness',
  resolve: { conditions: ['@kynepix/source'] },
  server: { port: 5174, strictPort: true },
});
