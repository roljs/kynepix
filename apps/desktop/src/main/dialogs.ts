// File dialogs. Tests replace the system dialogs with scripted answers: when
// KYNEPIX_TEST_DIALOGS names a folder, each dialog reads its answer from
// `<folder>/<kind>.json` (and deletes it), and records what it was asked in
// `<folder>/asked.log`. A missing answer is a cancelled dialog.
import { dialog, type BrowserWindow } from 'electron';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { AUDIO_EXTENSIONS, PHOTO_EXTENSIONS } from '@kynepix/studio/importRules';

export interface Dialogs {
  openPhotos(): Promise<string[]>;
  openFolder(title: string): Promise<string | null>;
  openMusic(): Promise<string | null>;
  /** Save dialog. Replacing an existing file is confirmed by the system dialog. */
  saveVideo(defaultPath: string): Promise<string | null>;
  /** Asks whether to replace a file the save dialog did not ask about. */
  confirmReplace(file: string): Promise<boolean>;
}

const ext = (list: readonly string[]) => list.map((e) => e.slice(1));

export function systemDialogs(win: () => BrowserWindow | undefined): Dialogs {
  const parent = () => win() as BrowserWindow;
  return {
    async openPhotos() {
      const r = await dialog.showOpenDialog(parent(), {
        title: 'Add photos',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Photos', extensions: ext(PHOTO_EXTENSIONS) }],
      });
      return r.canceled ? [] : r.filePaths;
    },
    async openFolder(title) {
      const r = await dialog.showOpenDialog(parent(), { title, properties: ['openDirectory'] });
      return r.canceled ? null : (r.filePaths[0] ?? null);
    },
    async openMusic() {
      const r = await dialog.showOpenDialog(parent(), {
        title: 'Add music',
        properties: ['openFile'],
        filters: [
          { name: 'Music', extensions: ext(AUDIO_EXTENSIONS) },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      return r.canceled ? null : (r.filePaths[0] ?? null);
    },
    async saveVideo(defaultPath) {
      const r = await dialog.showSaveDialog(parent(), {
        title: 'Export video',
        defaultPath,
        filters: [{ name: 'MP4 video', extensions: ['mp4'] }],
        // Windows and macOS always ask before replacing; this makes Linux ask too.
        properties: ['showOverwriteConfirmation', 'createDirectory'],
      });
      return r.canceled || !r.filePath ? null : r.filePath;
    },
    async confirmReplace(file) {
      const r = await dialog.showMessageBox(parent(), {
        type: 'warning',
        message: `${path.basename(file)} already exists.`,
        detail: 'Do you want to replace it?',
        buttons: ['Replace', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
      });
      return r.response === 0;
    },
  };
}

export function scriptedDialogs(folder: string): Dialogs {
  const log = (line: string) => fs.appendFile(path.join(folder, 'asked.log'), `${line}\n`);
  async function answer<T>(kind: string): Promise<T | undefined> {
    const file = path.join(folder, `${kind}.json`);
    await log(kind);
    if (!existsSync(file)) return undefined;
    const value = JSON.parse(await fs.readFile(file, 'utf8')) as T;
    await fs.rm(file);
    return value;
  }
  return {
    openPhotos: async () => (await answer<string[]>('photos')) ?? [],
    openFolder: async () => (await answer<string>('folder')) ?? null,
    openMusic: async () => (await answer<string>('music')) ?? null,
    async saveVideo(defaultPath) {
      const a = await answer<{ path: string; replace?: boolean }>('save');
      if (!a) return null;
      await log(`save-default ${path.basename(defaultPath)}`);
      if (existsSync(a.path)) {
        // Behave like the system dialog: ask before replacing.
        await log(`replace? ${path.basename(a.path)}`);
        if (!a.replace) return null;
      }
      return a.path;
    },
    async confirmReplace(file) {
      await log(`replace? ${path.basename(file)}`);
      return (await answer<boolean>('replace')) ?? false;
    },
  };
}
