// Export scenarios in the app (tasks 10.4, 11.5).
import { expect, test, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { answer, asked, hasFfprobe, launch, listDir, makeEnv, newProjectWithPhotos, TWELVE, type Env } from './helpers';

test.describe.configure({ timeout: 1_200_000 }); // exports are slow on CPU-only CI machines

let env: Env;
let out: string;
test.beforeEach(() => {
  env = makeEnv();
  out = path.join(env.files, 'out', 'Trip.mp4');
  mkdirSync(path.dirname(out));
});

/** A 5-photo, 15-second project set to export at 720p 24 fps. */
async function readyProject(page: Page) {
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 5));
  await page.getByLabel('Project name').fill('Trip');
  await page.getByLabel('Time on each photo in seconds').fill('1');
  await page.getByLabel('Video length in seconds').fill('15');
  await expect(page.getByTestId('time')).toHaveText('0:00 / 0:15');
  await expect(page.getByTestId('preset-status')).not.toHaveText(/Checking/, { timeout: 120_000 });
  await page.getByLabel('Resolution').selectOption('720p');
  await page.getByLabel('Frame rate').selectOption('24');
}

const percent = async (page: Page) => Number((await page.getByTestId('export-progress').innerText()).match(/(\d+)%/)?.[1] ?? 0);

// Scenario: Cancel mid-export
test('cancelling at 60 percent stops the export and leaves no file', async () => {
  const { app, page } = await launch(env);
  await readyProject(page);
  answer(env, 'save', { path: out });
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect.poll(() => percent(page), { timeout: 600_000, intervals: [250] }).toBeGreaterThanOrEqual(60);
  await page.getByRole('button', { name: 'Cancel export' }).click();
  await expect(page.getByTestId('export-message')).toHaveText('Export cancelled. No file was saved.');
  expect(listDir(path.dirname(out))).toEqual([]);
  await app.close();
});

// Scenario: Disk full
test('a full disk fails the export with a clear message and leaves no file', async () => {
  const { app, page } = await launch(env, { KYNEPIX_TEST_DISK_FULL_AFTER: String(64 * 1024) });
  await readyProject(page);
  answer(env, 'save', { path: out });
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toContainText('The export failed because the disk is full.', { timeout: 540_000 });
  expect(listDir(path.dirname(out))).toEqual([]);
  await app.close();
});

// Scenario: Existing file
test('the user is asked before an existing file is replaced', async () => {
  writeFileSync(out, 'my older video');
  const { app, page } = await launch(env);
  await readyProject(page);

  // Declining keeps the old file and exports nothing.
  answer(env, 'save', { path: out, replace: false });
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toHaveText('Export cancelled: no file was chosen.');
  expect(asked(env)).toContain('replace? Trip.mp4');
  expect(asked(env)).toContain('save-default Trip.mp4'); // the file name defaults to the project's name
  expect(readFileSync(out, 'utf8')).toBe('my older video');

  // Accepting replaces it, but only once the new video is complete.
  answer(env, 'save', { path: out, replace: true });
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect.poll(() => percent(page), { timeout: 600_000, intervals: [250] }).toBeGreaterThanOrEqual(20);
  expect(readFileSync(out, 'utf8')).toBe('my older video');
  await page.getByRole('button', { name: 'Cancel export' }).click();
  await expect(page.getByTestId('export-message')).toHaveText('Export cancelled. No file was saved.');
  expect(readFileSync(out, 'utf8')).toBe('my older video');
  expect(listDir(path.dirname(out))).toEqual(['Trip.mp4']);
  await app.close();
});

test('the Cancel button stays in reach during an export, and closing the app mid-export leaves no file', async () => {
  const { app, page } = await launch(env);
  await readyProject(page);
  answer(env, 'save', { path: out });
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect.poll(() => percent(page), { timeout: 600_000, intervals: [250] }).toBeGreaterThanOrEqual(5);
  await expect(page.getByRole('button', { name: 'New project' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'My projects' })).toBeDisabled();
  expect(listDir(path.dirname(out))).toHaveLength(1); // the partial file
  await app.close();
  expect(listDir(path.dirname(out))).toEqual([]);
});

test('the user is also asked when adding .mp4 to the name leads to an existing file', async () => {
  writeFileSync(out, 'my older video');
  const { app, page } = await launch(env);
  await readyProject(page);
  answer(env, 'save', { path: out.replace(/\.mp4$/, '') });
  answer(env, 'replace', false);
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toHaveText('Export cancelled: no file was chosen.');
  expect(asked(env)).toContain('replace? Trip.mp4');
  expect(readFileSync(out, 'utf8')).toBe('my older video');
  await app.close();
});

/** Mean PSNR (dB) between two videos, frame by frame; "inf" when identical. */
function psnr(a: string, b: string): number {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', a, '-i', b, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = r.stderr.match(/average:(inf|[\d.]+)/);
  return m?.[1] === 'inf' ? Infinity : Number(m?.[1]);
}

// Scenario: Export again a month later
test('re-exporting an unchanged, reopened project gives the same video', async () => {
  test.skip(!hasFfprobe(), 'needs ffmpeg to compare the videos');
  let { app, page } = await launch(env);
  await readyProject(page);
  answer(env, 'save', { path: out });
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toContainText('Saved', { timeout: 540_000 });
  await app.close();

  ({ app, page } = await launch(env));
  await page.locator('.project-card').first().getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByTestId('preset-status')).not.toHaveText(/Checking/, { timeout: 120_000 });
  const again = path.join(env.files, 'out', 'Trip again.mp4');
  answer(env, 'save', { path: again });
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toContainText('Saved', { timeout: 540_000 });
  await app.close();

  // Same photos, camera path and motion: the frames match (H.264 may differ in the last bits).
  expect(psnr(out, again)).toBeGreaterThan(45);
});
