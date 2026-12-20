// Template packages (specs/template-packages): one `.kxt` file holding a
// template's definition, optional code, assets and a preview. A ZIP archive,
// so it can be mailed, opened with any tool, and keep sounds and pictures as
// they are. Reading never trusts the archive: sizes, names and contents are
// checked before anything is used.
import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from 'fflate';
import { z } from 'zod';
import { validateTemplate, type TemplateError as ValidationError } from '../template/validate';
import type { Template } from '../template/schema';

/** The format of the package file itself. */
export const KXT_FORMAT = 'kxt/1';
/** The version of the template API this app provides: templates may ask for any minor version up to it, of the same major version. */
export const TEMPLATE_API = '1.0';

/** Limits of a package (design: Decision 1). */
export const KXT_LIMITS = { bytes: 50 * 2 ** 20, entries: 2000, codeBytes: 4 * 2 ** 20 } as const;

/** Where the code of a package is. */
export const CODE_FILE = 'code/template.js';
const PREVIEWS = ['preview.webp', 'preview.png', 'preview.jpg', 'preview.mp4'] as const;

const kebab = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be kebab-case');
const semver = z.string().regex(/^\d+\.\d+\.\d+$/, 'must be a version like 1.0.0');

export const manifestSchema = z.strictObject({
  format: z.literal(KXT_FORMAT),
  id: kebab,
  name: z.string().min(1).max(60),
  version: semver,
  description: z.string().min(1).max(400),
  author: z.strictObject({ name: z.string().min(1).max(80), url: z.string().url().max(200).optional() }),
  license: z.string().min(1).max(60).optional(),
  /** The template API the code was written for, as major.minor. */
  api: z.string().regex(/^\d+\.\d+$/, 'must be a version like 1.0'),
  /** The lowest app version that can use it. */
  app: semver.optional(),
  /** Whether the package has code (in code/template.js). */
  code: z.boolean().default(false),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** A package as read from a file: everything still unchecked except the archive's own rules. */
export interface KxtPackage {
  manifest: unknown;
  template: unknown;
  code?: string;
  /** Assets, preview, licence and readme, by path. */
  files: Record<string, Uint8Array>;
}

/** A package whose manifest, template and code have all been checked. */
export interface CheckedPackage {
  manifest: Manifest;
  template: Template;
  code?: string;
  files: Record<string, Uint8Array>;
}

export type KxtResult<T> = { ok: true; value: T } | { ok: false; errors: ValidationError[] };

const fail = <T>(...errors: ValidationError[]): KxtResult<T> => ({ ok: false, errors });

/** Whether a path may be in a package: no folders above it, no odd characters, and only the places the format has. */
export function allowedPath(path: string): boolean {
  if (!/^[A-Za-z0-9._/-]+$/.test(path) || path.startsWith('/') || path.split('/').some((p) => p === '' || p === '.' || p === '..')) return false;
  return ['manifest.json', 'template.json', CODE_FILE, 'LICENSE', 'README.md', ...PREVIEWS].includes(path) || (path.startsWith('assets/') && path.length > 7);
}

function parseJson(text: string, path: string): KxtResult<unknown> {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (e) {
    return fail({ path, message: `is not valid JSON: ${e instanceof Error ? e.message : String(e)}` });
  }
}

/** The package in a set of files, as from a ZIP archive or the text form. */
export function packageFromFiles(entries: Record<string, Uint8Array>): KxtResult<KxtPackage> {
  const names = Object.keys(entries);
  if (names.length > KXT_LIMITS.entries) return fail({ path: '', message: `has ${names.length} files; at most ${KXT_LIMITS.entries} are allowed` });
  let total = 0;
  for (const name of names) {
    if (!allowedPath(name)) return fail({ path: name, message: 'is not a place a package may have a file (see the .kxt format)' });
    total += entries[name]!.length;
  }
  if (total > KXT_LIMITS.bytes) return fail({ path: '', message: `is ${Math.round(total / 2 ** 20)} MB; at most ${KXT_LIMITS.bytes / 2 ** 20} MB are allowed` });
  for (const required of ['manifest.json', 'template.json']) if (!entries[required]) return fail({ path: required, message: 'is missing' });
  const manifest = parseJson(strFromU8(entries['manifest.json']!), 'manifest.json');
  if (!manifest.ok) return manifest;
  const template = parseJson(strFromU8(entries['template.json']!), 'template.json');
  if (!template.ok) return template;
  const code = entries[CODE_FILE];
  if (code && code.length > KXT_LIMITS.codeBytes) return fail({ path: CODE_FILE, message: `is larger than ${KXT_LIMITS.codeBytes / 2 ** 20} MB` });
  const files: Record<string, Uint8Array> = {};
  for (const name of names) if (!['manifest.json', 'template.json', CODE_FILE].includes(name)) files[name] = entries[name]!;
  return { ok: true, value: { manifest: manifest.value, template: template.value, ...(code ? { code: strFromU8(code) } : {}), files } };
}

/** Reads a `.kxt` file. */
export function readKxt(bytes: Uint8Array): KxtResult<KxtPackage> {
  if (bytes.length > KXT_LIMITS.bytes * 2) return fail({ path: '', message: 'is too large to be a template' });
  let entries: Unzipped;
  let total = 0;
  let count = 0;
  try {
    entries = unzipSync(bytes, {
      // Refuses archives that would unpack to far more than they say, before unpacking them.
      filter: (f) => {
        count++;
        total += f.originalSize;
        if (count > KXT_LIMITS.entries || total > KXT_LIMITS.bytes) throw new Error('too-large');
        return !f.name.endsWith('/');
      },
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'too-large') return fail({ path: '', message: `unpacks to more than ${KXT_LIMITS.bytes / 2 ** 20} MB or ${KXT_LIMITS.entries} files` });
    return fail({ path: '', message: 'is not a template file (.kxt): it cannot be opened as a ZIP archive' });
  }
  return packageFromFiles(entries);
}

const json = (value: unknown) => strToU8(`${JSON.stringify(value, null, 2)}\n`);

/** The files of a package, as they are written. */
export function filesOf(pkg: KxtPackage | CheckedPackage): Record<string, Uint8Array> {
  return {
    'manifest.json': json(pkg.manifest),
    'template.json': json(pkg.template),
    ...(pkg.code !== undefined ? { [CODE_FILE]: strToU8(pkg.code) } : {}),
    ...pkg.files,
  };
}

/** Writes a `.kxt` file. The same package always gives the same bytes. */
export function writeKxt(pkg: KxtPackage | CheckedPackage): Uint8Array {
  const files = filesOf(pkg);
  const sorted = Object.fromEntries(Object.keys(files).sort().map((k) => [k, files[k]!] as const));
  return zipSync(sorted, { level: 6, mtime: new Date(Date.UTC(2026, 0, 1)) });
}

/** Whether this app can run a template written for `api`: the same major version, and no newer minor one. */
export function apiSupported(api: string, provided = TEMPLATE_API): boolean {
  const [major, minor] = api.split('.').map(Number) as [number, number];
  const [hasMajor, hasMinor] = provided.split('.').map(Number) as [number, number];
  return (major === hasMajor && minor <= hasMinor) || major === hasMajor - 1;
}

/** Problems with a package's code that can be seen without running it. */
export function codeProblems(code: string): string[] {
  const problems: string[] = [];
  const exports = code.match(/^\s*export\s+default\b/gm) ?? [];
  if (exports.length !== 1) problems.push('must have exactly one `export default` (the function that registers the template)');
  if (/^\s*export\s+(?!default\b)/m.test(code)) problems.push('must not export anything but its default');
  if (/^\s*import[\s{*'"]/m.test(code)) problems.push('must not import anything: bundle it into one file, and use kit.THREE and kit.TSL for Three.js');
  return problems;
}

/** Checks everything about a package that can be checked without running it. */
export function checkPackage(pkg: KxtPackage, appVersion?: string): KxtResult<CheckedPackage> {
  const m = manifestSchema.safeParse(pkg.manifest);
  if (!m.success) return fail(...m.error.issues.map((i) => ({ path: ['manifest', ...i.path].join('.'), message: i.message })));
  const manifest = m.data;
  if (!apiSupported(manifest.api)) return fail({ path: 'manifest.api', message: `needs template API ${manifest.api}; this app has ${TEMPLATE_API}. Update the app to use this template.` });
  if (appVersion && manifest.app && newer(manifest.app, appVersion)) return fail({ path: 'manifest.app', message: `needs Kynepix ${manifest.app} or later; this is ${appVersion}. Update the app to use this template.` });
  const t = validateTemplate(pkg.template);
  if (!t.ok) return fail(...t.errors.map((e) => ({ ...e, path: `template.${e.path}`.replace(/\.$/, '') })));
  const template = t.template;
  const errors: ValidationError[] = [];
  if (template.id !== manifest.id) errors.push({ path: 'template.id', message: `is "${template.id}", but the manifest says "${manifest.id}"` });
  if (template.version !== manifest.version) errors.push({ path: 'template.version', message: `is ${template.version}, but the manifest says ${manifest.version}` });
  if (manifest.code !== (pkg.code !== undefined)) errors.push({ path: 'manifest.code', message: manifest.code ? `says there is code, but ${CODE_FILE} is missing` : `says there is no code, but there is ${CODE_FILE}` });
  if (template.layout.kind === 'scene' && pkg.code === undefined) errors.push({ path: 'template.layout.scene', message: 'names a scene, but the package has no code to draw it' });
  if (pkg.code !== undefined) for (const p of codeProblems(pkg.code)) errors.push({ path: CODE_FILE, message: p });
  for (const [i, s] of (template.sounds ?? []).entries()) if (!pkg.files[s.file]) errors.push({ path: `template.sounds.${i}.file`, message: `"${s.file}" is not in the package` });
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { manifest, template, ...(pkg.code !== undefined ? { code: pkg.code } : {}), files: pkg.files } };
}

/** Whether version a is newer than b (x.y.z). */
export function newer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x![i] !== y![i]) return (x![i] ?? 0) > (y![i] ?? 0);
  return false;
}

/** A built-in template as a package: its definition, made by Kynepix, with no code. */
export function builtinPackage(template: Template, appVersion: string): CheckedPackage {
  const plain = { ...template } as Template & { $schema?: string };
  delete plain.$schema;
  return {
    manifest: { format: KXT_FORMAT, id: template.id, name: template.name, version: template.version, description: template.description, author: { name: 'Kynepix' }, api: TEMPLATE_API, app: appVersion, code: false },
    template: plain,
    files: {},
  };
}

/** A package's code as a classic script for the sandbox's worker: its `export default` becomes what the runtime calls, in a scope of its own. */
export function codeAsScript(code: string): string {
  return `;(function () {\n'use strict';\n${code.replace(/^(\s*)export\s+default\b/m, '$1self.__kynepixTemplate =')}\n})();\n`;
}
