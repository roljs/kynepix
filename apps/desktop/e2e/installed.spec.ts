// Smoke test of a packaged or installed app (task 12.3). Runs only when
// KYNEPIX_APP_EXE names the executable, as in the Windows installer CI job.
import { _electron as electron, expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exe = process.env.KYNEPIX_APP_EXE;

test('the installed app launches and opens its project list', async () => {
  test.skip(!exe, 'set KYNEPIX_APP_EXE to the installed Kynepix executable');
  const userData = mkdtempSync(path.join(os.tmpdir(), 'kynepix-installed-'));
  const app = await electron.launch({ executablePath: exe!, args: ['--no-sandbox'], env: { ...process.env, KYNEPIX_USER_DATA: userData } as Record<string, string> });
  const page = await app.firstWindow();
  await expect(page.getByRole('heading', { name: 'Kynepix' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  expect(await app.evaluate(({ app: a }) => a.isPackaged)).toBe(true);
  await app.close();
});
