// Draws the app icons: the web app's into public/, the desktop apps' into apps/desktop/build/.
// After changing the logo (packages/studio/src/logo.ts), run it from the repository's root, and raise the icons'
// ?v= in index.html and public/manifest.webmanifest: browsers and installed copies look again only at a new address.
//   node --experimental-strip-types apps/web/icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { LOGO_BOX, LOGO_SOLID, logoDots } from '../../packages/studio/src/logo.ts';

const { chromium } = createRequire(new URL('../../package.json', import.meta.url))('@playwright/test');

const stops = (colours) => colours.map((c, i) => `<stop offset="${i / (colours.length - 1)}" stop-color="${c}"/>`).join('');
const { crescent, circle, crescentColours, circleColours, crescentLine: l } = LOGO_SOLID;
const solid = `<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}">${stops(crescentColours)}</linearGradient>
  <linearGradient id="b" x1="0" y1="1" x2="1" y2="0">${stops(circleColours)}</linearGradient></defs>
  <path d="${crescent}" fill="url(#a)"/><circle cx="${circle.x}" cy="${circle.y}" r="${circle.r}" fill="url(#b)"/>`;
const dotted = (across) => logoDots(across).map((d) => `<circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="${d.fill}"/>`).join('');

const browser = await chromium.launch();
const page = await browser.newPage();

/** `share` is the logo's part of the icon's width, `radius` the corners' in percent. Fine dots need room: small icons are solid, and the largest keep their dots visible when a phone shrinks them. */
async function icon(size, share, radius) {
  const across = Math.min(42, Math.floor((size * share) / 4));
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;display:grid;place-items:center;background:#10201c;border-radius:${radius}%">
    <svg width="${size * share}" height="${size * share}" viewBox="${LOGO_BOX}">${size < 100 ? solid : dotted(across)}</svg></div></body>`);
  return page.screenshot({ omitBackground: true });
}

const web = new URL('public/', import.meta.url);
for (const [name, size, share, radius] of [
  ['icon-32', 32, 0.84, 22],
  ['icon-192', 192, 0.74, 22],
  ['icon-512', 512, 0.74, 22],
  ['icon-maskable', 512, 0.58, 0], // phones cut this one to their own shape
  ['icon-apple', 180, 0.7, 0],
]) {
  writeFileSync(new URL(`${name}.png`, web), await icon(size, share, radius));
}

const desktop = new URL('../desktop/build/', import.meta.url);
mkdirSync(desktop, { recursive: true });
writeFileSync(new URL('icon.png', desktop), await icon(1024, 0.74, 22)); // macOS and Linux

// Windows: one file with every size, each a PNG after a table of where they are.
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = [];
for (const size of sizes) images.push(await icon(size, size < 100 ? 0.84 : 0.76, 22));
const table = Buffer.alloc(6 + 16 * sizes.length);
table.writeUInt16LE(1, 2);
table.writeUInt16LE(sizes.length, 4);
let at = table.length;
sizes.forEach((size, i) => {
  const o = 6 + 16 * i;
  table[o] = table[o + 1] = size % 256; // 0 stands for 256
  table.writeUInt16LE(1, o + 4);
  table.writeUInt16LE(32, o + 6);
  table.writeUInt32LE(images[i].length, o + 8);
  table.writeUInt32LE(at, o + 12);
  at += images[i].length;
});
writeFileSync(new URL('icon.ico', desktop), Buffer.concat([table, ...images]));
await browser.close();
