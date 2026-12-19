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
  expect(state.coverage).toBeGreaterThan(0.45);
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
    expect(r.coverage).toBeGreaterThan(0.5);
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
