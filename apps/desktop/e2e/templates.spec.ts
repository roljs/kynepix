// Templates from files (specs/template-packages, specs/studio-interface: Managing templates),
// with code that runs in the sandbox (specs/template-runtime).
import { expect, test, type Page } from '@playwright/test';
import { packageFromFiles, parseProject, readKxt, writeKxt, writeKxtText, type KxtPackage, type Project } from '@kynepix/core';
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { answer, launch, makeEnv, newProjectWithPhotos, TWELVE, type Env } from './helpers';

let env: Env;
test.beforeEach(() => {
  env = makeEnv();
});

const example = path.resolve(import.meta.dirname, '../../../packages/template-sdk/examples/ink-bloom');
function inkBloom(): KxtPackage {
  const files: Record<string, Uint8Array> = {};
  for (const f of ['manifest.json', 'template.json', 'code/template.js']) files[f] = new Uint8Array(readFileSync(path.join(example, f)));
  const r = packageFromFiles(files);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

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

// Scenarios: Import, Export round trip, Updating and removing; Behaviours from code
test('a template file is added, plays with its own code, is shared and removed', async () => {
  test.setTimeout(180_000);
  const file = path.join(env.files, 'ink-bloom.kxt');
  writeFileSync(file, writeKxt(inkBloom()));
  let { app, page } = await launch(env);
  await newProjectWithPhotos(page, env, TWELVE.slice(0, 6));

  await page.getByRole('button', { name: 'Add a template' }).click();
  answer(env, 'template', file);
  await page.getByRole('button', { name: 'Choose a template file…' }).click();
  const confirm = page.getByRole('region', { name: 'Add this template?' });
  await expect(confirm).toContainText('Ink Bloom');
  await expect(confirm).toContainText('cannot reach the internet');
  await confirm.getByRole('button', { name: 'Add template' }).click();
  await expect.poll(() => existsSync(path.join(env.userData, 'templates', 'ink-bloom.kxt'))).toBe(true);

  const card = page.getByRole('button', { name: /Ink Bloom/ });
  await expect(card).toContainText('runs its own code');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await card.click();
  // Its settings, in their groups, with a switch and a colour.
  const settings = page.getByRole('group', { name: 'Ink Bloom settings' });
  await expect(settings.locator('summary')).toHaveText(['Ink', 'Edge']);
  await expect(settings.getByLabel('Glowing edge')).toBeChecked();
  await expect(settings.getByLabel('Edge colour')).toHaveValue('#ffd27a');
  await settings.getByLabel('Glowing edge').uncheck();

  // The preview plays through its moves, drawn by the template's code.
  await expect.poll(() => seconds(page), { timeout: 60_000 }).toBeGreaterThan(7);
  await expect(page.getByTestId('template-failure')).toHaveCount(0);
  await page.getByRole('button', { name: 'Your video' }).click();
  await expect.poll(() => savedProject(env).templateId).toBe('ink-bloom');
  expect(savedProject(env).templateHash).toMatch(/^[0-9a-f]{64}$/);
  expect(savedProject(env).templateSettings?.['ink-bloom']).toEqual({ glow: false });
  await app.close();

  // Still there after a restart, with the project that uses it.
  ({ app, page } = await launch(env));
  await page.getByRole('button', { name: /Open/ }).first().click();
  await expect(page.getByRole('button', { name: /Ink Bloom/ })).toHaveAttribute('aria-pressed', 'true');

  // Shared as a file that is the same template.
  const shared = path.join(env.files, 'shared.kxt');
  answer(env, 'save-template', shared);
  await page.getByRole('button', { name: 'Save as a file to share' }).click();
  // The file is there before all of it is written.
  const back = () => existsSync(shared) && readKxt(new Uint8Array(readFileSync(shared)));
  await expect.poll(() => { const kxt = back(); return kxt && kxt.ok && kxt.value.code; }).toBe(inkBloom().code);

  // Removed: the project says what it misses.
  await page.getByRole('button', { name: 'Remove from this device' }).click();
  await expect(page.getByText('One project uses it')).toBeVisible();
  await page.getByRole('button', { name: 'Remove template' }).click();
  await expect(page.getByRole('button', { name: /Ink Bloom/ })).toHaveCount(0);
  await expect(page.getByText('“Ink Bloom” by Kynepix, is not on this device')).toBeVisible();
  expect(existsSync(path.join(env.userData, 'templates', 'ink-bloom.kxt'))).toBe(false);
  await app.close();
});

// Scenarios: Text form of a template; Checked before use
test('a template pasted as text is added; a broken one is refused with its problems', async () => {
  const { app, page } = await launch(env);
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('button', { name: 'Add a template' }).click();
  const text = page.getByLabel('Or paste a template’s text');

  const broken = inkBloom();
  (broken.template as { layout: { scene: string } }).layout.scene = 'kynepix.ink-bloom';
  await text.fill(writeKxtText(broken));
  await page.getByRole('button', { name: 'Read the text' }).click();
  await expect(page.getByRole('alert')).toContainText('template.layout.scene');

  await text.fill(`Here is the template you asked for.\n\n${writeKxtText(inkBloom())}`);
  await page.getByRole('button', { name: 'Read the text' }).click();
  await page.getByRole('button', { name: 'Add template' }).click();
  await expect(page.getByRole('button', { name: /Ink Bloom/ })).toBeVisible();

  // A file that is not a template at all.
  const junk = path.join(env.files, 'junk.kxt');
  writeFileSync(junk, 'PK this is not an archive');
  await page.getByRole('button', { name: 'Add a template' }).click();
  answer(env, 'template', junk);
  await page.getByRole('button', { name: 'Choose a template file…' }).click();
  await expect(page.getByRole('alert')).toContainText('cannot be opened');
  await app.close();
});

// Scenario: Development mode
test('a template in a folder is used as it is, and changes as its files are saved', async () => {
  const folder = path.join(env.files, 'my-template');
  cpSync(example, folder, { recursive: true });
  const { app, page } = await launch(env);
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('button', { name: 'Add a template' }).click();
  answer(env, 'folder', folder);
  await page.getByRole('button', { name: 'Develop from a folder…' }).click();
  await expect(page.getByRole('region', { name: 'Development mode' })).toContainText('my-template');
  await expect(page.getByRole('button', { name: /Ink Bloom/ })).toContainText('In development');

  const file = path.join(folder, 'template.json');
  writeFileSync(file, readFileSync(file, 'utf8').replace('"name": "Ink Bloom"', '"name": "Ink Bloom Two"'));
  await expect(page.getByRole('button', { name: /Ink Bloom Two/ })).toBeVisible();
  // A mistake is shown, and the last good version stays.
  writeFileSync(file, '{ not json');
  await expect(page.getByRole('region', { name: 'Development mode' })).toContainText('template.json');
  await expect(page.getByRole('button', { name: /Ink Bloom Two/ })).toBeVisible();
  // Never kept: nothing in the app's data.
  expect(existsSync(path.join(env.userData, 'templates'))).toBe(false);
  await app.close();
});
