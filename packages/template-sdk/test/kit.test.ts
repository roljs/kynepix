// The AI kit (specs/template-ai-kit): one document, complete, and always correct.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPackage, readKxtText, TEMPLATE_API } from '@kynepix/core';

const out = mkdtempSync(path.join(os.tmpdir(), 'kynepix-kit-'));
execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../scripts/kit.mjs'), out]);
const doc = readFileSync(path.join(out, 'kit/index.md'), 'utf8');

describe('the AI kit', () => {
  it('is one document, the same at every address, and small enough for a model', () => {
    for (const other of ['kit/llms.txt', `kit/v${TEMPLATE_API.split('.')[0]}/index.md`]) expect(readFileSync(path.join(out, other), 'utf8')).toBe(doc);
    expect(readFileSync(path.join(out, 'llms.txt'), 'utf8')).toContain('https://kynepix.web.app/kit/');
    expect(doc.split(/\s+/).length).toBeLessThan(60_000);
    expect(doc).not.toMatch(/\{\{[A-Z_]+\}\}/);
  });

  it('holds the format, the API, the schema, the rules and a checklist', () => {
    for (const part of ['## 1. The package', 'manifest.json', '## 3. Code', 'export interface Kit', '"$schema"', '## 5. The text form', '## 6. Checklist', 'rect', 'crop']) expect(doc).toContain(part);
  });

  it('has examples that are templates as they are', () => {
    const sections = doc.split('## 8. Examples')[1]!.split(/^### /m).filter((s) => s.includes('file=manifest.json'));
    expect(sections.length).toBeGreaterThanOrEqual(3);
    for (const section of sections) {
      const r = readKxtText(section);
      const c = r.ok ? checkPackage(r.value) : r;
      expect(c.ok, section.slice(0, 40)).toBe(true);
    }
  });
});
