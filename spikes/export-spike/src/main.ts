// Export spike - Electron main process. Opens a hidden window that runs the
// benchmark, saves the files it sends back, then quits with an exit code.
import { app, BrowserWindow, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const outArg = process.argv.find((a) => a.startsWith('--out='));
const outDir = path.resolve(outArg ? outArg.slice('--out='.length) : 'out');
const quick = process.argv.includes('--quick');
fs.mkdirSync(outDir, { recursive: true });

// Machines without a usable GPU (CI runners, this container) need Chromium's
// software rasteriser for WebGL. Real users never pass this.
// macOS runners cannot start SwiftShader (no Vulkan); they use the runner's own Metal device instead.
if (process.argv.includes('--software-gl') && process.platform !== 'darwin') {
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

ipcMain.handle('spike:save', (_e, name: string, data: Uint8Array | string) => {
  const safe = path.basename(name);
  fs.writeFileSync(path.join(outDir, safe), typeof data === 'string' ? data : Buffer.from(data));
  return path.join(outDir, safe);
});
ipcMain.on('spike:log', (_e, line: string) => console.log(line));
ipcMain.on('spike:done', (_e, ok: boolean) => {
  console.log(ok ? 'SPIKE OK' : 'SPIKE FAILED');
  app.exit(ok ? 0 : 1);
});

void app.whenReady().then(() => {
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error('renderer gone', d.reason);
    app.exit(2);
  });
  void win.loadFile(path.join(__dirname, 'renderer/index.html'), { query: quick ? { quick: '1' } : {} });
});
