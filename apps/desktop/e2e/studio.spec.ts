// The studio screen: template preview, pace and navigation
// (specs/studio-interface, specs/template-definition: Animated template preview).
import { expect, test, type Page } from '@playwright/test';
import { generatePlan, parseProject, planInputsFor, validateTemplate, type Project } from '@kynepix/core';
import { readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { withDate } from '../../../packages/studio/test/fixtures/exif';
import { appDir, launch, makeEnv, newProjectWithPhotos, photoFolder, TWELVE, type Env } from './helpers';

let env: Env;
test.beforeEach(() => {
  env = makeEnv();
});

const stage = (page: Page) => page.getByTestId('preview');
/** The only project in the app's data folder, as saved. */
function savedProject(e: Env): Project {
  const dir = path.join(e.userData, 'projects');
  const r = parseProject(JSON.parse(readFileSync(path.join(dir, readdirSync(dir)[0]!, 'project.json'), 'utf8')));
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
const seconds = async (page: Page) => {
  const [m, s] = (await page.getByTestId('time').innerText()).split(' / ')[0]!.split(':').map(Number);
  return m! * 60 + s!;
};

// Scenarios: Template selected, Preview without photos
test('a template plays its preview without photos, and again when it is selected', async () => {
  const { app, page } = await launch(env);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(stage(page)).toHaveAttribute('data-showing', 'template');
  await expect.poll(() => seconds(page), { timeout: 30_000 }).toBeGreaterThan(1);

  await page.getByRole('button', { name: 'My projects' }).click();
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 5));
  await expect(stage(page)).toHaveAttribute('data-showing', 'video');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled(); // the video waits at its start
  await page.getByRole('button', { name: /Collage Plane/ }).click();
  await expect(stage(page)).toHaveAttribute('data-showing', 'template');
  await expect.poll(() => seconds(page), { timeout: 30_000 }).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Your video' }).click();
  await expect(stage(page)).toHaveAttribute('data-showing', 'video');
  await app.close();
});

// Scenario: Reduced motion
test('the template preview waits for the user when the system reduces motion', async () => {
  const { app, page } = await launch(env);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'New project' }).click();
  await expect(page.getByTestId('time')).toHaveText('0:00 / 0:48');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('time')).toHaveText('0:00 / 0:48');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => seconds(page), { timeout: 30_000 }).toBeGreaterThan(0);
  await app.close();
});

// Scenarios: Change the pace while watching, Time on each photo restored
test('the time on each photo changes the video on screen and is remembered', async () => {
  let { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE);
  const slider = () => page.getByLabel('Time on each photo in seconds');
  await expect(slider()).toHaveValue('3');
  await expect(page.getByTestId('time')).toHaveText('0:00 / 1:00');
  await slider().fill('6');
  await expect(page.getByTestId('time')).toHaveText('0:00 / 1:30');

  // Too long for a fixed length: the user is told, and can settle it there.
  await page.getByLabel('Video length in seconds').fill('60');
  await expect(page.getByTestId('timing-warning')).toContainText('at 6 s each');
  await page.getByRole('button', { name: 'Show photos for less time' }).click();
  await expect(page.getByTestId('timing-warning')).toHaveCount(0);
  await expect(slider()).toHaveValue('3.5');
  await app.close();

  ({ app, page } = await launch(env));
  await page.locator('.project-card').first().getByRole('button', { name: 'Open', exact: true }).click();
  await expect(slider()).toHaveValue('3.5');
  await app.close();
});

// Scenarios: Change a setting while watching, Settings remembered for each template, Back to the template's own settings
test('template settings change the video, and are remembered for each template', async () => {
  let { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 5));
  const settings = () => page.getByRole('group', { name: /settings$/ });
  // A moment in the first flight.
  await page.getByLabel('Timeline').fill('4');
  const canvas = stage(page);
  const before = await canvas.screenshot();
  await settings().getByLabel('Collage shape').selectOption('Around a sphere');
  await settings().getByLabel('Camera height').fill('2');
  await expect(stage(page)).toHaveAttribute('data-showing', 'video');
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);

  await page.getByRole('button', { name: /Endless Stairs/ }).click();
  await expect(stage(page)).toHaveAttribute('data-showing', 'template');
  await expect(settings()).toHaveAccessibleName('Endless Stairs settings');
  await settings().getByLabel('Gravity').selectOption('Turning, like Relativity');
  await page.getByRole('button', { name: 'My projects' }).click();
  await app.close();

  ({ app, page } = await launch(env));
  await page.locator('.project-card').first().getByRole('button', { name: 'Open', exact: true }).click();
  await expect(settings().getByLabel('Gravity')).toHaveValue('turning');
  await page.getByRole('button', { name: /Collage Plane/ }).click();
  await expect(settings().getByLabel('Collage shape')).toHaveValue('sphere');
  await expect(settings().getByLabel('Camera height')).toHaveValue('2');
  await settings().getByRole('button', { name: 'Back to the template’s own settings' }).click();
  await expect(settings().getByLabel('Collage shape')).toHaveValue('flat');
  await expect(settings().getByRole('button', { name: 'Back to the template’s own settings' })).toHaveCount(0);
  await app.close();
});

// Scenarios: By date taken, Photo without a capture date
test('photos can be shown in the order they were taken', async () => {
  const taken = ['2021:05:01 10:00:00', '2019:05:01 10:00:00', undefined, '2023:05:01 10:00:00', '2020:05:01 10:00:00'];
  const paths = photoFolder(path.join(env.files, 'dated'), 5);
  paths.forEach((p, i) => {
    if (taken[i]) writeFileSync(p, withDate(readFileSync(p), taken[i]!));
    const modified = new Date(2022, 0, 5 - i); // photo 3 says nothing: early 2022
    utimesSync(p, modified, modified);
  });
  const { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, paths);
  const order = page.getByLabel('Order of the photos');
  await expect(order).toHaveValue('shuffle');
  await expect(page.getByTestId('undated')).toHaveCount(0);
  await order.selectOption('By date taken');
  await expect(page.getByTestId('undated')).toContainText("1 photo doesn't say when it was taken");
  await page.getByRole('button', { name: 'My projects' }).click();
  await app.close();
  const saved = savedProject(env);
  const template = validateTemplate(JSON.parse(readFileSync(path.join(appDir, '../../packages/templates/collage-plane.json'), 'utf8')));
  if (!template.ok) throw new Error('invalid template');
  expect(saved.photoOrder).toBe('date-taken');
  const r = generatePlan(template.template, planInputsFor(saved, undefined));
  if (!r.ok) throw new Error('no plan');
  const names = r.plan.visits.slice(0, 5).map((v) => path.basename(saved.photos.find((p) => p.id === v.photoId)!.path));
  expect(names).toEqual([2, 5, 1, 3, 4].map((n) => `img-00${n}.jpg`));
});

// Scenario: Template selected, for every template
test('every template plays its preview', async () => {
  const { app, page } = await launch(env);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'New project' }).click();
  const templates = page.getByRole('list', { name: 'Templates' }).locator('.template-card');
  await expect(templates).toHaveCount(9);
  for (let i = 0; i < 9; i++) {
    await templates.nth(i).click();
    await expect(page.getByTestId('time')).toHaveText(/^0:00 \/ (0:[1-5]\d|1:\d\d)$/);
    await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  }
  // A setting that slows the flights down must not leave the preview without a video.
  await page.getByRole('button', { name: /Infinite Zoom/ }).click();
  await page.getByRole('group', { name: /settings$/ }).getByLabel('Size of the hidden photo').selectOption('A single pixel');
  await expect(page.getByTestId('time')).toHaveText(/^0:00 \/ 1:\d\d$/);
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await app.close();
});
