import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };
import { FRAME_HASH, kynepixSandbox } from '../../packages/renderer-three/sandbox-plugin.mjs';

const here = (p: string) => new URL(p, import.meta.url);

/** Only the app's own address may be contacted, so photos cannot leave the device (specs/web-app). */
const CSP = [
  "default-src 'self'",
  // The one script of a template's sandbox, by its hash (specs/template-runtime).
  `script-src 'self' 'wasm-unsafe-eval' ${FRAME_HASH}`,
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Adds the security policy, and the service worker with the list of built files it keeps for offline use. */
function webApp(): Plugin {
  return {
    name: 'kynepix-web-app',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const hash = createHash('sha256');
        const files = ['./'];
        for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
          if (name.endsWith('.map')) continue;
          hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
          if (name !== 'index.html') files.push(name);
        }
        for (const name of readdirSync(here('public')).sort()) {
          hash.update(name).update(readFileSync(here(`public/${name}`)));
          files.push(name);
        }
        const source = readFileSync(here('src/sw.js'), 'utf8').replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 16))).replace('__FILES__', JSON.stringify(files));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}

export default defineConfig({
  // Relative addresses: the files work at any address, also below a folder.
  base: './',
  plugins: [react(), webApp(), kynepixSandbox()],
  resolve: { conditions: ['@kynepix/source'] },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Every asset is a file of its own: the security policy refuses fonts written into the CSS.
  build: { target: 'es2022', assetsInlineLimit: 0 },
  worker: { format: 'es' },
  server: { port: 5175, strictPort: true },
  preview: { port: 5175, strictPort: true },
});
