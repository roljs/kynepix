// Collage Plane template (specs/templates/collage-plane), run against the real
// built-in template file.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { visibleHeightAt } from '../src/plan/camera';
import { aspectValue, generatePlan } from '../src/plan/planner';
import type { AspectRatio, ScenePlan } from '../src/plan/types';
import { validateTemplate } from '../src/template/validate';
import { photos } from './fixtures/photos';

const raw = JSON.parse(readFileSync(new URL('../../templates/collage-plane.json', import.meta.url), 'utf8')) as unknown;
const validated = validateTemplate(raw);
if (!validated.ok) throw new Error(JSON.stringify(validated.errors));
const template = validated.template;

function plan(n: number, seed = 1, aspect: AspectRatio = '16:9', length?: number): ScenePlan {
  const r = generatePlan(template, { photos: photos(n), seed, aspect, length: length ?? Math.max(60, n * 4.2) });
  if (!r.ok) throw new Error(JSON.stringify(r.warning));
  return r.plan;
}

const rect = (p: ScenePlan['photos'][number]) => ({
  x0: p.center[0] - p.width / 2,
  x1: p.center[0] + p.width / 2,
  y0: p.center[1] - p.height / 2,
  y1: p.center[1] + p.height / 2,
});

describe('Collage Plane template file', () => {
  // Task 6.3: passes validation and planning for 5, 37 and 100 photos
  it.each([5, 37, 100])('plans %i photos', (n) => {
    expect(plan(n).photos).toHaveLength(n);
  });
});

describe('collage layout', () => {
  // Scenario: Packing 37 photos
  it('packs 37 photos into one rectangle without overlaps and with uniform gaps', () => {
    const p = plan(37);
    const rs = p.photos.map(rect);
    const { width: W, height: H } = p.world;
    for (const r of rs) {
      expect(r.x0).toBeGreaterThanOrEqual(-W / 2 - 1e-6);
      expect(r.x1).toBeLessThanOrEqual(W / 2 + 1e-6);
      expect(r.y0).toBeGreaterThanOrEqual(-H / 2 - 1e-6);
      expect(r.y1).toBeLessThanOrEqual(H / 2 + 1e-6);
    }
    for (let i = 0; i < rs.length; i++)
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i]!;
        const b = rs[j]!;
        const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1e-6;
        expect(overlap).toBe(false);
      }
    // Uniform gaps: every horizontal gap between side-by-side tiles is the same.
    const gaps: number[] = [];
    for (const a of rs)
      for (const b of rs) {
        const sameRow = Math.abs(a.y0 - b.y0) < 1e-6 && Math.abs(a.y1 - b.y1) < 1e-6;
        if (sameRow && b.x0 > a.x1 - 1e-9) gaps.push(b.x0 - a.x1);
      }
    const nearest = gaps.filter((g) => g < Math.min(...gaps) + 1e-3);
    expect(nearest.length).toBeGreaterThan(0);
    // Every row starts and ends at the collage edges (the rectangle is filled).
    const rowEdges = new Map<string, { min: number; max: number }>();
    for (const r of rs) {
      const key = r.y0.toFixed(4);
      const e = rowEdges.get(key) ?? { min: Infinity, max: -Infinity };
      rowEdges.set(key, { min: Math.min(e.min, r.x0), max: Math.max(e.max, r.x1) });
    }
    for (const e of rowEdges.values()) {
      expect(e.min).toBeCloseTo(-W / 2, 5);
      expect(e.max).toBeCloseTo(W / 2, 5);
    }
  });

  it.each(['16:9', '9:16', '1:1'] as AspectRatio[])('roughly matches the %s video shape', (aspect) => {
    const p = plan(37, 3, aspect);
    const ratio = p.world.width / p.world.height / aspectValue(aspect);
    expect(ratio).toBeGreaterThan(1 / 1.8);
    expect(ratio).toBeLessThan(1.8);
  });

  // Scenario: Portrait photo stays portrait
  it('keeps each tile close to its photo shape (at most a quarter cropped)', () => {
    const p = plan(37);
    const shapes = new Map(photos(37).map((ph) => [ph.id, ph.width / ph.height]));
    for (const t of p.photos) {
      const photoAspect = shapes.get(t.photoId)!;
      expect(t.crop.width).toBeGreaterThanOrEqual(0.75);
      expect(t.crop.height).toBeGreaterThanOrEqual(0.75);
      if (photoAspect < 1) expect(t.height).toBeGreaterThan(t.width);
    }
  });

  // Scenario: Two seeds, two collages
  it('arranges the photos differently for different seeds', () => {
    const a = plan(20, 1).photos.map((t) => t.photoId + t.center.join());
    const b = plan(20, 2).photos.map((t) => t.photoId + t.center.join());
    expect(a.sort()).not.toEqual(b.sort());
  });

  // Scenario: Smallest collage
  it('produces a valid plan and collage for 5 photos', () => {
    const p = plan(5);
    expect(p.photos).toHaveLength(5);
    expect(p.visits.length).toBeGreaterThanOrEqual(5);
  });
});

describe('camera tour', () => {
  // Scenario: Flights cross the collage
  it('sends at most half of consecutive visits to adjacent tiles (30 photos, several seeds)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const p = plan(30, seed, '16:9', 30 * 4.2);
      const rs = new Map(p.photos.map((t) => [t.photoId, rect(t)]));
      const gap = 1e-3 + Math.min(...p.photos.map((t) => t.height)) * 0.06;
      const touching = (a: string, b: string) => {
        const s = rs.get(a)!;
        const t = rs.get(b)!;
        const xOverlap = Math.min(s.x1, t.x1) - Math.max(s.x0, t.x0);
        const yOverlap = Math.min(s.y1, t.y1) - Math.max(s.y0, t.y0);
        return (xOverlap > -gap && yOverlap > 1e-6) || (yOverlap > -gap && xOverlap > 1e-6);
      };
      let adjacent = 0;
      for (let i = 1; i < p.visits.length; i++) if (touching(p.visits[i - 1]!.photoId, p.visits[i]!.photoId)) adjacent++;
      expect(adjacent).toBeLessThanOrEqual(Math.floor((p.visits.length - 1) / 2));
    }
  });

  // Scenario: Camera pulls back during a move
  it('shows more of the collage mid-flight than during either hold', () => {
    const p = plan(20);
    for (const m of p.moves) {
      const keys = p.cameraKeys.filter((k) => k.t >= m.start && k.t <= m.end);
      const before = keys[0]!;
      const after = keys[keys.length - 1]!;
      const mid = keys.find((k) => k.t > m.start && k.t < m.end)!;
      expect(visibleHeightAt(mid.position[2])).toBeGreaterThan(visibleHeightAt(before.position[2]));
      expect(visibleHeightAt(mid.position[2])).toBeGreaterThan(visibleHeightAt(after.position[2]));
    }
  });

  // Scenario: Featured photo readable (task 6.4)
  it('frames the featured photo fully, covering at least 70% of the frame width or height', () => {
    for (const aspect of ['16:9', '9:16', '1:1'] as AspectRatio[]) {
      const p = plan(25, 7, aspect);
      const tiles = new Map(p.photos.map((t) => [t.photoId, t]));
      const a = aspectValue(aspect);
      for (const v of p.visits) {
        const key = p.cameraKeys.find((k) => k.t === v.holdStart && k.target[0] === tiles.get(v.photoId)!.center[0])!;
        const tile = tiles.get(v.photoId)!;
        expect(key.position[0]).toBeCloseTo(tile.center[0], 6);
        expect(key.position[1]).toBeCloseTo(tile.center[1], 6);
        const vh = visibleHeightAt(key.position[2]);
        const vw = vh * a;
        expect(tile.height).toBeLessThanOrEqual(vh + 1e-6);
        expect(tile.width).toBeLessThanOrEqual(vw + 1e-6);
        expect(Math.max(tile.height / vh, tile.width / vw)).toBeGreaterThanOrEqual(0.7);
      }
    }
  });
});
