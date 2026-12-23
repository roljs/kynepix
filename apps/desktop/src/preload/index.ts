import { contextBridge, ipcRenderer } from 'electron';
import type { KynepixBridge } from '@kynepix/studio/bridge';

const call =
  <A extends unknown[], R>(channel: string) =>
  (...args: A) =>
    ipcRenderer.invoke(channel, ...args) as Promise<R>;

/** The narrow, typed bridge between the UI and the main process. */
const kynepix: KynepixBridge = {
  host: { kind: 'desktop', folders: true, smallDevice: false },
  appVersion: call('app:version'),
  pickPhotos: call('photos:pick'),
  pickPhotoFolder: call('photos:pickFolder'),
  pickMusic: call('music:pick'),
  readFile: call('file:read'),
  fingerprint: call('file:fingerprint'),
  exists: call('file:exists'),
  relink: call('file:relink'),
  projects: {
    list: call('projects:list'),
    load: call('projects:load'),
    save: call('projects:save'),
    saveThumbnail: call('projects:saveThumbnail'),
    rename: call('projects:rename'),
    duplicate: call('projects:duplicate'),
    remove: call('projects:remove'),
  },
  export: {
    chooseDestination: call('export:chooseDestination'),
    begin: call('export:begin'),
    write: call('export:write'),
    finish: call('export:finish'),
    abort: call('export:abort'),
    saved: (path) => ({ text: `Saved ${path}`, action: 'Show in folder' }),
    reveal: call('export:reveal'),
  },
  templates: {
    list: call('templates:list'),
    save: call('templates:save'),
    remove: call('templates:remove'),
    pick: call('templates:pick'),
    saveAs: call('templates:saveAs'),
    develop(onFiles) {
      ipcRenderer.removeAllListeners('templates:files');
      ipcRenderer.on('templates:files', (_e, files: Record<string, Uint8Array>) => onFiles(files));
      return ipcRenderer.invoke('templates:develop') as Promise<string | null>;
    },
    stopDeveloping: () => {
      ipcRenderer.removeAllListeners('templates:files');
      return ipcRenderer.invoke('templates:stopDeveloping') as Promise<void>;
    },
  },
  onBeforeClose(handler) {
    ipcRenderer.removeAllListeners('app:flush');
    ipcRenderer.on('app:flush', () => {
      void handler()
        .catch(() => undefined)
        .finally(() => ipcRenderer.send('app:flushed'));
    });
  },
};

contextBridge.exposeInMainWorld('kynepix', kynepix);
