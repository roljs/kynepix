// Main-process side of the bridge (shared/bridge.ts). The UI only reaches
// files the user chose, or that belong to a project they opened.
import { app, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Fingerprint, Project } from '@kynepix/core';
import type { Dialogs } from './dialogs';
import { ExportWriter } from './exportWriter';
import { existing, FileAccess, fingerprint, photosInFolder, relink } from './files';
import { ProjectsStore } from './projectsStore';
import { readTemplateFile, TemplatesStore, watchFolder } from './templatesStore';
import type { FSWatcher } from 'node:fs';

export interface MainServices {
  dialogs: Dialogs;
  store: ProjectsStore;
  access: FileAccess;
  writer: ExportWriter;
  templates: TemplatesStore;
}

export function createServices(dialogs: Dialogs, dataDir: string, test: { failWritesAfterBytes?: number } = {}): MainServices {
  const writer = test.failWritesAfterBytes !== undefined ? new ExportWriter(diskFillingAfter(test.failWritesAfterBytes)) : new ExportWriter();
  return { dialogs, store: new ProjectsStore(path.join(dataDir, 'projects')), access: new FileAccess(), writer, templates: new TemplatesStore(path.join(dataDir, 'templates')) };
}

/** Test double: a disk that is full after `limit` bytes of export data. */
export function diskFillingAfter(limit: number): ConstructorParameters<typeof ExportWriter>[0] {
  let written = 0;
  return {
    rename: fs.rename,
    rm: fs.rm,
    async open(p, flags) {
      const h = await fs.open(p, flags);
      const write = h.write.bind(h) as (b: Uint8Array, o: number, l: number, pos: number) => Promise<{ bytesWritten: number }>;
      return new Proxy(h, {
        get(target, prop, receiver) {
          if (prop === 'write')
            return async (b: Uint8Array, o: number, l: number, pos: number) => {
              if (written + l > limit) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
              written += l;
              return write(b, o, l, pos);
            };
          const v = Reflect.get(target, prop, receiver) as unknown;
          return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
        },
      });
    },
  } as ConstructorParameters<typeof ExportWriter>[0];
}

function allowProjectFiles(access: FileAccess, p: Project) {
  access.allow(p.photos.map((x) => x.path));
  if (p.music) access.allow([p.music.path]);
}

export function registerIpc(s: MainServices) {
  const destinations = new Set<string>();
  const handle = <A extends unknown[], R>(channel: string, fn: (...args: A) => Promise<R> | R) =>
    ipcMain.handle(channel, (_e: IpcMainInvokeEvent, ...args: unknown[]) => fn(...(args as A)));
  const checkAllowed = (p: string) => {
    if (!s.access.isAllowed(p)) throw new Error(`Kynepix may not read ${p}: it was not chosen by the user`);
  };

  handle('app:version', () => app.getVersion());
  handle('photos:pick', async () => {
    const paths = await s.dialogs.openPhotos();
    s.access.allow(paths);
    return paths;
  });
  handle('photos:pickFolder', async () => {
    const folder = await s.dialogs.openFolder('Add a folder of photos');
    if (!folder) return null;
    const r = await photosInFolder(folder);
    s.access.allow(r.photos);
    return { folder, ...r };
  });
  handle('music:pick', async () => {
    const p = await s.dialogs.openMusic();
    if (p) s.access.allow([p]);
    return p;
  });
  handle('file:read', (p: string) => s.access.read(p));
  handle('file:fingerprint', (p: string) => {
    checkAllowed(p);
    return fingerprint(p);
  });
  handle('file:exists', (paths: string[]) => {
    paths.forEach(checkAllowed);
    return existing(paths);
  });
  handle('file:relink', async (wanted: Array<{ id: string; fingerprint: Fingerprint }>) => {
    const folder = await s.dialogs.openFolder('Locate the missing files');
    if (!folder) return null;
    const found = await relink(folder, wanted);
    s.access.allow(Object.values(found));
    return { folder, found };
  });

  handle('projects:list', () => s.store.list());
  handle('projects:load', async (id: string) => {
    const p = await s.store.load(id);
    allowProjectFiles(s.access, p);
    return p;
  });
  handle('projects:save', (p: Project) => s.store.save(p));
  handle('projects:saveThumbnail', (id: string, jpeg: Uint8Array) => s.store.saveThumbnail(id, jpeg));
  handle('projects:rename', (id: string, name: string) => s.store.rename(id, name, Date.now()));
  handle('projects:duplicate', async (id: string) => {
    const p = await s.store.load(id);
    const copy = await s.store.duplicate(id, randomUUID(), `${p.name} copy`.slice(0, 120), Date.now());
    return copy;
  });
  handle('projects:remove', (id: string) => s.store.delete(id));

  handle('export:chooseDestination', async (defaultName: string, folder?: string) => {
    const safe = defaultName.replace(/[<>:"/\\|?*]/g, '_').trim() || 'Kynepix video';
    const dir = folder ?? app.getPath('videos');
    let chosen = await s.dialogs.saveVideo(path.join(dir, `${safe}.mp4`));
    if (!chosen) return null;
    if (!/\.mp4$/i.test(chosen)) {
      // The save dialog checked the name without the extension, so check the real one here.
      chosen += '.mp4';
      const [exists] = await existing([chosen]);
      if (exists && !(await s.dialogs.confirmReplace(chosen))) return null;
    }
    destinations.add(path.resolve(chosen));
    return chosen;
  });
  handle('export:begin', (dest: string) => {
    if (!destinations.has(path.resolve(dest))) throw new Error('export destination was not chosen by the user');
    return s.writer.begin(dest);
  });
  handle('export:write', (id: number, position: number, data: Uint8Array) => s.writer.write(id, position, data));
  handle('export:finish', (id: number) => s.writer.finish(id));
  handle('export:abort', (id: number) => s.writer.abort(id));
  handle('export:reveal', (p: string) => {
    if (destinations.has(path.resolve(p))) shell.showItemInFolder(p);
  });

  handle('templates:list', () => s.templates.list());
  handle('templates:save', (id: string, bytes: Uint8Array) => s.templates.save(id, bytes));
  handle('templates:remove', (id: string) => s.templates.remove(id));
  handle('templates:pick', async () => {
    const file = await s.dialogs.openTemplate();
    return file ? readTemplateFile(file) : null;
  });
  handle('templates:saveAs', async (fileName: string, bytes: Uint8Array) => {
    const file = await s.dialogs.saveTemplate(path.join(app.getPath('documents'), path.basename(fileName)));
    if (!file) return false;
    await fs.writeFile(file, bytes);
    return true;
  });
  // Development mode: one folder at a time, its files sent to the window that asked whenever they change.
  let watching: FSWatcher | undefined;
  ipcMain.handle('templates:develop', async (e) => {
    const folder = await s.dialogs.openFolder('Choose the folder of a template');
    if (!folder) return null;
    watching?.close();
    const sender = e.sender;
    watching = watchFolder(
      folder,
      (files) => !sender.isDestroyed() && sender.send('templates:files', files),
      (message) => !sender.isDestroyed() && sender.send('templates:files', { problem: message }),
    );
    sender.once('destroyed', () => watching?.close());
    return folder;
  });
  handle('templates:stopDeveloping', () => {
    watching?.close();
    watching = undefined;
  });
}
