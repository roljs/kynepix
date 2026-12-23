// Point Cloud on real frames (specs/templates/point-cloud). Few particles, as the tests draw without a graphics card.
import { expect, test, type Page } from '@playwright/test';

type Options = Parameters<typeof window.harness.init>[0];
const base: Options = { template: 'point-cloud', photos: 8, length: 60, seed: 7, width: 320, height: 180, forceWebGL: true, quality: 'medium' };

test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
  // Frames as pictures, and how far apart two of them are: the mean and the largest difference of 255.
  await page.evaluate(() => {
    const view = document.getElementById('view') as HTMLCanvasElement;
    const frames = new Map<string, Uint8ClampedArray>();
    Object.assign(window, {
      snap: async (name: string, t: number) => {
        await window.harness.renderAt(t);
        const c = new OffscreenCanvas(view.width, view.height).getContext('2d')!;
        c.drawImage(view, 0, 0);
        frames.set(name, c.getImageData(0, 0, view.width, view.height).data);
      },
      apart: (a: string, b: string) => {
        const [x, y] = [frames.get(a)!, frames.get(b)!];
        let sum = 0;
        let largest = 0;
        for (let i = 0; i < x.length; i++) {
          const d = Math.abs(x[i]! - y[i]!);
          sum += d;
          largest = Math.max(largest, d);
        }
        return { mean: sum / x.length, largest };
      },
    });
  });
});

declare global {
  interface Window {
    snap(name: string, t: number): Promise<void>;
    apart(a: string, b: string): { mean: number; largest: number };
  }
}

const init = (page: Page, options: Options = {}) => page.evaluate((o) => window.harness.init(o), { ...base, ...options });

// Scenario: Photo at rest
test('starts and ends as exactly the photo shown full screen', async ({ page }) => {
  await init(page);
  const jumps = await page.evaluate(async () => {
    const out = [];
    for (const m of window.harness.plan()!.moves.slice(0, 3))
      for (const t of [m.start, m.end]) {
        await window.snap('before', t - 0.001);
        await window.snap('after', t + 0.001);
        out.push(window.apart('before', 'after').mean);
      }
    return out;
  });
  for (const mean of jumps) expect(mean).toBeLessThan(0.5);
});

// Scenario: Jump in the preview
test('shows the same after a jump as when played', async ({ page }) => {
  await init(page);
  const { apart, moved } = await page.evaluate(async () => {
    const { moves } = window.harness.plan()!;
    const [a, b] = [moves[1]!, moves[2]!];
    const t = (a.start + a.end) / 2;
    for (let x = a.start; x < t; x += 1 / 10) await window.harness.renderAt(x);
    await window.snap('played', t);
    // Away, also to later in the same move, and back.
    await window.harness.renderAt(b.start + 1);
    await window.snap('later', a.start + (a.end - a.start) * 0.7);
    await window.snap('jumped', t);
    return { apart: window.apart('played', 'jumped'), moved: window.apart('played', 'later').mean };
  });
  expect(apart.largest).toBeLessThanOrEqual(2);
  expect(moved).toBeGreaterThan(1); // it does move
});

test('every setting changes the cloud', async ({ page }) => {
  const middle = async (name: string, settings: Record<string, number>) => {
    await init(page, { settings, quality: 'high' });
    await page.evaluate(async (n) => {
      const m = window.harness.plan()!.moves[1]!;
      await window.snap(n, m.start + (m.end - m.start) * 0.5);
    }, name);
  };
  await middle('default', {});
  for (const [id, value] of Object.entries({ density: 0.1, lifetime: 0.5, turbulence: 2.5, eddies: 2.4, wind: 2.5, vortex: 2.5, gravity: 1.5, mass: 5, grain: 1.8, blur: 0 })) {
    await middle(id, { [id]: value });
    expect((await page.evaluate((n) => window.apart('default', n), id)).mean, id).toBeGreaterThan(0.5);
  }
});

// Scenario: Gravity
test('grains fall with gravity and rise against it', async ({ page }) => {
  const height = async (gravity: number) => {
    await init(page, { settings: { gravity, wind: 0, vortex: 0, turbulence: 0.2 } });
    return page.evaluate(async () => {
      const view = document.getElementById('view') as HTMLCanvasElement;
      const m = window.harness.plan()!.moves[1]!;
      await window.harness.renderAt(m.start + (m.end - m.start) * 0.55);
      const c = new OffscreenCanvas(view.width, view.height).getContext('2d')!;
      c.drawImage(view, 0, 0);
      const { data } = c.getImageData(0, 0, view.width, view.height);
      // Where the light is on average: 0 at the top, 1 at the bottom.
      let light = 0;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const l = Math.max(0, data[i]! + data[i + 1]! + data[i + 2]! - 60);
        light += l;
        sum += (l * Math.floor(i / 4 / view.width)) / view.height;
      }
      return sum / light;
    });
  };
  expect(await height(1)).toBeGreaterThan((await height(-1)) + 0.1);
});
