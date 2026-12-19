import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('spike', {
  save: (name: string, data: Uint8Array | string): Promise<string> => ipcRenderer.invoke('spike:save', name, data),
  log: (line: string) => ipcRenderer.send('spike:log', line),
  done: (ok: boolean) => ipcRenderer.send('spike:done', ok),
});
