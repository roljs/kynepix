// The templates the studio offers (specs/template-packages): the built-in
// catalog (specs/template-definition: Built-in template catalog), the ones the
// user imported from `.kxt` files, and one in development. Imported templates
// are checked before they are kept, and their code runs only in the sandbox.
import { buildCatalog, builtinPackage, checkPackage, newer, packageFromFiles, readKxt, readKxtText, writeKxt, type CheckedPackage, type KxtResult, type Template } from '@kynepix/core';
import { provideTemplateCode } from '@kynepix/renderer-three';
import assemblyPoint from '@kynepix/templates/assembly-point.json';
import collagePlane from '@kynepix/templates/collage-plane.json';
import endlessStairs from '@kynepix/templates/endless-stairs.json';
import flock from '@kynepix/templates/flock.json';
import infiniteZoom from '@kynepix/templates/infinite-zoom.json';
import kineticMosaic from '@kynepix/templates/kinetic-mosaic.json';
import mobile from '@kynepix/templates/mobile.json';
import pointCloud from '@kynepix/templates/point-cloud.json';
import shapeshifter from '@kynepix/templates/shapeshifter.json';
import { useSyncExternalStore } from 'react';
import type { KynepixBridge } from '../bridge';

export const catalog = buildCatalog([
  { source: 'collage-plane.json', data: collagePlane },
  { source: 'kinetic-mosaic.json', data: kineticMosaic },
  { source: 'assembly-point.json', data: assemblyPoint },
  { source: 'mobile.json', data: mobile },
  { source: 'endless-stairs.json', data: endlessStairs },
  { source: 'infinite-zoom.json', data: infiniteZoom },
  { source: 'flock.json', data: flock },
  { source: 'shapeshifter.json', data: shapeshifter },
  { source: 'point-cloud.json', data: pointCloud },
]);
for (const p of catalog.problems) console.error(`Template ${p.source} is invalid and hidden:`, p.errors.map((e) => `${e.path}: ${e.message}`).join('; '));

/** A template from a file, kept on this device. */
export interface ImportedTemplate {
  pkg: CheckedPackage;
  /** The package file as kept. */
  bytes: Uint8Array;
  /** SHA-256 of the file, in hex. */
  hash: string;
  /** In development mode: read from a folder, kept only while the app runs. */
  development?: boolean;
}

const imported = new Map<string, ImportedTemplate>();
let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Re-renders when templates are imported, updated or removed. */
export function useTemplateVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

export const isBuiltIn = (id: string) => catalog.templates.some((t) => t.id === id);
export const importedTemplate = (id: string) => imported.get(id);
export const templateById = (id: string): Template | undefined => catalog.templates.find((t) => t.id === id) ?? imported.get(id)?.pkg.template;

/** Every template: the built-in ones first, then the imported ones by name. */
export function allTemplates(): Template[] {
  return [...catalog.templates, ...[...imported.values()].map((i) => i.pkg.template).sort((a, b) => a.name.localeCompare(b.name))];
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const namespaceOf = (t: Template) => (t.layout.kind === 'scene' ? t.layout.scene.split('/')[0]! : undefined);

function register(entry: ImportedTemplate) {
  const old = imported.get(entry.pkg.template.id);
  const oldNs = old && namespaceOf(old.pkg.template);
  if (oldNs) provideTemplateCode(oldNs, undefined);
  imported.set(entry.pkg.template.id, entry);
  const ns = namespaceOf(entry.pkg.template);
  if (ns) provideTemplateCode(ns, entry.pkg.code, entry.pkg.files);
  changed();
}

let appVersion = '0.0.0';

/** Loads the templates kept on this device. One that no longer passes the checks stays hidden. */
export async function loadImported(bridge: KynepixBridge) {
  appVersion = await bridge.appVersion();
  for (const bytes of await bridge.templates.list()) {
    const r = readKxt(bytes);
    const c = r.ok ? checkPackage(r.value, appVersion) : r;
    if (!c.ok) {
      console.error('An imported template is invalid and hidden:', c.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
      continue;
    }
    if (isBuiltIn(c.value.template.id)) continue;
    register({ pkg: c.value, bytes, hash: await sha256(bytes) });
  }
}

const isText = (name: string, bytes: Uint8Array) => /\.(md|markdown|txt)$/i.test(name) || !(bytes[0] === 0x50 && bytes[1] === 0x4b);

/** A template read from a file, or from text pasted in, checked and ready to add. */
export function readTemplate(name: string, bytes: Uint8Array): KxtResult<CheckedPackage> {
  const r = isText(name, bytes) ? readKxtText(new TextDecoder().decode(bytes)) : readKxt(bytes);
  if (!r.ok) return r;
  const c = checkPackage(r.value, appVersion);
  if (!c.ok) return c;
  const { template } = c.value;
  if (isBuiltIn(template.id)) return { ok: false, errors: [{ path: 'template.id', message: `"${template.id}" is a template that comes with Kynepix; give yours an id of its own` }] };
  const ns = namespaceOf(template);
  const clash = ns && [...imported.values()].find((i) => i.pkg.template.id !== template.id && namespaceOf(i.pkg.template) === ns);
  if (clash) return { ok: false, errors: [{ path: 'template.layout.scene', message: `"${ns}" is already used by the template ${clash.pkg.template.name}` }] };
  return c;
}

/** What adding a template would do, for the user to confirm. */
export function importEffect(pkg: CheckedPackage): { replaces?: ImportedTemplate; older: boolean } {
  const replaces = imported.get(pkg.template.id);
  return { replaces, older: !!replaces && newer(replaces.pkg.template.version, pkg.template.version) };
}

/** Keeps a checked template on this device and offers it at once. */
export async function addTemplate(bridge: KynepixBridge, pkg: CheckedPackage): Promise<ImportedTemplate> {
  const bytes = writeKxt(pkg);
  await bridge.templates.save(pkg.template.id, bytes);
  const entry = { pkg, bytes, hash: await sha256(bytes) };
  register(entry);
  return entry;
}

export async function removeTemplate(bridge: KynepixBridge, id: string) {
  const entry = imported.get(id);
  if (!entry) return;
  if (!entry.development) await bridge.templates.remove(id);
  imported.delete(id);
  const ns = namespaceOf(entry.pkg.template);
  if (ns) provideTemplateCode(ns, undefined);
  changed();
}

/** Any template as a file to share: an imported one as it was kept, a built-in one as its definition. */
export function templateFile(id: string): { fileName: string; bytes: Uint8Array } | undefined {
  const entry = imported.get(id);
  if (entry) return { fileName: `${id}.kxt`, bytes: entry.development ? writeKxt(entry.pkg) : entry.bytes };
  const builtin = catalog.templates.find((t) => t.id === id);
  return builtin && { fileName: `${id}.kxt`, bytes: writeKxt(builtinPackage(builtin, appVersion)) };
}

/** Development mode: the template in a folder, read again whenever it changes. Problems are shown, not thrown. */
export function developFrom(files: Record<string, Uint8Array>): KxtResult<CheckedPackage> {
  const r = packageFromFiles(files);
  const c = r.ok ? checkPackage(r.value, appVersion) : r;
  if (!c.ok) return c;
  if (isBuiltIn(c.value.template.id)) return { ok: false, errors: [{ path: 'template.id', message: `"${c.value.template.id}" is a template that comes with Kynepix` }] };
  const bytes = writeKxt(c.value);
  register({ pkg: c.value, bytes, hash: '', development: true });
  return c;
}

/** Decoded sounds of a template, by file, for the preview and the export. */
const decoded = new Map<string, Promise<Map<string, AudioBuffer>>>();
export function soundsOf(id: string): Promise<Map<string, AudioBuffer>> {
  const entry = imported.get(id);
  if (!entry?.pkg.template.sounds?.length) return Promise.resolve(new Map());
  const key = `${id}@${entry.hash || version}`;
  let sounds = decoded.get(key);
  if (!sounds) {
    sounds = (async () => {
      const context = new OfflineAudioContext(2, 1, 48_000);
      const out = new Map<string, AudioBuffer>();
      for (const s of entry.pkg.template.sounds!) {
        if (out.has(s.file)) continue;
        const bytes = entry.pkg.files[s.file];
        if (!bytes) continue;
        try {
          out.set(s.file, await context.decodeAudioData(bytes.slice().buffer));
        } catch {
          console.error(`The sound ${s.file} of ${entry.pkg.template.name} could not be read`);
        }
      }
      return out;
    })();
    decoded.set(key, sounds);
  }
  return sounds;
}
