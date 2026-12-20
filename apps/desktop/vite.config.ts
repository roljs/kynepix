import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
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
