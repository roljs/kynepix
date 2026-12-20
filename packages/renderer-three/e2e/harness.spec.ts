// Rendering tests (tasks 9.1, 9.3) against the harness page.
import { expect, test } from '@playwright/test';

// Pixel baselines are recorded on Linux only (fonts and antialiasing differ by OS).
const screenshots = process.platform === 'linux';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
});

// Scenario: Frame at a given time
test('renders the planned camera view at a given time', async ({ page }) => {
  const init = await page.evaluate(() => window.harness.init({ forceWebGL: true }));
  expect(init.ok).toBe(true);
  // During a hold the featured photo fills most of the frame.
  const visit = await page.evaluate(() => window.harness.plan()!.visits[2]!);
  const t = (visit.holdStart + visit.holdEnd) / 2;
  const state = await page.evaluate((x) => window.harness.renderAt(x), t);
  expect(state.t).toBeCloseTo(t, 6);
  // The held photo is alone on screen, filling the frame in one direction.
  expect(Math.abs(state.coverage - (await page.evaluate((x) => window.harness.heldCoverage(x), t)))).toBeLessThan(0.02);
  expect(state.centreIsPhoto).toBe(true);
  if (screenshots) await expect(page.locator('#view')).toHaveScreenshot('hold-frame.png', { maxDiffPixelRatio: 0.02 });
});

test('renders a mid-flight frame with the collage bending under the camera', async ({ page }) => {
  await page.evaluate(() => window.harness.init({ forceWebGL: true, seed: 11 }));
  const move = await page.evaluate(() => window.harness.plan()!.moves[1]!);
  const r = await page.evaluate((x) => window.harness.renderAt(x), move.start + (move.end - move.start) * 0.45);
  expect(r.coverage).toBeGreaterThan(0.3);
  if (screenshots) await expect(page.locator('#view')).toHaveScreenshot('flight-frame.png', { maxDiffPixelRatio: 0.02 });
});

test('renders portrait and square videos', async ({ page }) => {
  for (const [aspect, w, h] of [
    ['9:16', 270, 480],
    ['1:1', 400, 400],
  ] as const) {
    await page.evaluate((o) => window.harness.init({ forceWebGL: true, aspect: o.aspect, width: o.w, height: o.h }), { aspect, w, h });
    const v = await page.evaluate(() => window.harness.plan()!.visits[0]!);
    const r = await page.evaluate((x) => window.harness.renderAt(x), (v.holdStart + v.holdEnd) / 2);
    expect(Math.abs(r.coverage - (await page.evaluate((x) => window.harness.heldCoverage(x), (v.holdStart + v.holdEnd) / 2)))).toBeLessThan(0.02);
  }
});

// Scenario: Older graphics hardware
test('works on the WebGL2 fallback when WebGPU is unavailable', async ({ page }) => {
  const init = await page.evaluate(() => window.harness.init({ forceWebGL: true }));
  expect(init).toMatchObject({ ok: true, backend: 'webgl2' });
});

test('uses the most capable backend the browser offers', async ({ page }) => {
  const hasWebGPU = await page.evaluate(async () => Boolean(await (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter()));
  const init = await page.evaluate(() => window.harness.init());
  expect(init.ok).toBe(true);
  if (init.ok) expect(init.backend).toBe(hasWebGPU ? 'webgpu' : 'webgl2');
});

// Scenario: No usable graphics
test('reports when the device has no usable 3D graphics', async ({ page }) => {
  const init = await page.evaluate(() => window.harness.init({ breakGraphics: true }));
  expect(init.ok).toBe(false);
  if (!init.ok) expect(init.error).toMatch(/cannot render Kynepix videos/);
});

// Scenarios: Colours of a held photo, Fine detail at 1080p, Colours in the exported file
test('a held photo keeps its colours and fine detail, in the preview and in the exported file', async ({ page }) => {
  test.setTimeout(180_000);
  await page.evaluate(() => window.harness.init({ photos: 8, forceWebGL: true }));
  const r = await page.evaluate(() => window.harness.fidelity({ width: 1920, height: 1080, forceWebGL: true, exportToo: true }));
  expect(r.rect.h).toBeCloseTo(1080, 0); // full screen
  expect(r.preview.worstPatch).toBeLessThanOrEqual(3);
  expect(r.preview.contrast).toBeGreaterThan(0.95);
  expect(r.exported!.worstPatch).toBeLessThanOrEqual(6);
  expect(r.exported!.contrast).toBeGreaterThan(0.85);
  expect(r.exported!.contrast).toBeLessThan(1.15);
  expect(r.exported!.psnr).toBeGreaterThan(30);
});

// Photos that stand out from the surface cast shadows on their neighbours, but not on the one being shown.
test('a held photo keeps its colours in every template', async ({ page }) => {
  test.setTimeout(180_000);
  for (const [template, settings] of [
    ['kinetic-mosaic', {}],
    ['assembly-point', { shape: 'cylinder' }],
    ['mobile', {}],
    ['endless-stairs', { gravity: 'turning' }],
    ['infinite-zoom', {}],
    ['collage-plane', { shape: 'tunnel' }],
  ] as const) {
    await page.evaluate((o) => window.harness.init({ photos: 8, forceWebGL: true, ...o }), { template, settings: settings as Record<string, string> });
    const r = await page.evaluate(() => window.harness.fidelity({ width: 1920, height: 1080, forceWebGL: true }));
    expect(r.rect.h, template).toBeCloseTo(1080, 0);
    expect(r.preview.worstPatch, template).toBeLessThanOrEqual(3);
    expect(r.preview.contrast, template).toBeGreaterThan(0.95);
  }
});
