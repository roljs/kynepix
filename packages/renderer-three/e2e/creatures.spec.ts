// Flock on real frames (specs/templates/flock) and shadows in fast renders
// (specs/scene-rendering: Frames do not depend on when they are drawn).
import { expect, test, type Page } from '@playwright/test';

type Options = NonNullable<Parameters<typeof window.harness.init>[0]>;

const small = { photos: 8, length: 60, width: 320, height: 180 };

async function open(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
}

/** Share of pixels that differ between two versions of the same moment in a flight. */
function compare(page: Page, a: Options, b: Options, u: number) {
  return page.evaluate(
    async ([a, b, u]) => {
      const grab = async (o: Options) => {
        await window.harness.init(o);
        const m = window.harness.plan()!.moves[1]!;
        await window.harness.renderAt(m.start + (m.end - m.start) * u);
        return window.harness.pixels();
      };
      const [p, q] = [await grab(a), await grab(b)];
      let n = 0;
      for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i]! - q[i]!) + Math.abs(p[i + 1]! - q[i + 1]!) + Math.abs(p[i + 2]! - q[i + 2]!) > 12) n++;
      return n / (p.length / 4);
    },
    [a, b, u] as const,
  );
}

for (const creature of ['birds', 'fish']) {
  // Scenarios: No influence, Full influence
  test(`${creature} never show photos in flight, only their colours when asked to`, async ({ page }) => {
    await open(page);
    const o = { ...small, template: 'flock' as const };
    const none = { creature, 'photo-colors': 0 };
    expect(await compare(page, { ...o, settings: none }, { ...o, settings: none, blank: true }, 0.5)).toBe(0);
    const all = { creature, 'photo-colors': 1 };
    expect(await compare(page, { ...o, settings: all }, { ...o, settings: all, blank: true }, 0.5)).toBeGreaterThan(0.1);
    // The photo is there by the time the creature has opened.
    expect(await compare(page, { ...o, settings: none }, { ...o, settings: none, blank: true }, 0.99)).toBeGreaterThan(0.2);
  });
}

// Scenario: Smooth opening
test('a creature turns into its photo without a jump', async ({ page }) => {
  await open(page);
  const steps = await page.evaluate(async (o) => {
    await window.harness.init(o);
    const m = window.harness.plan()!.moves[1]!;
    const out: number[] = [];
    let last: Uint8ClampedArray | undefined;
    for (let t = m.start + (m.end - m.start) * 0.55; t < m.end + 0.5; t += 1 / 60) {
      await window.harness.renderAt(t);
      const now = window.harness.pixels();
      if (last) out.push(now.reduce((s, x, i) => s + Math.abs(x - last![i]!), 0) / (now.length * 0.75));
      last = now;
    }
    return out;
  }, { ...small, template: 'flock' as const });
  // No step stands out from those around it.
  for (let i = 2; i < steps.length - 2; i++) expect(steps[i]!, `step ${i}`).toBeLessThan(2.5 + 1.8 * Math.max(steps[i - 2]!, steps[i - 1]!, steps[i + 1]!, steps[i + 2]!));
  expect(Math.max(...steps)).toBeLessThan(25);
});

for (const template of ['collage-plane', 'flock'] as const)
  test(`shadows belong to the frame they are in: ${template}`, async ({ page }) => {
    await open(page);
    const changed = await page.evaluate(async (o) => {
      await window.harness.init(o);
      const plan = window.harness.plan()!;
      const nextRefresh = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      let worst = 0;
      for (const i of [1, 2, 3]) {
        const m = plan.moves[i]!;
        const t = (m.start + m.end) / 2;
        // Straight after a frame from elsewhere, as in an export, then with time in between.
        await window.harness.renderAt(plan.moves[i - 1]!.start + 1);
        await window.harness.renderAt(t);
        const fast = window.harness.pixels();
        await nextRefresh();
        await window.harness.renderAt(t);
        const slow = window.harness.pixels();
        worst = Math.max(worst, fast.filter((x, k) => Math.abs(x - slow[k]!) > 8).length / fast.length);
      }
      return worst;
    }, { ...small, template });
    expect(changed).toBeLessThan(0.002);
  });
