// Templates from files in the web app (specs/template-packages), with code in the sandbox
// under the web app's own security policy (specs/template-runtime).
import { expect, test, type Page } from '@playwright/test';
import { packageFromFiles, writeKxt } from '@kynepix/core';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TWELVE } from '../../desktop/e2e/helpers';

const example = path.resolve(import.meta.dirname, '../../../packages/template-sdk/examples/ink-bloom');
function inkBloom(): Buffer {
  const files: Record<string, Uint8Array> = {};
  for (const f of ['manifest.json', 'template.json', 'code/template.js']) files[f] = new Uint8Array(readFileSync(path.join(example, f)));
  const r = packageFromFiles(files);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return Buffer.from(writeKxt(r.value));
}

const seconds = async (page: Page) => {
  const [m, s] = (await page.getByTestId('time').innerText()).split(' / ')[0]!.split(':').map(Number);
  return m! * 60 + s!;
};

// Scenarios: Import; Export round trip; Sandbox
test('a template file is added, kept, plays with its code and downloads again', async ({ page }) => {
  test.setTimeout(180_000);
  const refused: string[] = [];
  page.on('console', (m) => /Content Security Policy|Refused/.test(m.text()) && refused.push(m.text()));
  await page.goto('/');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'New project' }).click();
  let chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photos…' }).click();
  await (await chooser).setFiles(TWELVE.slice(0, 6));
  await expect(page.getByTestId('photo-count')).toHaveText('6 photos', { timeout: 60_000 });

  await page.getByRole('button', { name: 'Add a template' }).click();
  chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a template file…' }).click();
  await (await chooser).setFiles({ name: 'ink-bloom.kxt', mimeType: 'application/zip', buffer: inkBloom() });
  await page.getByRole('button', { name: 'Add template' }).click();
  await page.getByRole('button', { name: /Ink Bloom/ }).click();
  await expect.poll(() => seconds(page), { timeout: 60_000 }).toBeGreaterThan(7);
  await expect(page.getByTestId('template-failure')).toHaveCount(0);
  expect(refused).toEqual([]);

  // Kept in the browser: there after the page opens again.
  await page.reload();
  await page.getByRole('button', { name: /Open/ }).first().click();
  await expect(page.getByRole('button', { name: /Ink Bloom/ })).toHaveAttribute('aria-pressed', 'true');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as a file to share' }).click();
  expect((await download).suggestedFilename()).toBe('ink-bloom.kxt');
});
