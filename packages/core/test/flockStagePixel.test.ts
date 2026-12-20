// Flock, Shapeshifter and the single-pixel zoom (specs/templates/*).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creatureMesh } from '../src/plan/creature';
import { generatePlan } from '../src/plan/planner';
import type { Flight, ScenePlan } from '../src/plan/types';
import { WorldSimulator } from '../src/sim/world';
import { validateTemplate } from '../src/template/validate';
import { photos } from './fixtures/photos';

function plan(name: string, settings: Record<string, string | number> = {}, count = 12): ScenePlan {
  const v = validateTemplate(JSON.parse(readFileSync(new URL(`../../templates/${name}.json`, import.meta.url), 'utf8')));
  if (!v.ok) throw new Error('invalid template');
  const r = generatePlan(v.template, { photos: photos(count), seed: 5, aspect: '16:9' }, settings);
  if (!r.ok) throw new Error('no plan');
  return r.plan;
}

describe('a photo hidden in a single pixel', () => {
  for (const direction of ['in', 'out'])
    it(`grows from exactly one pixel without jumps (${direction})`, () => {
      const p = plan('infinite-zoom', { size: 'pixel', direction });
      const sim = new WorldSimulator(p);
      for (const m of p.moves) {
        const flight = m.flight as Extract<Flight, { kind: 'dive' }>;
        const inwards = direction === 'in';
        const [inner, outer] = [p.visits[inwards ? m.index + 1 : m.index]!.tile, p.visits[inwards ? m.index : m.index + 1]!.tile];
        const { width, height } = p.photos[inner]!;
        const pixel = p.photos[outer]!.width / flight.pixel!.columns;
        expect(flight.pixel!.scale * Math.max(width, height)).toBeCloseTo(pixel, 5);
        const at = (u: number) => sim.stateAt(m.start + (inwards ? u : 1 - u) * (m.end - m.start)).tiles;
        expect(at(0.02)[inner]!.scale).toBeCloseTo(flight.pixel!.scale, 6);
        expect(at(0.999)[inner]!.scale).toBeCloseTo(flight.scale, 5);
        // The photo around it shows its pixels by the end, not at the start.
        expect(at(0.02)[outer]!.pixels!.amount).toBe(0);
        expect(at(0.95)[outer]!.pixels!.amount).toBe(1);
        let last = 0;
        for (let u = 0.01; u < 1; u += 0.01) {
          const s = at(u)[inner]!.scale;
          expect(s).toBeGreaterThanOrEqual(last - 1e-12);
          last = s;
        }
      }
    });
});

describe('flock', () => {
  it.each(['birds', 'fish'] as const)('cuts %s that cover as much as the tiles they came from', (kind) => {
    const { points, index } = creatureMesh(kind);
    let area = 0;
    let square = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i]! * 4, index[i + 1]! * 4, index[i + 2]! * 4];
      const cross = (k: number) => (points[b + k]! - points[a + k]!) * (points[c + k + 1]! - points[a + k + 1]!) - (points[c + k]! - points[a + k]!) * (points[b + k + 1]! - points[a + k + 1]!);
      expect(cross(0)).toBeGreaterThan(-1e-6); // facing the viewer
      area += cross(0) / 2;
      square += cross(2) / 2;
    }
    expect(area).toBeGreaterThan(0.5);
    expect(square).toBeCloseTo(1, 2); // opens into a whole rectangle
  });

  it('gives creatures that touch different colours', () => {
    const p = plan('flock');
    const { scheme, schemes } = p.flock!;
    const step = Math.min(...p.photos.slice(1).map((t) => Math.hypot(t.sheet[0] - p.photos[0]!.sheet[0], t.sheet[1] - p.photos[0]!.sheet[1])));
    expect(new Set(scheme).size).toBe(schemes.length);
    for (const [i, a] of p.photos.entries())
      for (const [j, b] of p.photos.entries()) if (i !== j && Math.hypot(a.sheet[0] - b.sheet[0], a.sheet[1] - b.sheet[1]) < step * 1.2) expect(scheme[i]).not.toBe(scheme[j]);
  });

  it('keeps wings beating, and flies as many creatures as it takes to fill the sky', () => {
    const p = plan('flock', {}, 5);
    expect(p.photos.length).toBeGreaterThanOrEqual(44);
    const sim = new WorldSimulator(p);
    const m = p.moves[0]!;
    const poses = [0.3, 0.45, 0.6, 0.7].map((u) => sim.stateAt(m.start + u * (m.end - m.start)).tiles[0]!.pose![0]);
    expect(new Set(poses.map((x) => x.toFixed(3))).size).toBeGreaterThan(2);
  });
});

describe('shapeshifter', () => {
  it.each(['flip', 'swirl', 'burst', 'ribbon'])('starts as one whole photo and ends as the next (%s)', (style) => {
    const p = plan('shapeshifter', { style });
    const sim = new WorldSimulator(p);
    for (const m of p.moves.slice(0, 4)) {
      expect((m.flight as Extract<Flight, { kind: 'swap' }>).style).toBe(style);
      const whole = (t: number, tile: number) => {
        const { pieces } = sim.stateAt(t).tiles[tile]!;
        const { width, height } = p.photos[tile]!;
        const { columns, rows } = p.pieces!;
        expect(pieces).toHaveLength(columns * rows);
        for (const [i, piece] of pieces!.entries()) {
          expect(piece.center[0]).toBeCloseTo((((i % columns) + 0.5) / columns - 0.5) * width, 2);
          expect(Math.abs(piece.center[1])).toBeCloseTo(Math.abs(((Math.floor(i / columns) + 0.5) / rows - 0.5) * height), 2);
          expect(piece.right[0]).toBeGreaterThan(0.999);
          expect(piece.up[1]).toBeGreaterThan(0.999);
        }
      };
      whole(m.start + 1e-5, p.visits[m.index]!.tile);
      whole(m.end - 1e-5, p.visits[m.index + 1]!.tile);
    }
  });

  it('shows only the held photo during holds', () => {
    const p = plan('shapeshifter');
    const sim = new WorldSimulator(p);
    for (const v of p.visits) expect(sim.stateAt((v.holdStart + v.holdEnd) / 2).tiles.flatMap((x, i) => (x.visible === false ? [] : [i]))).toEqual([v.tile]);
  });
});
