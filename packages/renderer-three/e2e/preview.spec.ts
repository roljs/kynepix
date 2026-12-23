// Preview playback (task 9.2).
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
  const init = await page.evaluate(() => window.harness.init({ forceWebGL: true, musicSeconds: 90, width: 320, height: 180 }));
  expect(init.ok).toBe(true);
});

// Scenario: Seek in the preview
test('seeks to a time, shows that frame, and plays on from there in sync with the music', async ({ page }) => {
  await page.evaluate(() => window.harness.preview.seek(65));
  let s = await page.evaluate(() => window.harness.preview.status());
  expect(s.lastFrame).toBe(65);
  expect(s.audioTime).toBeCloseTo(65, 1);
  // Play for at least 1.2 s, timed inside the page so slow test machines do not skew it.
  const run = await page.evaluate(async () => {
    const t0 = performance.now();
    await window.harness.preview.play();
    await new Promise((r) => setTimeout(r, 1200));
    // The sound can stall for a moment on a busy computer; the picture must follow it, not run ahead.
    while (window.harness.preview.status().time <= 65.5 && performance.now() - t0 < 10_000) await new Promise((r) => setTimeout(r, 10));
    return { status: window.harness.preview.status(), elapsed: (performance.now() - t0) / 1000 };
  });
  s = run.status;
  expect(s.playing).toBe(true);
  // Playback went on from 65 s, no faster than real time.
  expect(s.time).toBeGreaterThan(65.5);
  expect(s.time - 65).toBeLessThan(run.elapsed + 0.3);
  // The picture follows the music: the last frame drawn is within a few frames of the audio position.
  expect(Math.abs(s.lastFrame! - s.audioTime!)).toBeLessThan(0.25);
  await page.evaluate(() => window.harness.preview.pause());
  const paused = await page.evaluate(() => window.harness.preview.status());
  await page.waitForTimeout(300);
  expect((await page.evaluate(() => window.harness.preview.status())).time).toBe(paused.time);
});

test('restarts from the beginning', async ({ page }) => {
  await page.evaluate(() => window.harness.preview.seek(40));
  await page.evaluate(() => window.harness.preview.restart());
  const s = await page.evaluate(() => window.harness.preview.status());
  expect(s.time).toBe(0);
  expect(s.lastFrame).toBe(0);
});

// Scenario: Slow device
test('skips frames instead of slowing down when rendering is slow', async ({ page }) => {
  await page.evaluate(() => window.harness.preview.setRenderDelay(120)); // ~8 fps at best
  await page.evaluate(() => window.harness.preview.seek(10));
  // Timed inside the page from when playback has started, so test round trips do not count.
  const run = await page.evaluate(async () => {
    await window.harness.preview.play();
    // A busy computer can take a moment to start the sound.
    for (let i = 0; i < 500 && window.harness.preview.status().time <= 10; i++) await new Promise((r) => setTimeout(r, 10));
    const t0 = performance.now();
    const start = window.harness.preview.status().time;
    await new Promise((r) => setTimeout(r, 2000));
    return { s: window.harness.preview.status(), start, wall: (performance.now() - t0) / 1000 };
  });
  const s = run.s;
  expect(s.stats.skipped).toBeGreaterThan(0);
  expect(s.duration).toBe(90);
  // Video time kept pace with real time and the music.
  // (the sound itself can stall briefly on a busy computer; without skipping, video time would reach about 0.3 s).
  expect(s.time - run.start).toBeGreaterThan(run.wall * 0.6);
  expect(Math.abs(s.time - s.audioTime!)).toBeLessThan(0.05);
});
