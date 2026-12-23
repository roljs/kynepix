import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

/**
 * The engine-neutral core must stay free of the DOM, rendering engines, other
 * workspace packages and unseeded randomness (design.md, Decisions 1 and 3).
 */
const coreBoundaries = {
  files: ['packages/core/src/**/*.ts'],
  ignores: ['**/*.test.ts'],
  languageOptions: {
    globals: { ...globals.es2022 },
  },
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          { group: ['three', 'three/*'], message: 'core must not depend on a rendering engine.' },
          { group: ['@dimforge/*'], message: 'core must not depend on a physics engine package; use the simulator interface.' },
          { group: ['@kynepix/*'], message: 'core must not import other workspace packages.' },
          { group: ['electron', 'react', 'react-dom'], message: 'core must not depend on app frameworks.' },
          { group: ['node:*', 'fs', 'path', 'os', 'child_process'], message: 'core must stay platform-neutral; do I/O in the app.' },
        ],
      },
    ],
    'no-restricted-globals': [
      'error',
      ...['window', 'document', 'navigator', 'self', 'location', 'HTMLElement', 'HTMLCanvasElement', 'OffscreenCanvas', 'WebGLRenderingContext', 'GPU', 'performance', 'process', 'require'].map((name) => ({
        name,
        message: 'core must not use DOM, browser or Node globals.',
      })),
    ],
    'no-restricted-properties': [
      'error',
      { object: 'Math', property: 'random', message: 'Use the seeded PRNG so plans stay deterministic.' },
      { object: 'Date', property: 'now', message: 'core must not read the clock; pass time in.' },
    ],
  },
};

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/out/**', '**/release/**', 'spikes/**/dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  coreBoundaries,
  {
    // Filled in by the build.
    files: ['apps/web/src/sw.js'],
    languageOptions: { globals: { ...globals.serviceworker, __VERSION__: 'readonly', __FILES__: 'readonly' } },
  },
  {
    files: ['**/*.test.ts', '**/test/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
