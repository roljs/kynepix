// The main flow (task 12.1), run offline (task 8.4: Works offline), checking
// that the original files are untouched (Originals unchanged after export).
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { answer, clickTrack, ffprobe, hasFfprobe, launch, listDir, makeEnv, newProjectWithPhotos, sha256, TWELVE } from './helpers';

test.describe.configure({ timeout: 600_000 });

test('create a project from photos and a click track, preview it and export it', async () => {
  const env = makeEnv();
  const photos = TWELVE.slice(0, 6);
  const music = clickTrack(path.join(env.files, 'click.wav'), 16);
  const before = [...photos, music].map(sha256);
  const { app, page } = await launch(env, { KYNEPIX_OFFLINE: '1' });

  await newProjectWithPhotos(page, env, photos);
  await expect(page.getByTestId('photo-count')).toHaveText('6 photos');

  // Template, pace and music
  await expect(page.getByRole('button', { name: /Collage Plane/ })).toHaveAttribute('aria-pressed', 'true');
  answer(env, 'music', music);
  await page.getByRole('button', { name: 'Add music…' }).click();
  await expect(page.getByTestId('music-name')).toContainText('click.wav', { timeout: 60_000 });
  await expect(page.getByTestId('music-name')).toContainText('120 BPM');
  // The music takes over the pace: there is nothing left to set.
  await expect(page.getByTestId('music-pace')).toContainText('6 photos in 0:16');
  await expect(page.getByLabel('Time on each photo in seconds')).toHaveCount(0);
  await expect(page.getByLabel('Video length in seconds')).toHaveCount(0);

  // Preview
  await expect(page.getByTestId('time')).toHaveText(/0:00 \/ 0:16/);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByTestId('time')).not.toHaveText(/^0:00/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Pause' }).click();

  // Export
  await expect(page.getByTestId('preset-status')).not.toHaveText(/Checking/, { timeout: 120_000 });
  await page.getByLabel('Resolution').selectOption('720p');
  await page.getByLabel('Frame rate').selectOption('24');
  const out = path.join(env.files, 'out', 'My video.mp4');
  mkdirSync(path.dirname(out));
  answer(env, 'save', { path: out });
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-progress')).toBeVisible();
  await expect(page.getByTestId('export-message')).toBeVisible({ timeout: 540_000 });
  await expect(page.getByTestId('export-message')).toContainText('Saved');
  console.log(`export took ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  expect(listDir(path.dirname(out))).toEqual(['My video.mp4']);
  if (hasFfprobe()) {
    const p = ffprobe(out);
    expect([p.width, p.height]).toEqual([1280, 720]);
    expect(p.frames).toBe(Math.round(16 * 24));
    expect(p.streams).toEqual(expect.arrayContaining(['video:h264', 'audio:aac']));
  }
  // The originals are byte-for-byte unchanged.
  expect([...photos, music].map(sha256)).toEqual(before);
  await app.close();
});
