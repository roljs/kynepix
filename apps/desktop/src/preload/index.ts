import { contextBridge } from 'electron';

/** The narrow, typed bridge between the UI and the main process. Grows as features need it. */
const kynepix = {
  platform: process.platform,
};

export type KynepixBridge = typeof kynepix;

contextBridge.exposeInMainWorld('kynepix', kynepix);
