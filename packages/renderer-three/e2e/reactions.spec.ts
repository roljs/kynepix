// What the sound does to the photo shown full screen, on real frames
// (specs/music-sync: Photos react to the sound).
import { expect, test, type Page } from '@playwright/test';

type Style = 'lean' | 'pop' | 'wave' | 'dance' | 'burst' | 'levels';

test.describe.configure({ mode: 'parallel' });

/** Mean difference per pixel, in levels of 255, between frames with a reaction and the same ones without: in the photo's middle, and in its corners. */
async function change(page: Page, template: string, style: Style, strength: number, where: 'beat' | 'late' | 'move') {
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
  return page.evaluate(
    async ([template, style, strength, where]) => {
      const h = window.harness;
      const frame = async (strength: number) => {
        await h.init({ template: template as 'flock', photos: 12, musicSeconds: 60, width: 320, height: 180, forceWebGL: true, reaction: { style, strength } });
        const { visits, moves, music } = h.plan()!;
        const v = visits.find((x, i) => i > 0 && x.holdEnd - x.holdStart > 1.6)!;
        // The beats themselves do not depend on the reaction.
        const beat = music.pulses!.find(([t]) => t > v.holdStart + 0.4)![0];
        const m = moves[2]!;
        await h.renderAt(where === 'move' ? (m.start + m.end) / 2 : beat + (where === 'beat' ? 0.06 : 0.45));
        return h.pixels();
      };
      const [a, b] = [await frame(strength), await frame(0)];
      const sums = { middle: 0, corners: 0, all: 0 };
      const counts = { middle: 0, corners: 0, all: 0 };
      for (let y = 0; y < 180; y++)
        for (let x = 0; x < 320; x++) {
          const i = (y * 320 + x) * 4;
          const d = (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!)) / 3;
          const from = Math.hypot(x - 160, y - 90);
          for (const [area, inside] of [['all', true], ['middle', from < 30], ['corners', from > 95]] as const)
            if (inside) {
              sums[area] += d;
              counts[area]++;
            }
        }
      return { middle: sums.middle / counts.middle, corners: sums.corners / counts.corners, all: sums.all / counts.all };
    },
    [template, style, strength, where] as const,
  );
}

for (const style of ['lean', 'pop', 'wave', 'dance', 'burst', 'levels'] as const) {
  test(`${style}: changes the photo full screen, and no transition`, async ({ page }) => {
    for (const template of ['collage-plane', 'flock', 'infinite-zoom']) {
      expect((await change(page, template, style, 1, 'beat')).all, template).toBeGreaterThan(0.4);
      expect((await change(page, template, style, 2, 'move')).all, template).toBe(0);
    }
  });
}

// Scenario: Nothing to react to
test('the layer over the photo looks exactly like the photo', async ({ page }) => {
  for (const style of ['pop', 'wave', 'burst'] as const) expect((await change(page, 'collage-plane', style, 0.0005, 'beat')).all, style).toBeLessThan(0.3);
});

// Scenario: Ripples
test('a ripple starts in the middle and runs to the edges', async ({ page }) => {
  const [early, late] = [await change(page, 'shapeshifter', 'wave', 1, 'beat'), await change(page, 'shapeshifter', 'wave', 1, 'late')];
  expect(early.middle).toBeGreaterThan(1);
  expect(late.corners).toBeGreaterThan(0.5);
});
