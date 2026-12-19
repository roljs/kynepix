import { expect, test } from '@playwright/test';
import { launch, makeEnv } from './helpers';

test('desktop app launches and shows its main window', async () => {
  const { app, page } = await launch(makeEnv());
  await expect(page.getByRole('heading', { name: 'Kynepix' })).toBeVisible();
  await expect(page.getByTestId('core-version')).toContainText('Core');
  await app.close();
});
