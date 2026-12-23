// Flights on real frames: no transition may flash to black
// (specs/scene-rendering: No dark frames in transitions).
import { expect, test } from '@playwright/test';

type Options = Parameters<typeof window.harness.init>[0];

const cases: Options[] = [
  { template: 'collage-plane', seed: 1 },
  { template: 'collage-plane', seed: 3 }, // both used to show black frames on arrival
  { template: 'collage-plane', settings: { 'flight-path': 'around' } },
  { template: 'collage-plane', settings: { shape: 'cylinder', 'camera-angle': 40 } },
  { template: 'collage-plane', settings: { shape: 'sphere', 'motion-strength': 2 } },
  { template: 'kinetic-mosaic' },
  { template: 'assembly-point' },
  { template: 'mobile' },
  { template: 'mobile', musicSeconds: 110, reaction: { style: 'mix', strength: 2 } },
  { template: 'collage-plane', musicSeconds: 110, reaction: { style: 'burst', strength: 2 } },
  { template: 'endless-stairs' },
  { template: 'infinite-zoom', settings: { direction: 'out' } },
  { template: 'infinite-zoom', settings: { size: 'pixel' } },
  { template: 'flock', musicSeconds: 110 },
  { template: 'flock', settings: { creature: 'fish', depth: 2.5 } },
  { template: 'point-cloud', photos: 10, quality: 'medium' },
  { template: 'point-cloud', photos: 10, quality: 'medium', settings: { lifetime: 0.5, gravity: 1.5, density: 0.1 } },
  ...['flip', 'swirl', 'burst', 'ribbon'].map((style) => ({ template: 'shapeshifter' as const, settings: { style } as Record<string, string> })),
];

for (const options of cases) {
  test(`every frame of a flight shows photos: ${JSON.stringify(options)}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await page.waitForFunction(() => window.harness?.ready === true);
    const darkest = await page.evaluate(async (o) => {
      await window.harness.init({ photos: 24, length: 110, width: 160, height: 90, forceWebGL: true, ...o });
      const worst = { coverage: 1, t: 0 };
      // Point Cloud draws hundreds of thousands of particles, which takes minutes without a graphics card: fewer of its moves.
      for (const m of window.harness.plan()!.moves.slice(0, o?.template === 'point-cloud' ? 3 : 8)) {
        for (let t = m.start; t <= m.end; t += 1 / 15) {
          const { coverage } = await window.harness.renderAt(t);
          if (coverage < worst.coverage) Object.assign(worst, { coverage, t });
        }
      }
      return worst;
    }, options);
    expect(darkest.coverage, `at ${darkest.t} s`).toBeGreaterThan(0.12);
  });
}
