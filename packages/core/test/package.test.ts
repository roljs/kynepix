import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/plan/planner';
import { allowedPath, apiSupported, builtinPackage, checkPackage, codeProblems, KXT_LIMITS, readKxt, readKxtText, writeKxt, writeKxtText, type KxtPackage } from '../src/package/index';
import { applySettings, settingProblems } from '../src/template/settings';
import { validateTemplate } from '../src/template/validate';
import type { Template } from '../src/template/schema';
import { templates } from './fixtures/builtin';
import { photos } from './fixtures/photos';

const scene = (): Template => {
  const base = templates.find((t) => t.id === 'point-cloud')!;
  return {
    ...base,
    id: 'aurora',
    name: 'Aurora',
    version: '1.2.0',
    formatVersion: '1.5.0',
    layout: { kind: 'scene', scene: 'alice.aurora/drift', params: { speed: 1, tint: '#336699', glow: true } },
    settings: [
      { kind: 'slider', id: 'speed', label: 'Speed', ends: ['Slow', 'Fast'], min: 0.2, max: 3, step: 0.1, default: 1, path: 'layout.params.speed', group: 'Motion' },
      { kind: 'switch', id: 'glow', label: 'Glow', default: true, path: 'layout.params.glow', group: 'Look' },
      { kind: 'color', id: 'tint', label: 'Tint', default: '#336699', path: 'layout.params.tint', group: 'Look' },
    ],
    sounds: [{ file: 'assets/whoosh.wav', on: 'move-start', offset: 0, gain: 0.5, every: 1 }],
  };
};

const CODE = 'export default function register(kit) {\n  kit.scene("drift", { prepare() {}, draw() {} });\n}\n';

const pkg = (over: Partial<KxtPackage> = {}): KxtPackage => {
  const template = scene();
  return {
    manifest: { format: 'kxt/1', id: 'aurora', name: 'Aurora', version: '1.2.0', description: 'Northern lights between photos.', author: { name: 'Alice' }, api: '1.0', code: true },
    template,
    code: CODE,
    files: { 'assets/whoosh.wav': new Uint8Array([82, 73, 70, 70, 1, 2, 3]), 'preview.webp': new Uint8Array([1, 2, 3]) },
    ...over,
  };
};

describe('template packages (.kxt)', () => {
  it('round-trips through the file and the text form unchanged', () => {
    const p = pkg();
    const bytes = writeKxt(p);
    const back = readKxt(bytes);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.value.manifest).toEqual(p.manifest);
    expect(back.value.template).toEqual(p.template);
    expect(back.value.code).toBe(p.code);
    expect(back.value.files).toEqual(p.files);
    // The same package always gives the same bytes.
    expect(writeKxt(back.value)).toEqual(bytes);
    const text = readKxtText(writeKxtText(p, 'Aurora'));
    expect(text.ok && text.value).toEqual(back.value);
  });

  it('accepts a checked package and refuses mismatches between its parts', () => {
    expect(checkPackage(pkg()).ok).toBe(true);
    const wrongId = checkPackage(pkg({ manifest: { ...(pkg().manifest as object), id: 'other' } }));
    expect(!wrongId.ok && wrongId.errors.map((e) => e.path)).toContain('template.id');
    const noCode = checkPackage(pkg({ code: undefined }));
    expect(!noCode.ok && noCode.errors.map((e) => e.path)).toEqual(expect.arrayContaining(['manifest.code', 'template.layout.scene']));
    const noSound = checkPackage(pkg({ files: {} }));
    expect(!noSound.ok && noSound.errors[0]!.path).toBe('template.sounds.0.file');
    const newApi = checkPackage(pkg({ manifest: { ...(pkg().manifest as object), api: '1.9' } }));
    expect(!newApi.ok && newApi.errors[0]!.message).toMatch(/Update the app/);
    const newApp = checkPackage(pkg({ manifest: { ...(pkg().manifest as object), app: '9.0.0' } }), '0.1.0');
    expect(!newApp.ok && newApp.errors[0]!.path).toBe('manifest.app');
  });

  it('refuses archives with files outside the format, and archives that unpack too large', () => {
    for (const bad of ['../evil.js', '/abs', 'assets/../x', 'code/other.js', 'node_modules/x', 'a\\b']) expect(allowedPath(bad), bad).toBe(false);
    for (const good of ['manifest.json', 'assets/sfx/whoosh.wav', 'preview.mp4', 'README.md']) expect(allowedPath(good), good).toBe(true);
    const evil = zipSync({ 'manifest.json': strToU8('{}'), 'template.json': strToU8('{}'), '../evil.js': strToU8('x') });
    expect(readKxt(evil)).toMatchObject({ ok: false, errors: [{ path: '../evil.js' }] });
    // A file of zeros that packs small but unpacks past the limit.
    const bomb = zipSync({ 'assets/zeros.bin': new Uint8Array(KXT_LIMITS.bytes + 1) }, { level: 9 });
    expect(bomb.length).toBeLessThan(200_000);
    const r = readKxt(bomb);
    expect(!r.ok && r.errors[0]!.message).toMatch(/unpacks to more than/);
    expect(readKxt(new Uint8Array([1, 2, 3]))).toMatchObject({ ok: false });
  });

  it('checks the code for what it can see without running it', () => {
    expect(codeProblems(CODE)).toEqual([]);
    expect(codeProblems('import * as THREE from "three";\nexport default () => {}')).toHaveLength(1);
    expect(codeProblems('export const x = 1;\nexport default () => {}')).toHaveLength(1);
    expect(codeProblems('function f() {}')).toHaveLength(1);
  });

  it('knows which versions of the template API it can run', () => {
    expect(apiSupported('1.0', '1.0')).toBe(true);
    expect(apiSupported('1.1', '1.0')).toBe(false);
    expect(apiSupported('1.0', '1.3')).toBe(true);
    expect(apiSupported('1.2', '2.0')).toBe(true);
    expect(apiSupported('2.0', '1.3')).toBe(false);
  });

  it('exports every built-in template as a package that imports again', () => {
    for (const t of templates) {
      const back = readKxt(writeKxt(builtinPackage(t, '0.1.0')));
      expect(back.ok, t.id).toBe(true);
      if (!back.ok) continue;
      const checked = checkPackage(back.value, '0.1.0');
      const plain = { ...t } as Template & { $schema?: string };
      delete plain.$schema;
      expect(checked.ok && checked.value.template, t.id).toEqual(plain);
    }
  });

  it('reads the text form an AI model writes, with prose and other blocks around the files', () => {
    const text = [
      'Here is your template!',
      '```json file=manifest.json',
      JSON.stringify(pkg().manifest),
      '```',
      'Some explanation.',
      '```json',
      '{"not": "a file"}',
      '```',
      '````json file=template.json',
      JSON.stringify(pkg().template, null, 2),
      '````',
      '```js file=code/template.js',
      CODE.trimEnd(),
      '```',
      '```base64 file=assets/whoosh.wav',
      'UklGRgECAw==',
      '```',
    ].join('\r\n');
    const r = readKxtText(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.code).toBe(CODE);
    expect([...r.value.files['assets/whoosh.wav']!]).toEqual([82, 73, 70, 70, 1, 2, 3]);
    expect(checkPackage({ ...r.value, files: { ...r.value.files } }).ok).toBe(true);
    expect(readKxtText('no blocks here')).toMatchObject({ ok: false });
  });
});

describe('templates with a scene drawn by code', () => {
  it('plans one photo at a time, with the scene and its sounds in the plan', () => {
    const r = generatePlan(scene(), { photos: photos(8), seed: 3, aspect: '16:9', quality: 'medium' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { plan } = r;
    expect(plan.scene).toEqual({ name: 'alice.aurora/drift', params: { speed: 1, tint: '#336699', glow: true } });
    expect(plan.moves.every((m) => m.flight.kind === 'scene')).toBe(true);
    expect(plan.sounds!.map((s) => s.t)).toEqual(plan.moves.map((m) => m.start));
    expect(plan.sounds![0]).toMatchObject({ file: 'assets/whoosh.wav', gain: 0.5 });
  });

  it('puts switch and colour settings into the template', () => {
    const t = applySettings(scene(), { glow: false, tint: '#FFAA00', speed: 9 });
    expect(t.layout).toMatchObject({ params: { glow: false, tint: '#ffaa00', speed: 3 } });
    expect(applySettings(scene(), { glow: 'yes', tint: 'red' }).layout).toMatchObject({ params: { glow: true, tint: '#336699' } });
    expect(settingProblems(scene())).toEqual([]);
  });

  it('refuses scene names that are not a package kind', () => {
    const bad = { ...scene(), layout: { kind: 'scene', scene: 'drift', params: {} } };
    const r = validateTemplate(bad);
    expect(!r.ok && r.errors[0]!.path).toBe('layout.scene');
  });
});
