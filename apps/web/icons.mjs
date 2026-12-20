// Draws the app icons into public/. After changing the logo, run it from the repository's root:
//   node apps/web/icons.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(new URL('../../package.json', import.meta.url))('@playwright/test');

const LOGO = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 3l4 8M20.5 9H12M19 17.5 14.5 10M12 21l-4-8M3.5 15H12M5 6.5 9.5 14';
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, logo, radius] of [
  ['icon-192', 192, 0.66, 22],
  ['icon-512', 512, 0.66, 22],
  ['icon-maskable', 512, 0.5, 0], // phones cut this one to their own shape
  ['icon-apple', 180, 0.62, 0],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;display:grid;place-items:center;background:#10201c;border-radius:${radius}%">
    <svg width="${size * logo}" height="${size * logo}" viewBox="0 0 24 24" fill="none" stroke="#9be8c8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${LOGO}"/></svg></div></body>`);
  await page.screenshot({ path: fileURLToPath(new URL(`public/${name}.png`, import.meta.url)), omitBackground: true });
}
await browser.close();
