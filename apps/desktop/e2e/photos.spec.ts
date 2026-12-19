// Photo import scenarios (tasks 8.1, 8.2).
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { answer, fixture, launch, makeEnv, newProjectWithPhotos, photoFolder, TWELVE, type Env } from './helpers';

let env: Env;
test.beforeEach(() => {
  env = makeEnv();
});

const report = (page: Page) => page.getByTestId('import-report');

// Scenario: Choose individual files
test('choosing 12 photo files adds those 12 photos', async () => {
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE);
  await expect(page.getByTestId('photo-count')).toHaveText('12 photos');
  await expect(report(page)).toContainText('Added 12 photos.');
  await expect(page.locator('.photo.ready')).toHaveCount(12);
  await app.close();
});

// Scenario: Choose a folder
test('choosing a folder adds its 20 photos and ignores 3 other files', async () => {
  const folder = path.join(env.files, 'trip');
  photoFolder(folder, 20, ['notes.txt', 'clip.mov', 'scan.gif']);
  const { app, page } = await launch(env);
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('tab', { name: /Photos/ }).click();
  answer(env, 'folder', folder);
  await page.getByRole('button', { name: 'Add a folder…' }).click();
  await expect(page.getByTestId('photo-count')).toHaveText('20 photos');
  await expect(report(page)).toContainText('Ignored 3 files in the folder that are not photos.');
  await app.close();
});

// Scenario: Too few photos
test('with 4 photos video generation is unavailable and says why', async () => {
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 4));
  await expect(page.getByTestId('generation-blocker')).toHaveText('Add at least 5 photos to make a video (you have 4).');
  await page.getByRole('tab', { name: 'Preview & Export' }).click();
  await expect(page.getByTestId('preview-blocker')).toContainText('at least 5 photos');
  await expect(page.getByRole('button', { name: 'Export video…' })).toBeDisabled();
  await app.close();
});

// Scenario: Too many photos
test('with 95 photos only 5 of 10 more are added, and the limit is explained', async () => {
  test.setTimeout(180_000);
  const many = photoFolder(path.join(env.files, 'many'), 105);
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, many.slice(0, 95));
  await expect(page.getByTestId('photo-count')).toHaveText('95 photos', { timeout: 120_000 });
  answer(env, 'photos', many.slice(95));
  await page.getByRole('button', { name: 'Add photos…' }).click();
  await expect(report(page)).toContainText('Added 5 photos.');
  await expect(report(page)).toContainText('5 photos were not added: the limit is 100 photos per project.');
  await expect(page.getByTestId('photo-count')).toHaveText('100 photos');
  await expect(page.getByRole('button', { name: 'Add photos…' })).toBeDisabled();
  await app.close();
});

/** Whether a photo's thumbnail is upright: the fixtures have a white up-arrow near the top centre. */
async function arrowAtTop(page: Page, name: string): Promise<{ top: number; bottom: number }> {
  return page.locator(`.photo[data-name="${name}"] img`).evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const white = (y0: number, y1: number) => {
      const { data } = g.getImageData(Math.floor(c.width * 0.45), Math.floor(c.height * y0), Math.ceil(c.width * 0.1), Math.ceil(c.height * (y1 - y0)));
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i]! > 220 && data[i + 1]! > 220 && data[i + 2]! > 220) n++;
      return n;
    };
    return { top: white(0.12, 0.3), bottom: white(0.7, 0.88) };
  });
}

// Scenarios: HEIC photo accepted, Rotated phone photo, Unreadable file reported
test('HEIC and rotated photos are added upright; a corrupted file is reported by name', async () => {
  const files = [...TWELVE.slice(0, 7), fixture('phone.heic'), fixture('rotated-exif6.jpg'), fixture('corrupted.jpg')];
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, files);
  await expect(page.getByTestId('photo-count')).toHaveText('9 photos');
  await expect(report(page)).toContainText('Added 9 photos.');
  await expect(report(page)).toContainText('Skipped corrupted.jpg: the file is damaged or is not a photo Kynepix can read');

  const heic = page.locator('.photo[data-name="phone.heic"]');
  await expect(heic).toHaveClass(/ready/);
  await expect(heic).toHaveAttribute('data-width', '600');
  await expect(heic).toHaveAttribute('data-height', '450');

  // Stored sideways (EXIF orientation 6); shown as a 400x600 portrait, arrow up.
  const rotated = page.locator('.photo[data-name="rotated-exif6.jpg"]');
  await expect(rotated).toHaveAttribute('data-width', '400');
  await expect(rotated).toHaveAttribute('data-height', '600');
  for (const name of ['rotated-exif6.jpg', 'phone.heic']) {
    const a = await arrowAtTop(page, name);
    expect(a.top, `${name} arrow at the top`).toBeGreaterThan(20);
    expect(a.bottom, `${name} nothing at the bottom`).toBeLessThan(a.top / 4);
  }
  await app.close();
});
