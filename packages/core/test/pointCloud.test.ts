// Point Cloud (specs/templates/point-cloud): what can be checked without a graphics card.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/plan/planner';
import type { PlanInputs, ScenePlan } from '../src/plan/types';
import { cloudAt, cloudGrid, cloudParticles, turbulence } from '../src/sim/cloud';
import { WorldSimulator } from '../src/sim/world';
import { validateTemplate } from '../src/template/validate';
import { photos } from './fixtures/photos';

const file = () => JSON.parse(readFileSync(new URL('../../templates/point-cloud.json', import.meta.url), 'utf8'));

function plan(settings: Record<string, string | number> = {}, inputs: Partial<PlanInputs> = {}): ScenePlan {
  const v = validateTemplate(file());
  if (!v.ok) throw new Error('invalid template');
  const r = generatePlan(v.template, { photos: photos(12), seed: 5, aspect: '16:9', ...inputs }, settings);
  if (!r.ok) throw new Error('no plan');
  return r.plan;
}

describe('turbulence', () => {
  const N = 32;
  const air = turbulence(N, 3);
  const at = (x: number, y: number, z: number, k: number) => air[(((z + N) % N) * N * N + ((y + N) % N) * N + ((x + N) % N)) * 4 + k]!;

  it('is as strong in every direction, and does not blow anywhere on the whole', () => {
    for (const k of [0, 1, 2]) {
      let sum = 0;
      let square = 0;
      for (let i = k; i < air.length; i += 4) {
        sum += air[i]!;
        square += air[i]! ** 2;
      }
      expect(Math.abs(sum / N ** 3)).toBeLessThan(1e-4);
      expect(Math.sqrt(square / N ** 3)).toBeGreaterThan(0.6);
      expect(Math.sqrt(square / N ** 3)).toBeLessThan(1.4);
    }
  });

  it('is never squeezed together or pulled apart, so grains do not pile up', () => {
    // What flows out of each small cube, next to how much the air changes across it.
    let out = 0;
    let change = 0;
    for (let z = 0; z < N; z++)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const d = [at(x + 1, y, z, 0) - at(x - 1, y, z, 0), at(x, y + 1, z, 1) - at(x, y - 1, z, 1), at(x, y, z + 1, 2) - at(x, y, z - 1, 2)] as const;
          out += (d[0] + d[1] + d[2]) ** 2;
          change += (at(x, y + 1, z, 0) - at(x, y - 1, z, 0)) ** 2 + (at(x + 1, y, z, 1) - at(x - 1, y, z, 1)) ** 2;
        }
    expect(out / change).toBeLessThan(0.15); // coarse differences: not quite 0
  });

  it('depends on nothing but the seed', () => {
    expect(turbulence(8, 3)).toEqual(turbulence(8, 3));
    expect(turbulence(8, 4)).not.toEqual(turbulence(8, 3));
  });
});

describe('the cloud', () => {
  it('has more particles the denser it is, and fewer on lesser devices with the same timing', () => {
    expect(cloudParticles(plan({ density: 1 }))).toBe(10 * cloudParticles(plan({ density: 0.1 })));
    const [high, medium, low] = (['high', 'medium', 'low'] as const).map((quality) => plan({}, { quality })) as [ScenePlan, ScenePlan, ScenePlan];
    expect(cloudParticles(high)).toBeGreaterThan(cloudParticles(medium));
    expect(cloudParticles(medium)).toBeGreaterThan(cloudParticles(low));
    expect(low.moves).toEqual(high.moves);
    expect(low.visits).toEqual(high.visits);
  });

  it.each([16 / 9, 9 / 16, 1, 6, 1 / 6])('cuts a photo of shape %f into cells that are nearly square', (aspect) => {
    for (const count of [500, 60_000, 900_000]) {
      const [columns, rows] = cloudGrid(count, aspect);
      expect(columns * rows).toBeLessThanOrEqual(count);
      expect(columns * rows).toBeGreaterThan(count * 0.9);
      expect(aspect / (columns / rows)).toBeGreaterThan(0.85);
      expect(aspect / (columns / rows)).toBeLessThan(1.15);
    }
  });

  it('is there during moves only, between the photos of the two visits', () => {
    const p = plan();
    const sim = new WorldSimulator(p);
    for (const m of p.moves) {
      const { cloud, tiles } = sim.stateAt((m.start + m.end) / 2);
      expect(cloud).toMatchObject({ move: m.index, from: p.visits[m.index]!.tile, to: p.visits[m.index + 1]!.tile });
      expect(cloud!.time).toBeCloseTo(cloud!.duration / 2, 9);
      expect(tiles.every((t) => !t || !t.visible)).toBe(true); // the cloud draws both photos
    }
    for (const v of p.visits) expect(sim.stateAt((v.holdStart + v.holdEnd) / 2).cloud).toBeUndefined();
    expect(cloudAt(p, undefined, 0)).toBeUndefined();
  });

  it('gets wind of its own for each move', () => {
    const winds = plan().moves.map((m) => (m.flight.kind === 'cloud' ? m.flight.wind : undefined));
    expect(winds.every(Boolean)).toBe(true);
    expect(new Set(winds.map(String)).size).toBe(winds.length);
  });

  it('follows its settings', () => {
    const p = plan({ density: 0.3, lifetime: 2, turbulence: 2, eddies: 0.4, wind: 0.5, vortex: 2.5, gravity: -1.5, mass: 5, grain: 1.2, blur: 0 });
    expect(p.cloud).toMatchObject({ density: 0.3, lifetime: 2, grain: 1.2, blur: 0, forces: { turbulence: 2, eddies: 0.4, wind: 0.5, vortex: 2.5, gravity: -1.5, mass: 5 } });
  });

  it('refuses a density out of range and says which field is wrong', () => {
    const bad = file();
    bad.layout.density = 1.4;
    const v = validateTemplate(bad);
    expect(v.ok).toBe(false);
    expect(JSON.stringify(v)).toContain('layout.density');
  });
});
