// Project storage scenarios (tasks 11.1-11.4) and music (task 12.2).
import { expect, test, type Page } from '@playwright/test';
import { existsSync, renameSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { answer, clickTrack, launch, makeEnv, newProjectWithPhotos, photoFolder, TWELVE, type Env } from './helpers';

let env: Env;
test.beforeEach(() => {
  env = makeEnv();
});

const openFirstProject = async (page: Page) => {
  await page.locator('.project-card').first().getByRole('button', { name: 'Open', exact: true }).click();
};

// Scenario: No account
test('a new install creates a project without asking for an account', async () => {
  const { app, page } = await launch(env);
  await expect(page.getByText(/sign in|log in|account|password/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(page.getByLabel('Project name')).toHaveValue(/My video/);
  await expect(page.getByText(/sign in|log in|account|password/i)).toHaveCount(0);
  await app.close();
});

// Scenario: Settings restored
test('export settings are restored when a project is reopened', async () => {
  let { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 5));
  await page.getByLabel('Aspect ratio').selectOption('9:16');
  await page.getByLabel('Resolution').selectOption('4K');
  await page.getByLabel('Frame rate').selectOption('60');
  await app.close();

  ({ app, page } = await launch(env));
  await openFirstProject(page);
  await expect(page.getByLabel('Aspect ratio')).toHaveValue('9:16');
  await expect(page.getByLabel('Resolution')).toHaveValue('4K');
  await expect(page.getByLabel('Frame rate')).toHaveValue('60');
  await app.close();
});

// Scenario: App closed after a change
test('a re-roll made just before closing is there after reopening', async () => {
  let { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 6));
  const before = await page.getByTestId('preview').getAttribute('data-seed');
  await page.getByRole('button', { name: 'Re-roll video' }).click();
  const after = await page.getByTestId('preview').getAttribute('data-seed');
  expect(after).not.toBe(before);
  await app.close(); // immediately: no time for the autosave timer

  ({ app, page } = await launch(env));
  await openFirstProject(page);
  await expect(page.getByTestId('preview')).toHaveAttribute('data-seed', after!);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await app.close();
});

// Scenario: Delete a project (and the rest of the project list)
test('projects can be renamed, duplicated and deleted; deleting keeps the photos and music', async () => {
  const photos = photoFolder(path.join(env.files, 'p'), 5);
  const music = clickTrack(path.join(env.files, 'song.wav'), 20);
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, photos);
  answer(env, 'music', music);
  await page.getByRole('button', { name: 'Add music…' }).click();
  await expect(page.getByTestId('music-name')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'My projects' }).click();

  const card = page.locator('.project-card').first();
  await expect(card.locator('.meta')).toContainText('5 photos · changed');
  await expect(card.locator('img')).toBeVisible(); // thumbnail
  await card.getByRole('button', { name: 'Rename' }).click();
  await page.getByLabel('Project name').fill('Summer');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.project-name')).toHaveText(['Summer']);
  await card.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.locator('.project-name')).toHaveText(['Summer copy', 'Summer']);

  for (const name of ['Summer copy', 'Summer']) {
    const c = page.locator('.project-card', { has: page.getByRole('heading', { name, exact: true }) });
    await c.getByRole('button', { name: 'Delete' }).click();
    await c.getByRole('button', { name: 'Delete project' }).click();
  }
  await expect(page.locator('.project-card')).toHaveCount(0);
  for (const f of [...photos, music]) expect(existsSync(f), f).toBe(true);
  await app.close();
});

test('projects deleted one right after the other stay gone, even if the list of the first arrives last', async () => {
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 5));
  await page.getByRole('button', { name: 'My projects' }).click();
  await page.locator('.project-card').getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.locator('.project-card')).toHaveCount(2);
  // The next list is read at once but answered late.
  await app.evaluate(({ ipcMain }) => {
    type Handler = (...a: unknown[]) => Promise<unknown>;
    const list = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })._invokeHandlers.get('projects:list')!;
    let first = true;
    ipcMain.removeHandler('projects:list');
    ipcMain.handle('projects:list', async (...a) => {
      const late = first;
      first = false;
      const answer = await list(...a);
      if (late) await new Promise((r) => setTimeout(r, 2000));
      return answer;
    });
  });
  const ids = await page.locator('.project-card').evaluateAll((cards) => cards.map((c) => c.getAttribute('data-project-id')!));
  for (const id of ids) {
    const card = page.locator(`[data-project-id="${id}"]`);
    await card.getByRole('button', { name: 'Delete' }).click();
    await card.getByRole('button', { name: 'Delete project' }).click();
  }
  await expect(page.locator('.project-card')).toHaveCount(0);
  await page.waitForTimeout(2500); // by then the late list has arrived
  await expect(page.locator('.project-card')).toHaveCount(0);
  await app.close();
});

// Scenario: Photo folder moved
test('photos in a moved folder are listed and found again in the new folder', async () => {
  const folder = path.join(env.files, 'holiday');
  photoFolder(folder, 10);
  let { app, page } = await launch(env);
  await page.getByRole('button', { name: 'New project' }).click();
  answer(env, 'folder', folder);
  await page.getByRole('button', { name: 'Add a folder…' }).click();
  await expect(page.getByTestId('photo-count')).toHaveText('10 photos');
  await app.close();

  const moved = path.join(env.files, 'archive', '2024');
  mkdirSync(path.dirname(moved), { recursive: true });
  renameSync(folder, moved);

  ({ app, page } = await launch(env));
  await openFirstProject(page);
  // The list is shown on opening, and a video with blank tiles cannot be exported.
  const missing = page.getByTestId('missing-files');
  await expect(missing).toContainText('10 photos are missing');
  await expect(missing.locator('li')).toHaveCount(10);
  await expect(page.getByTestId('export-blocker')).toContainText("10 photos can't be found");
  await expect(page.getByRole('button', { name: 'Export video…' })).toBeDisabled();
  answer(env, 'folder', path.join(env.files, 'archive'));
  await missing.getByRole('button', { name: 'Locate folder…' }).click();
  await expect(page.getByTestId('import-report')).toContainText('Found 10 of 10 missing photos');
  await expect(page.getByTestId('missing-files')).toHaveCount(0);
  await expect(page.locator('.photo.ready')).toHaveCount(10);
  await app.close();
});

// Scenarios: Add a track, Analysis reused
test('music is analysed once and the analysis is reused when the project is reopened', async () => {
  const music = clickTrack(path.join(env.files, 'click.wav'), 20);
  let { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 6));
  answer(env, 'music', music);
  await page.getByRole('button', { name: 'Add music…' }).click();
  await expect(page.getByTestId('music-name')).toContainText('120 BPM', { timeout: 60_000 });
  // The video is re-planned to follow the track.
  await expect(page.getByText('The video follows the song: 0:20.')).toBeVisible();
  expect(await page.evaluate(() => window.kynepixStats.analyses)).toBe(1);
  await app.close();

  ({ app, page } = await launch(env));
  await openFirstProject(page);
  await expect(page.getByTestId('music-name')).toContainText('120 BPM', { timeout: 60_000 });
  expect(await page.evaluate(() => window.kynepixStats.analyses)).toBe(0);
  await app.close();
});

test('a project whose music file is gone says so and does not export a silent video', async () => {
  const music = clickTrack(path.join(env.files, 'click.wav'), 20);
  let { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 6));
  answer(env, 'music', music);
  await page.getByRole('button', { name: 'Add music…' }).click();
  await expect(page.getByTestId('music-name')).toContainText('120 BPM', { timeout: 60_000 });
  await app.close();
  renameSync(music, path.join(env.files, 'moved.wav'));

  ({ app, page } = await launch(env));
  await openFirstProject(page);
  await expect(page.getByTestId('music')).toContainText('click.wav is missing from its original place');
  await expect(page.getByTestId('export-blocker')).toContainText("click.wav can't be found");
  await expect(page.getByRole('button', { name: 'Export video…' })).toBeDisabled();
  await app.close();
});

// Scenario: Unsupported audio
test('an audio file that cannot be decoded is not added, and the user is told', async () => {
  const fake = path.join(env.files, 'broken.mp3');
  writeFileSync(fake, 'this is not audio'.repeat(100));
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 5));
  answer(env, 'music', fake);
  await page.getByRole('button', { name: 'Add music…' }).click();
  await expect(page.getByTestId('music-error')).toHaveText('broken.mp3 could not be read. Choose an MP3, AAC (M4A) or WAV file.');
  await expect(page.getByTestId('music')).toContainText('No music.');
  await expect(page.getByRole('button', { name: 'Add music…' })).toBeVisible();
  await app.close();
});

// Scenario: App closed after a change, on a computer too busy to answer at once
test('photos added just before closing are saved even when the app is busy', async () => {
  let { app, page } = await launch(env);
  await page.getByRole('button', { name: 'New project' }).click();
  // Busy for 5 s from the moment the photos appear.
  await page.getByTestId('photo-count').evaluate((count) => {
    new MutationObserver((_, o) => {
      if (count.textContent !== '12 photos') return;
      o.disconnect();
      console.log('busy');
      const end = performance.now() + 5000;
      while (performance.now() < end);
    }).observe(count, { childList: true, characterData: true, subtree: true });
  });
  answer(env, 'photos', TWELVE);
  const busy = page.waitForEvent('console', (m) => m.text() === 'busy');
  await page.getByRole('button', { name: 'Add photos…' }).click({ noWaitAfter: true });
  await busy;
  await app.close();
  ({ app, page } = await launch(env));
  await openFirstProject(page);
  await expect(page.getByTestId('photo-count')).toHaveText('12 photos');
  await app.close();
});
