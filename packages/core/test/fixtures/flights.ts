// Camera flights of every template and setting (specs/scene-planning: Camera
// clear of the photos). In several files, so that they run side by side.
import { describe, expect, it } from 'vitest';
import { dot } from '../../src/plan/shape';
import { heightAt } from '../../src/sim/surface';
import { WorldSimulator } from '../../src/sim/world';
import type { Template } from '../../src/template/schema';
import { plan, size, sub, unit, variations } from './builtin';

/** Where a point is relative to the photo being flown from, whatever the template's space. */
const view = (sim: WorldSimulator, t: number) => {
  const { camera } = sim.stateAt(t);
  return { position: camera.position, forward: unit(sub(camera.target, camera.position)), up: unit(camera.up) };
};

export function testFlights(pick: (t: Template) => boolean) {
  describe('flights', () => {
    it.each(variations.filter(([, t]) => pick(t)))('%s: the camera never jumps or turns suddenly', (_, t, settings) => {
      const p = plan(t, 12, 8, settings);
      const sim = new WorldSimulator(p);
      for (const m of p.moves) {
        // A zoom changes space when it ends, so it is checked from just after its start to just before its end.
        const inner = p.world.kind === 'nested' ? 1e-6 : -0.02;
        const n = 120;
        const step = (m.end - m.start - 2 * inner) / n;
        const views = Array.from({ length: n + 1 }, (_, i) => view(sim, m.start + inner + i * step));
        const steps = views.slice(1).map((v, i) => size(sub(v.position, views[i]!.position)));
        const path = steps.reduce((a, b) => a + b, 0);
        views.slice(1).forEach((v, i) => {
          expect(steps[i]!).toBeLessThan(0.06 * path + 1e-6);
          expect(Math.acos(Math.min(1, dot(v.forward, views[i]!.forward)))).toBeLessThan(0.15);
          expect(Math.acos(Math.min(1, dot(v.up, views[i]!.up)))).toBeLessThan(0.15);
          expect(Math.abs(dot(v.forward, v.up))).toBeLessThan(0.95);
          if (i > 0) expect(Math.abs(steps[i]! - steps[i - 1]!)).toBeLessThan(0.02 * path + 1e-6);
        });
      }
    });

    it.each(variations.filter(([, t]) => t.layout.kind !== 'nested' && pick(t)))('%s: the camera never cuts through the photos', (_, t, settings) => {
      for (const seed of [1, 2]) {
        const p = plan(t, 24, seed, settings);
        const sim = new WorldSimulator(p);
        const { shape } = p.world;
        for (const m of p.moves) {
          if (m.flight.kind !== 'sheet') continue;
          const near = Math.min(p.visits[m.index]!.distance, p.visits[m.index + 1]!.distance);
          for (let time = m.start; time <= m.end; time += 1 / 15) {
            const s = sim.stateAt(time);
            const [x, y, z] = s.camera.position;
            const r = shape.radius;
            const [height, along] =
              shape.kind === 'flat'
                ? [z, x]
                : shape.kind === 'sphere'
                  ? [Math.hypot(x, y, z) - r, 0]
                  : shape.kind === 'cylinder'
                    ? [Math.hypot(x, z) - r, 0]
                    : // Inside a curve the camera can pass the middle: then the far side must still be clear.
                      [r - Math.hypot(x, z - r) + (shape.kind === 'arc' ? Math.max(0, z - r) * 2 : 0), 0];
            const wave = shape.kind === 'flat' && s.surfaceMoving ? heightAt(s.surface, along, y) : 0;
            expect(height - wave, `move ${m.index} at ${time}`).toBeGreaterThan(0.2 * near);
          }
        }
      }
    });
  });
}
