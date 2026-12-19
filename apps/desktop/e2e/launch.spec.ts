import { _electron as electron, expect, test } from '@playwright/test';
import path from 'node:path';

const appDir = path.resolve(import.meta.dirname, '..');

test('desktop app launches and shows its main window', async () => {
  const app = await electron.launch({ args: [appDir, '--no-sandbox'] });
  const window = await app.firstWindow();
  await expect(window.getByRole('heading', { name: 'Kynepix' })).toBeVisible();
  await expect(window.getByTestId('core-version')).toContainText('Core');
  await app.close();
});
