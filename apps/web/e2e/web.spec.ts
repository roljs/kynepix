// The web app in Chromium (specs/web-app, and the browser scenarios of photo-import, project-storage and video-export).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { clickTrack, ffprobe, hasFfprobe, makeEnv, photoFolder, TWELVE } from '../../desktop/e2e/helpers';

test.describe.configure({ timeout: 600_000 }); // exports are slow on CPU-only CI machines

/** The browser has no save dialog, like Firefox, Safari and phones. */
const withoutSaveDialog = (page: Page) => page.addInitScript(() => void Reflect.deleteProperty(window, 'showSaveFilePicker'));

/** The save dialog answers with a file in the browser's private storage, which the test can read. */
const withSaveDialog = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(window, { showSaveFilePicker: async (o: { suggestedName: string }) => (await navigator.storage.getDirectory()).getFileHandle(o.suggestedName, { create: true }) });
  });

async function choose(page: Page, button: string | RegExp, files: string | string[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(files);
}

async function newProject(page: Page, photos: string[]) {
  await page.getByRole('button', { name: 'New project' }).click();
  await choose(page, 'Add photos…', photos);
  await expect(page.getByTestId('import-report')).toContainText(`Added ${photos.length} photos`, { timeout: 60_000 });
}

/** A 15-second video at 720p, 24 fps. */
async function shortVideo(page: Page) {
  await page.getByLabel('Project name').fill('Trip');
  await page.getByLabel('Time on each photo in seconds').fill('1');
  await page.getByLabel('Video length in seconds').fill('15');
  await smallExport(page);
}

async function smallExport(page: Page) {
  await expect(page.getByTestId('preset-status')).not.toHaveText(/Checking/, { timeout: 120_000 });
  await page.getByLabel('Resolution').selectOption('720p');
  await page.getByLabel('Frame rate').selectOption('24');
}

const storedFiles = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('kynepix');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('files').objectStore('files').count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
  );

/** Names and sizes in the browser's private file system. */
const privateFiles = (page: Page) =>
  page.evaluate(async () => {
    const out: Array<[string, number]> = [];
    const root = (await navigator.storage.getDirectory()) as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemFileHandle> };
    for await (const f of root.values()) out.push([f.name, (await f.getFile()).size]);
    return out;
  });

const offlineReady = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready));

// Scenarios: Make a video in the browser, Watch the network, Browser without a save dialog
test('makes a video with music, downloads it, and sends nothing', async ({ page, context }) => {
  const requests: string[] = [];
  context.on('request', (r) => {
    if (/^(blob|data):/.test(r.url())) return;
    if (r.method() !== 'GET' || r.postData() || new URL(r.url()).origin !== 'http://localhost:5175') requests.push(`${r.method()} ${r.url()}`);
  });
  const env = makeEnv();
  await withoutSaveDialog(page);
  await page.goto('/');
  await newProject(page, TWELVE.slice(0, 6));
  await choose(page, 'Add music…', clickTrack(path.join(env.files, 'click.wav'), 16));
  await expect(page.getByTestId('music-name')).toContainText('120 BPM', { timeout: 60_000 });
  await expect(page.getByTestId('music-pace')).toContainText('6 photos in 0:16');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByTestId('time')).not.toHaveText(/^0:00/, { timeout: 15_000 });
  await page.getByLabel('Project name').fill('By the sea');
  await smallExport(page);

  const download = page.waitForEvent('download', { timeout: 540_000 });
  await page.getByRole('button', { name: 'Export video…' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('By the sea.mp4');
  await expect(page.getByTestId('export-message')).toContainText('Downloaded By the sea.mp4');
  const saved = path.join(env.files, 'out.mp4');
  await file.saveAs(saved);
  expect(readFileSync(saved).subarray(4, 8).toString()).toBe('ftyp');
  if (hasFfprobe()) {
    const p = ffprobe(saved);
    expect([p.width, p.height, p.frames]).toEqual([1280, 720, 16 * 24]);
    expect(p.streams).toEqual(expect.arrayContaining(['video:h264', 'audio:aac']));
  }
  expect(requests).toEqual([]);

  // The policy refuses other addresses even if something tried.
  const refused = await page.evaluate(() =>
    fetch('https://example.com/', { mode: 'no-cors' }).then(
      () => false,
      () => true,
    ),
  );
  expect(refused).toBe(true);
});

// Scenarios: Open without a connection, Reopen in the browser
test('opens, plays and exports a project without a connection', async ({ page, context }) => {
  await withSaveDialog(page);
  await page.goto('/');
  await newProject(page, TWELVE.slice(0, 5));
  await shortVideo(page);
  await offlineReady(page);
  await page.close();

  await context.setOffline(true);
  const later = await context.newPage();
  await withSaveDialog(later);
  await later.goto('/');
  await later.getByRole('button', { name: 'Open Trip' }).click();
  await expect(later.locator('.photo.ready')).toHaveCount(5, { timeout: 60_000 });
  await expect(later.getByTestId('time')).toHaveText('0:00 / 0:15');
  await expect(later.getByLabel('Resolution')).toHaveValue('720p');
  await later.getByRole('button', { name: 'Play' }).click();
  await expect(later.getByTestId('time')).not.toHaveText(/^0:00/, { timeout: 15_000 });
  await later.getByRole('button', { name: 'Export video…' }).click();
  await expect(later.getByTestId('export-message')).toHaveText('Saved Trip.mp4', { timeout: 540_000 });
  const files = await privateFiles(later);
  expect(files.map(([name]) => name)).toEqual(['Trip.mp4']);
  expect(files[0]![1]).toBeGreaterThan(50_000);
});

// Scenarios: Cancel in a browser, Leave during an export
for (const dialog of [true, false]) {
  test(`a cancelled export leaves nothing behind ${dialog ? 'in the chosen file' : 'without a save dialog'}`, async ({ page }) => {
    await (dialog ? withSaveDialog(page) : withoutSaveDialog(page));
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.suggestedFilename()));
    await page.goto('/');
    await newProject(page, TWELVE.slice(0, 5));
    await shortVideo(page);
    await page.getByRole('button', { name: 'Export video…' }).click();
    await expect(page.getByTestId('export-progress')).toContainText(/[1-9]\d?%/, { timeout: 120_000 });
    const asked = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
    expect(await asked()).toBe(true);
    await page.getByRole('button', { name: 'Cancel export' }).click();
    await expect(page.getByTestId('export-message')).toHaveText('Export cancelled. No file was saved.');
    expect(await asked()).toBe(false);
    expect(await privateFiles(page)).toEqual([]);
    expect(downloads).toEqual([]);
  });
}

// Scenario: Disk full, in a browser
test('a full disk fails the export with a clear message and leaves nothing', async ({ page }) => {
  await withSaveDialog(page);
  await page.addInitScript(() => {
    const write = FileSystemWritableFileStream.prototype.write;
    let written = 0;
    FileSystemWritableFileStream.prototype.write = function (chunk) {
      written += (chunk as unknown as { data: Uint8Array }).data.length;
      return written > 100_000 ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : write.call(this, chunk);
    };
  });
  await page.goto('/');
  await newProject(page, TWELVE.slice(0, 5));
  await shortVideo(page);
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toContainText('The disk is full', { timeout: 540_000 });
  expect(await privateFiles(page)).toEqual([]);
});

// Scenario: A folder in the browser
test('a folder adds its 20 photos and ignores 3 other files', async ({ page }) => {
  const env = makeEnv();
  const folder = path.join(env.files, 'trip');
  photoFolder(folder, 20, ['notes.txt', 'movie.mov', 'list.csv']);
  await page.goto('/');
  await page.getByRole('button', { name: 'New project' }).click();
  await choose(page, 'Add a folder…', folder);
  await expect(page.getByTestId('photo-count')).toHaveText('20 photos', { timeout: 60_000 });
  await expect(page.getByTestId('import-report')).toContainText('Ignored 3 files');
});

// Scenario: Delete the last project with a photo
test('photos are stored once and removed with the last project that uses them', async ({ page }) => {
  await page.goto('/');
  await newProject(page, TWELVE.slice(0, 5));
  await page.getByRole('button', { name: 'My projects' }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  const cards = page.locator('.project-card');
  await expect(cards).toHaveCount(2);
  expect(await storedFiles(page)).toBe(5);
  for (const left of [1, 0]) {
    await cards.first().getByRole('button', { name: 'Delete' }).click();
    await cards.first().getByRole('button', { name: 'Delete project' }).click();
    await expect(cards).toHaveCount(left);
    await expect.poll(() => storedFiles(page)).toBe(left ? 5 : 0);
  }
});

// Scenario: Storage cleared
test('photos the browser has removed are listed and found again', async ({ page }) => {
  const env = makeEnv();
  const folder = path.join(env.files, 'photos');
  const photos = photoFolder(folder, 6);
  await page.goto('/');
  await newProject(page, photos);
  await page.getByRole('button', { name: 'My projects' }).click();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('kynepix');
        open.onsuccess = () => {
          const tx = open.result.transaction('files', 'readwrite');
          tx.objectStore('files').clear();
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );
  await page.getByRole('button', { name: /^Open My video/ }).click();
  await expect(page.getByTestId('missing-files')).toContainText('6 photos are no longer in the browser’s storage');
  await choose(page, 'Locate folder…', folder);
  await expect(page.locator('.photo.ready')).toHaveCount(6, { timeout: 60_000 });
  await expect(page.getByTestId('missing-files')).toHaveCount(0);
  await expect.poll(() => storedFiles(page)).toBe(6);
});

// Scenario: Add to the home screen
// Scenario: Updates
test('says when a new version is ready, and switches to it when asked', async ({ page }) => {
  await page.goto('/');
  await offlineReady(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await expect(page.locator('#update-ready')).toHaveCount(0);
  // The server now has another version of the app: the same file with another version name, the same length.
  const file = path.resolve(import.meta.dirname, '../dist/sw.js');
  const original = readFileSync(file, 'utf8');
  writeFileSync(file, original.replace(/kynepix-\$\{"([0-9a-f])/, (_, c: string) => `kynepix-\${"${c === '0' ? '1' : '0'}`));
  try {
    await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update()));
  } finally {
    writeFileSync(file, original);
  }
  const bar = page.locator('#update-ready');
  await expect(bar).toContainText('A new version of Kynepix is ready.', { timeout: 30_000 });
  const reloaded = page.waitForEvent('load');
  await bar.getByRole('button', { name: 'Use it now' }).click();
  await reloaded;
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  await expect(page.locator('#update-ready')).toHaveCount(0);
  expect(await page.evaluate(async () => !(await navigator.serviceWorker.getRegistration())!.waiting)).toBe(true);
});

test('can be installed', async ({ page, context }) => {
  await page.goto('/');
  await offlineReady(page);
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send('Page.getAppManifest');
  expect(manifest.errors).toEqual([]);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Playwright's windows are private ones, where nothing can be installed. That must be the only obstacle.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
});

// Scenario: No private storage
test('says so when the browser does not let it keep files', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('denied', 'SecurityError');
    };
  });
  await page.goto('/');
  await expect(page.getByTestId('unsupported')).toContainText('your projects could not be saved');
});
