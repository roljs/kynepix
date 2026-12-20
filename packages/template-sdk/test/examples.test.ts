// Every example is a template that the app takes as it is (specs/template-ai-kit: Always correct).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPackage, generatePlan, packageFromFiles, readKxt, readKxtText, writeKxt, writeKxtText } from '@kynepix/core';

const root = path.resolve(import.meta.dirname, '../examples');
const examples = readdirSync(root).filter((d) => statSync(path.join(root, d)).isDirectory());

function files(dir: string): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  const walk = (rel: string) => {
    for (const e of readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(name);
      else out[name] = new Uint8Array(readFileSync(path.join(dir, name)));
    }
  };
  walk('');
  return out;
}

describe('the examples', () => {
  it('include templates with and without code, and with sounds', () => {
    const checked = examples.map((e) => checkPackage((packageFromFiles(files(path.join(root, e))) as { ok: true; value: never }).value));
    expect(checked.every((c) => c.ok)).toBe(true);
    const pkgs = checked.map((c) => (c.ok ? c.value : undefined)!);
    expect(pkgs.some((p) => p.code)).toBe(true);
    expect(pkgs.some((p) => !p.code)).toBe(true);
    expect(pkgs.some((p) => p.template.sounds?.length)).toBe(true);
  });

  for (const name of examples)
    it(`${name} passes every check, plans a video, and survives the file and the text form`, () => {
      const r = packageFromFiles(files(path.join(root, name)));
      expect(r.ok && r.value.manifest).toMatchObject({ id: name });
      const c = r.ok ? checkPackage(r.value) : r;
      if (!c.ok) throw new Error(JSON.stringify(c.errors));
      const plan = generatePlan(c.value.template, { photos: Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, width: 640, height: 480 })), seed: 1, aspect: '16:9', length: 40 });
      expect(plan.ok).toBe(true);
      const file = readKxt(writeKxt(c.value));
      const text = readKxtText(writeKxtText(c.value));
      expect(file.ok && checkPackage(file.value).ok).toBe(true);
      expect(text.ok && checkPackage(text.value).ok).toBe(true);
    });
});
