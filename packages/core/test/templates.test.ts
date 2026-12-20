// Every built-in template with every one of its settings
// (specs/template-definition: Template settings; specs/templates/*).
import { describe, expect, it } from 'vitest';
import { aspectValue, visibleHeightAt } from '../src/plan/camera';
import { generatePlan } from '../src/plan/planner';
import { piecesOf } from '../src/plan/fragments';
import { cross, dot } from '../src/plan/shape';
import type { Vec3 } from '../src/plan/types';
import { WorldSimulator } from '../src/sim/world';
import { applySettings } from '../src/template/settings';
import type { Template } from '../src/template/schema';
import { validateTemplate } from '../src/template/validate';
import { byId, plan, size, sub, unit, variations } from './fixtures/builtin';
import { photos } from './fixtures/photos';

describe('every template and setting', () => {
  it.each(variations)('%s: shows each photo straight, whole and full screen', (_, t, settings) => {
    for (const aspect of ['16:9', '9:16'] as const) {
      const p = plan(t, 12, 3, settings, aspect);
      const sim = new WorldSimulator(p);
      for (const v of p.visits) {
        const tile = p.photos[v.tile]!;
        const s = sim.stateAt((v.holdStart + v.holdEnd) / 2);
        const at = s.tiles[v.tile]!;
        expect(at.visible).toBe(true);
        expect(at.scale).toBe(1);
        expect(size(sub(at.center, (v.place ?? tile).center))).toBeLessThan(1e-4);
        expect(s.focus).toEqual({ photoId: v.photoId, tile: v.tile, amount: 1 });
        expect(s.flat).toContainEqual({ tile: v.tile, amount: 1 });
        expect(s.surface.z.every((z) => z === 0)).toBe(true);
        // Straight in front, upright, and reaching the frame's edges one way.
        const n = cross(at.right, at.up);
        const back = sub(s.camera.position, at.center);
        expect(dot(unit(back), n)).toBeCloseTo(1, 5);
        expect(dot(unit(s.camera.up), at.up)).toBeCloseTo(1, 5);
        const vh = visibleHeightAt(size(back));
        expect(Math.max(tile.height / vh, tile.width / (vh * aspectValue(aspect)))).toBeCloseTo(1, 4);
      }
    }
  });

  it.each(variations)('%s: plans 5 and 200 photos, the same way every time', (_, t, settings) => {
    for (const n of [5, 200]) {
      const p = plan(t, n, 11, settings);
      expect(new Set(p.visits.map((v) => v.photoId)).size).toBe(n);
      expect(JSON.stringify(plan(t, n, 11, settings))).toBe(JSON.stringify(p));
      expect(JSON.stringify(p)).not.toMatch(/null|NaN/);
    }
  });
});

describe('template settings', () => {
  // Scenario: Setting changes the video
  it('change the plan; values that do not exist fall back to the default', () => {
    const t = byId('collage-plane');
    expect(plan(t, 12, 1, { shape: 'sphere' }).world.shape.kind).toBe('sphere');
    expect(plan(t, 12, 1, { shape: 'teapot', 'flight-height': Number.NaN })).toEqual(plan(t, 12, 1));
    expect(applySettings(t, { 'flight-height': 99 }).choreography.flight.height).toBe(2.5);
  });

  // Scenario: Template with a broken setting
  it('are checked with the template', () => {
    const t = structuredClone(byId('collage-plane')) as Template;
    const s = t.settings!.find((x) => x.id === 'flight-height')!;
    if (s.kind === 'slider') s.path = 'choreography.flight.hieght';
    const v = validateTemplate(t);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.errors.some((e) => e.message.includes('"flight-height"'))).toBe(true);
  });

  // Scenario: Surprise me
  it('can leave the choice to the seed', () => {
    const kinds = new Set(Array.from({ length: 30 }, (_, seed) => plan(byId('collage-plane'), 8, seed, { shape: 'surprise' }).world.shape.kind));
    expect([...kinds].sort()).toEqual(['arc', 'cylinder', 'flat', 'sphere', 'tunnel']);
  });
});

describe('collage shapes', () => {
  it.each(['arc', 'cylinder', 'tunnel', 'sphere'])('%s: photos do not overlap', (shape) => {
    const p = plan(byId('collage-plane'), 37, 2, { shape });
    const round = p.world.shape.closed ? 2 * Math.PI * p.world.shape.radius : Infinity;
    for (const a of p.photos)
      for (const b of p.photos) {
        if (a === b) continue;
        let ds = Math.abs(a.sheet[0] - b.sheet[0]);
        ds = Math.min(ds, round - ds);
        // On a sphere, distances along s shrink towards the poles.
        if (shape === 'sphere') ds *= Math.cos(Math.max(Math.abs(a.sheet[1]), Math.abs(b.sheet[1])) / p.world.shape.radius);
        const apart = ds > (a.width + b.width) / 2 - 1e-5 || Math.abs(a.sheet[1] - b.sheet[1]) > (a.height + b.height) / 2 - 1e-5;
        expect(apart, `${a.photoId} and ${b.photoId}`).toBe(true);
      }
  });

  // Scenario: Flight under the collage
  it('some flights pass behind the collage when asked to, and the collage curls so it is never seen edge-on', () => {
    const p = plan(byId('collage-plane'), 12, 3, { 'flight-path': 'around' });
    const loops = p.moves.filter((m) => m.flight.kind === 'loop');
    expect(loops.length).toBeGreaterThan(p.moves.length / 2);
    const sim = new WorldSimulator(p);
    for (const m of loops) {
      let lowest = Infinity;
      for (let u = 0; u <= 1; u += 0.01) {
        const s = sim.stateAt(m.start + u * (m.end - m.start));
        lowest = Math.min(lowest, s.camera.position[2]);
        const direction = unit(s.camera.position);
        if (Math.abs(direction[2]) < 0.3) expect(s.tiles.some((x) => x.bend && Math.abs(dot(cross(x.right, x.up), direction)) > 0.6)).toBe(true);
      }
      expect(lowest).toBeLessThan(-3);
    }
  });
});

describe('templates keep their essence', () => {
  it('Kinetic Mosaic: photos stand at different depths', () => {
    expect(new Set(plan(byId('kinetic-mosaic'), 12, 1).photos.map((p) => p.lift)).size).toBe(12);
  });

  it('Assembly Point: pieces cover the photo exactly and float at their own depths', () => {
    const p = plan(byId('assembly-point'), 12, 1);
    p.photos.forEach((_, i) => {
      const { pieces } = piecesOf(p, i);
      expect(pieces.length).toBeGreaterThan(8);
      expect(pieces.reduce((s, x) => s + (x.u1 - x.u0) * (x.v1 - x.v0), 0)).toBeCloseTo(1, 9);
      expect(new Set(pieces.map((x) => x.depth)).size).toBe(pieces.length);
    });
  });

  // Scenarios: Photo comes to rest, Machine in motion
  it.each([5, 24, 200])('Mobile: %i photos ride on turning wheels, and each is still and in front when it is visited', (n) => {
    const p = plan(byId('mobile'), n, 1);
    const sim = new WorldSimulator(p);
    const machine = p.machine!;
    expect(machine.wheels.flatMap((w) => w.tiles).sort((a, b) => a - b)).toEqual(p.photos.map((_, i) => i));
    expect(new Set(machine.wheels.map((w) => Math.sign(w.speed))).size).toBe(Math.min(2, machine.wheels.length));
    for (const m of p.moves.slice(0, 4)) {
      const [before, mid] = [m.start, (m.start + m.end) / 2].map((t) => sim.stateAt(t).tiles);
      expect(mid!.filter((t, i) => size(sub(t.center, before![i]!.center)) > 0.3).length).toBeGreaterThan(n * 0.8);
    }
    for (const v of p.visits.slice(0, 12)) {
      const s = sim.stateAt((v.holdStart + v.holdEnd) / 2);
      const z = s.tiles[v.tile]!.center[2];
      s.tiles.forEach((t, i) => i !== v.tile && expect(t.center[2] + p.photos[i]!.width / 2).toBeLessThan(z + p.photos[i]!.width / 2));
      for (const b of s.boxes) expect(b.center[2]).toBeLessThan(z);
    }
  });

  it('Mobile: nothing jumps from one frame to the next', () => {
    const p = plan(byId('mobile'), 12, 4);
    const sim = new WorldSimulator(p);
    let last = sim.stateAt(0);
    for (let t = 1 / 60; t < 20; t += 1 / 60) {
      const now = sim.stateAt(t);
      now.tiles.forEach((x, i) => expect(size(sub(x.center, last.tiles[i]!.center))).toBeLessThan(0.35));
      expect(now.boxes.length).toBe(last.boxes.length);
      last = now;
    }
  });

  // Scenario: Fewer photos on each wheel
  it('Mobile: fewer photos on each wheel make more wheels', () => {
    const wheels = (k: number) => plan(byId('mobile'), 24, 1, { 'photos-per-mobile': k }).machine!.wheels.length;
    expect([wheels(3), wheels(8)]).toEqual([8, 3]);
  });

  it('Endless Stairs: always climbs, or always descends, even when photos come round again', () => {
    const r = generatePlan(byId('endless-stairs'), { photos: photos(5), seed: 2, aspect: '16:9', length: 90 });
    if (!r.ok) throw new Error('warning');
    expect(r.plan.visits.length).toBeGreaterThan(10);
    r.plan.visits.slice(1).forEach((v, i) => expect(r.plan.photos[v.tile]!.center[1]).toBeGreaterThan(r.plan.photos[r.plan.visits[i]!.tile]!.center[1]));
    const down = plan(byId('endless-stairs'), 12, 2, { direction: 'down' });
    expect(down.photos[11]!.center[1]).toBeLessThan(down.photos[0]!.center[1]);
  });

  it.each(['in', 'out'])('Infinite Zoom (%s): the picture on screen is the same before and after changing space', (direction) => {
    const p = plan(byId('infinite-zoom'), 12, 2, { direction });
    const sim = new WorldSimulator(p);
    for (const m of p.moves) {
      for (const t of [m.start, m.end]) {
        const seen = [t - 1e-7, t + 1e-7].map((x) => {
          const s = sim.stateAt(x);
          const forward = unit(sub(s.camera.target, s.camera.position));
          const up = unit(s.camera.up);
          const right = cross(forward, up);
          // Corners of every visible photo, as they appear on screen.
          return new Map(
            s.tiles.flatMap((tile, i) => {
              if (!tile.visible || tile.scale < 1e-3) return [];
              const { width, height } = p.photos[i]!;
              return [-0.5, 0.5].map((c) => {
                const v = sub([0, 1, 2].map((k) => tile.center[k]! + (tile.right[k]! * c * width + tile.up[k]! * c * height) * tile.scale) as Vec3, s.camera.position);
                return [`${i} ${c}`, [dot(v, right) / dot(v, forward), dot(v, up) / dot(v, forward)]] as const;
              });
            }),
          );
        });
        for (const i of [m.index, m.index + 1]) {
          for (const c of [-0.5, 0.5]) {
            const [a, b] = seen.map((x) => x.get(`${i} ${c}`));
            if (!a || !b) continue;
            const off = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
            expect(off).toBeLessThan(0.002 * Math.max(1, Math.hypot(...a)));
          }
        }
      }
    }
  });
});
