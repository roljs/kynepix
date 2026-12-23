// The studio's bridge on browser APIs (design Decision 1).
import { parseProject, type Project } from '@kynepix/core';
import type { KynepixBridge, ProjectSummary } from '@kynepix/studio/bridge';
import { AUDIO_EXTENSIONS, isPhotoPath, PHOTO_EXTENSIONS } from '@kynepix/studio/importRules';
import { Db } from './db';
import { createExports } from './exports';
import { keysOf, WebFiles } from './files';
import { canPickFolders, depthOf, pickFiles } from './pick';

declare const __APP_VERSION__: string;

export class UnsupportedBrowserError extends Error {}

const PHOTOS = [...PHOTO_EXTENSIONS, 'image/jpeg', 'image/png', 'image/heic', 'image/heif'].join(',');
const MUSIC = [...AUDIO_EXTENSIONS, 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav'].join(',');
/** The desktop app looks this many folders deep for missing files. */
const RELINK_DEPTH = 2;

async function openStorage(): Promise<Db> {
  if (!window.isSecureContext) throw new UnsupportedBrowserError('Kynepix only works at a secure address. Open it at an address that starts with https://.');
  if (typeof OffscreenCanvas === 'undefined' || typeof navigator.storage?.getDirectory !== 'function')
    throw new UnsupportedBrowserError('This browser is too old for Kynepix. Update it, or use a current version of Chrome, Edge, Firefox or Safari.');
  try {
    return await Db.open();
  } catch {
    throw new UnsupportedBrowserError(
      'This browser does not let Kynepix keep files on this device, so your projects could not be saved. Leave private browsing, or allow this site to store data, and open it again.',
    );
  }
}

function read(raw: unknown): Project {
  const r = parseProject(raw);
  if (!r.ok) throw new Error(`The project cannot be opened: ${r.error}`);
  return r.project;
}

function dataUrl(jpeg: Uint8Array): string {
  let s = '';
  for (const b of jpeg) s += String.fromCharCode(b);
  return `data:image/jpeg;base64,${btoa(s)}`;
}

const folderOf = (f: File) => f.webkitRelativePath.split('/')[0]!;

export async function createWebBridge(): Promise<KynepixBridge> {
  const db = await openStorage();
  const files = new WebFiles(db);
  void files.tidy().catch(() => undefined);
  const folders = canPickFolders();
  const smallDevice = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;

  const load = async (id: string) => {
    const raw = await db.get('projects', id);
    if (!raw) throw new Error('This project is no longer in the browser’s storage.');
    return read(raw);
  };

  let beforeClose: (() => Promise<void>) | undefined;
  // There is no telling whether a hidden page comes back: phones close it without a word.
  const flush = () => void beforeClose?.().catch(() => undefined);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  return {
    host: { kind: 'web', folders, smallDevice },
    appVersion: () => Promise.resolve(__APP_VERSION__),
    pickPhotos: async () => files.register(await pickFiles({ accept: PHOTOS, multiple: true })),
    async pickPhotoFolder() {
      const all = (await pickFiles({ folder: true })).filter((f) => depthOf(f) === 0);
      if (!all.length) return null;
      const photos = all.filter((f) => isPhotoPath(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      return { folder: folderOf(all[0]!), photos: await files.register(photos), ignored: all.length - photos.length };
    },
    pickMusic: async () => (await files.register(await pickFiles({ accept: MUSIC })))[0] ?? null,
    readFile: (p) => files.read(p),
    fingerprint: (p) => files.fingerprint(p),
    exists: (paths) => files.exists(paths),
    async relink(wanted) {
      const chosen = await pickFiles(folders ? { folder: true } : { multiple: true });
      if (!chosen.length) return null;
      return {
        folder: folders ? folderOf(chosen[0]!) : '',
        found: await files.find(folders ? chosen.filter((f) => depthOf(f) <= RELINK_DEPTH) : chosen, wanted),
      };
    },
    projects: {
      async list() {
        const out: ProjectSummary[] = [];
        for (const raw of await db.all('projects')) {
          const r = parseProject(raw);
          if (!r.ok) continue;
          const { id, name, updatedAt, photos } = r.project;
          const thumb = await db.get('thumbnails', id);
          out.push({ id, name, updatedAt, photoCount: photos.length, thumbnail: thumb && dataUrl(thumb) });
        }
        return out.sort((a, b) => b.updatedAt - a.updatedAt);
      },
      load,
      save(project) {
        const r = parseProject(project);
        return r.ok ? db.put('projects', project) : Promise.reject(new Error(`refusing to save an invalid project: ${r.error}`));
      },
      saveThumbnail: (id, jpeg) => db.put('thumbnails', jpeg, id),
      async rename(id, name) {
        const renamed = { ...(await load(id)), name, updatedAt: Date.now() };
        await db.put('projects', renamed);
        return renamed;
      },
      async duplicate(id) {
        const p = await load(id);
        const now = Date.now();
        const copy = { ...p, id: crypto.randomUUID(), name: `${p.name} copy`.slice(0, 120), createdAt: now, updatedAt: now };
        await db.put('projects', copy);
        const thumb = await db.get('thumbnails', id);
        if (thumb) await db.put('thumbnails', thumb, copy.id);
        return copy;
      },
      async remove(id) {
        const keys = await load(id).then(keysOf, () => []);
        await db.delete('projects', [id]);
        await db.delete('thumbnails', [id]);
        await files.release(keys);
      },
    },
    export: createExports(smallDevice),
    templates: {
      list: () => db.all('templates'),
      save: (id, kxt) => db.put('templates', kxt, id),
      remove: (id) => db.delete('templates', [id]),
      async pick() {
        // Phones may grey out files of a kind they do not know: there, any file can be chosen, and the studio checks it.
        const [file] = await pickFiles({ accept: smallDevice ? undefined : '.kxt,.md,.txt' });
        return file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null;
      },
      async saveAs(fileName, bytes) {
        const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return true;
      },
    },
    onBeforeClose(handler) {
      beforeClose = handler;
    },
  };
}
