// The studio on a phone (specs/studio-interface: The studio on a phone, specs/scene-rendering: Lighter drawing on phones).
import { devices, expect, test, type Page } from '@playwright/test';
import { TWELVE } from '../../desktop/e2e/helpers';

const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });
test.describe.configure({ timeout: 600_000 });

const sidewaysScroll = (page: Page) =>
  page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.content')].map((e) => e.scrollWidth - e.clientWidth)));

async function newProject(page: Page) {
  await page.getByRole('button', { name: 'New project' }).tap();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photos…' }).tap();
  await (await chooser).setFiles(TWELVE.slice(0, 6));
  await expect(page.getByTestId('photo-count')).toHaveText('6 photos', { timeout: 60_000 });
}

// Scenarios: Change a template on a phone, Choose the first photo by touch
test('the video stays in view, and every control can be reached by touch', async ({ page }) => {
  await page.goto('/');
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await newProject(page);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);

  const preview = page.getByTestId('preview');
  await page.getByRole('button', { name: /Shapeshifter/ }).tap();
  await expect(preview).toHaveAttribute('data-showing', 'template');
  await expect(preview).toBeInViewport({ ratio: 0.98 });
  await expect(page.getByRole('button', { name: 'Pause' })).toBeInViewport({ ratio: 0.98 });

  const photo = page.locator('.photo').nth(2);
  const first = photo.getByRole('button', { name: 'First' });
  await expect(photo.locator('.photo-actions')).toHaveCSS('opacity', '0');
  await photo.tap();
  await expect(photo.locator('.photo-actions')).toHaveCSS('opacity', '1');
  await first.tap();
  await expect(photo.locator('.pin')).toHaveText('First');

  // Nothing to press is smaller than a fingertip.
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, select')]
      .map((e) => ({ name: e.textContent!.slice(0, 30), height: e.getBoundingClientRect().height }))
      .filter((e) => e.height > 0 && e.height < 34),
  );
  expect(small).toEqual([]);
  // The preview is drawn no larger than 720p, whatever the phone's pixel density.
  expect(await preview.evaluate((c: HTMLCanvasElement) => Math.min(c.width, c.height))).toBeLessThanOrEqual(720);
});

test('held sideways the video still fits', async ({ page }) => {
  await page.setViewportSize({ width: 863, height: 360 });
  await page.goto('/');
  await newProject(page);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await expect(page.getByTestId('preview')).toBeInViewport({ ratio: 0.98 });
});

// A phone offers the finished video to its share sheet instead of downloading it.
test('a finished video is shared', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showSaveFilePicker');
    const shared: string[] = [];
    Object.assign(window, { shared });
    Object.assign(navigator, {
      canShare: () => true,
      share: (d: ShareData) => {
        shared.push(...d.files!.map((f) => `${f.name} ${f.type} ${f.size > 50_000}`));
        return Promise.resolve();
      },
    });
  });
  await page.goto('/');
  await newProject(page);
  await page.getByLabel('Project name').fill('Trip');
  await page.getByLabel('Time on each photo in seconds').fill('1');
  await page.getByLabel('Video length in seconds').fill('15');
  await expect(page.getByTestId('preset-status')).not.toHaveText(/Checking/, { timeout: 120_000 });
  await page.getByLabel('Resolution').selectOption('720p');
  await page.getByLabel('Frame rate').selectOption('24');
  await page.getByRole('button', { name: 'Export video…' }).tap();
  await expect(page.getByTestId('export-message')).toContainText('Trip.mp4 is ready.', { timeout: 540_000 });
  await page.getByRole('button', { name: 'Save or share…' }).tap();
  expect(await page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual(['Trip.mp4 video/mp4 true']);
});
