import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { kynepixSandbox } from '../../packages/renderer-three/sandbox-plugin.mjs';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react(), kynepixSandbox()],
  resolve: {
    conditions: ['@kynepix/source'],
  },
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    // Every asset is a file of its own: the security policy refuses fonts written into the CSS.
    assetsInlineLimit: 0,
  },
});
