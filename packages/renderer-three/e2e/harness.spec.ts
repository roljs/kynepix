import { expect, test } from '@playwright/test';

test('harness renders a non-empty frame', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
  // Count pixels that differ from the background colour.
  const lit = await page.evaluate(() => {
    const src = document.getElementById('view') as HTMLCanvasElement;
    const copy = document.createElement('canvas');
    copy.width = src.width;
    copy.height = src.height;
    const ctx = copy.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! > 128) n++;
    return n;
  });
  expect(lit).toBeGreaterThan(1000);
});
