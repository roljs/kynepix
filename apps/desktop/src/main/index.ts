import { app, BrowserWindow, ipcMain, session } from 'electron';
import path from 'node:path';
import { scriptedDialogs, systemDialogs } from './dialogs';
import { createServices, registerIpc, type MainServices } from './ipc';

// Tests point the app at a throwaway data folder.
if (process.env.KYNEPIX_USER_DATA) app.setPath('userData', process.env.KYNEPIX_USER_DATA);

// Tests on machines without a GPU (CI) use a software rasteriser for WebGL.
// Real users never set this.
if (process.env.KYNEPIX_SOFTWARE_GL === '1' && process.platform !== 'darwin') {
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

/** How long a closing window may take to save before it is closed anyway. */
const FLUSH_TIMEOUT_MS = 10_000;

/** The user is quitting the app, not only closing its window (on a Mac these differ). */
let quitting = false;
let mainWindow: BrowserWindow | undefined;
let services: MainServices | undefined;

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'Kynepix',
    backgroundColor: '#0b0d12',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // No spell-check dictionaries: Electron would download them.
      spellcheck: false,
    },
  });
  // Nothing in the app navigates away or opens windows.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Let the UI save pending changes before the window goes away (specs/project-storage: Automatic saving).
  let flushed = false;
  win.on('close', (e) => {
    if (flushed) return;
    e.preventDefault();
    const done = () => {
      flushed = true;
      clearTimeout(timer);
      ipcMain.removeListener('app:flushed', onFlushed);
      // An export still running is cancelled, and its partial file removed, before the app goes away.
      // Saves already under way are finished first.
      void Promise.allSettled([services?.writer.abortAll(), services?.store.idle()]).then(() => {
        if (!win.isDestroyed()) win.close();
        // Holding the window open to save stopped the quit; go on with it.
        if (quitting) app.quit();
      });
    };
    const onFlushed = (ev: Electron.IpcMainEvent) => {
      if (ev.sender === win.webContents) done();
    };
    // A slow computer can be busy with a new video for some seconds before it answers.
    const timer = setTimeout(done, FLUSH_TIMEOUT_MS);
    ipcMain.on('app:flushed', onFlushed);
    win.webContents.send('app:flush');
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = undefined;
  });
  void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  return win;
}

void app.whenReady().then(() => {
  // Kynepix never uses the network: photos and data derived from them stay on
  // the device (specs/photo-import). Requests other than to local files are refused.
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const local = /^(file|devtools|blob|data|chrome-extension):/.test(details.url);
    if (!local) console.warn(`[kynepix] blocked network request to ${details.url}`);
    callback({ cancel: !local });
  });
  // Electron downloads spell-check dictionaries from Google unless told not to.
  session.defaultSession.setSpellCheckerEnabled(false);
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages([]);
  if (process.env.KYNEPIX_OFFLINE === '1') session.defaultSession.enableNetworkEmulation({ offline: true });
  const testDialogs = process.env.KYNEPIX_TEST_DIALOGS;
  services = createServices(testDialogs ? scriptedDialogs(testDialogs) : systemDialogs(() => mainWindow), app.getPath('userData'), {
    failWritesAfterBytes: process.env.KYNEPIX_TEST_DISK_FULL_AFTER ? Number(process.env.KYNEPIX_TEST_DISK_FULL_AFTER) : undefined,
  });
  registerIpc(services);
  mainWindow = createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
  });
});

app.on('before-quit', () => {
  quitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
