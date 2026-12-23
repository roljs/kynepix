// Vite plugin for the template sandbox (specs/template-runtime). Provides
// `virtual:kynepix-sandbox`: the template runtime as text, bundled on its own
// with Three.js (src/sandbox/runtime.ts), and the small script that runs in
// the sandboxed frame. That script is written into the frame, and the app's
// security policy allows exactly it, by its hash: the placeholder
// %KYNEPIX_SANDBOX% in a page's policy becomes that hash. Every Vite config
// that builds the app or its tests adds the plugin.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ID = 'virtual:kynepix-sandbox';
const RESOLVED = '\0' + ID;

/** Runs in the sandboxed frame: starts the worker with the text it is given, and passes it the port to talk to the app on. */
export const FRAME_SCRIPT = `'use strict';
addEventListener('message', function start(e) {
  if (e.source !== parent || !e.data || typeof e.data.source !== 'string' || !(e.data.port instanceof MessagePort)) return;
  removeEventListener('message', start);
  var port = e.data.port;
  var worker;
  try {
    worker = new Worker(URL.createObjectURL(new Blob([e.data.source], { type: 'text/javascript' })));
  } catch (err) {
    parent.postMessage({ kynepixSandbox: 'error', message: String(err) }, '*');
    return;
  }
  worker.onerror = function (err) {
    err.preventDefault();
    parent.postMessage({ kynepixSandbox: 'error', message: (err.message || 'the template could not start') + (err.lineno ? ' (line ' + err.lineno + ')' : '') }, '*');
  };
  worker.postMessage({ port: port }, [port]);
});
parent.postMessage({ kynepixSandbox: 'ready' }, '*');
`;

async function bundleRuntime() {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./src/sandbox/runtime.ts', import.meta.url))],
    absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'none',
    conditions: ['@kynepix/source'],
    metafile: true,
  });
  const root = fileURLToPath(new URL('.', import.meta.url));
  // Its own sources, so that a change to them is picked up while the app runs in development.
  const sources = Object.keys(result.metafile.inputs)
    .filter((f) => !f.includes('node_modules'))
    .map((f) => path.resolve(root, f));
  return { text: result.outputFiles[0].text, sources };
}

/** The frame's script as a security policy allows it: by the hash of its text. */
export const FRAME_HASH = `'sha256-${createHash('sha256').update(FRAME_SCRIPT).digest('base64')}'`;

/** @returns {import('vite').Plugin} */
export function kynepixSandbox() {
  /** @type {Promise<{ text: string; sources: string[] }> | undefined} */
  let runtime;
  return {
    name: 'kynepix-sandbox',
    transformIndexHtml: (html) => html.replaceAll('%KYNEPIX_SANDBOX%', FRAME_HASH),
    watchChange(file) {
      if (runtime) void runtime.then((r) => r.sources.includes(path.resolve(file)) && (runtime = undefined));
    },
    resolveId(id) {
      return id === ID ? RESOLVED : undefined;
    },
    async load(id) {
      if (id !== RESOLVED) return undefined;
      runtime ??= bundleRuntime();
      const { text: code, sources } = await runtime;
      for (const s of sources) this.addWatchFile(s);
      return `export const runtime = ${JSON.stringify(code)};\nexport const frameScript = ${JSON.stringify(FRAME_SCRIPT)};\nexport const frameHash = ${JSON.stringify(FRAME_HASH)};\n`;
    },
  };
}
