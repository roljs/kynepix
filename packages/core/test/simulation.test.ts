import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/plan/planner';
import type { ScenePlan } from '../src/plan/types';
import { WorldSimulator } from '../src/sim/world';
import { validateTemplate } from '../src/template/validate';
import { photos } from './fixtures/photos';

const v = validateTemplate(JSON.parse(readFileSync(new URL('../../templates/collage-plane.json', import.meta.url), 'utf8')));
if (!v.ok) throw new Error('invalid template');
const template = v.template;

function plan(seed = 5): ScenePlan {
  const r = generatePlan(template, { photos: photos(16), seed, aspect: '16:9', length: 70 });
  if (!r.ok) throw new Error('warning');
  return r.plan;
}

const maxAbs = (a: Float32Array) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]!));

describe('deterministic simulation', () => {
  // Scenario: Same state after a seek
  it('gives the same world state whether played up to a time or sought straight to it', () => {
    const p = plan();
    const move = p.moves.find((m) => m.start > 15)!;
    const t = (move.start + move.end) / 2 + 0.0123;
    const played = new WorldSimulator(p);
    for (let x = 0; x < t; x += 1 / 30) played.stateAt(x);
    const a = played.stateAt(t);
    const b = new WorldSimulator(p).stateAt(t);
    expect(Array.from(a.surface.z)).toEqual(Array.from(b.surface.z));
    expect(a.camera).toEqual(b.camera);
    expect(maxAbs(a.surface.z)).toBeGreaterThan(0);
  });

  it('gives the same state when asked twice, and after seeking backwards', () => {
    const p = plan();
    const sim = new WorldSimulator(p);
    const m = p.moves[3]!;
    const t1 = m.start + (m.end - m.start) * 0.6;
    const first = Array.from(sim.stateAt(t1).surface.z);
    expect(Array.from(sim.stateAt(t1).surface.z)).toEqual(first);
    sim.stateAt(m.start + 0.1);
    expect(Array.from(sim.stateAt(t1).surface.z)).toEqual(first);
  });

  it('does not depend on the sampling frame rate', () => {
    const p = plan();
    const m = p.moves[2]!;
    const t = m.start + 0.77;
    const at30 = new WorldSimulator(p);
    for (let x = m.start; x < t; x += 1 / 30) at30.stateAt(x);
    const at60 = new WorldSimulator(p);
    for (let x = m.start; x < t; x += 1 / 60) at60.stateAt(x);
    expect(Array.from(at30.stateAt(t).surface.z)).toEqual(Array.from(at60.stateAt(t).surface.z));
  });
});

describe('surface motion', () => {
  // Scenario: Ripple then settle (and every other motion kind)
  it('moves the plane during flights and is calm at the start of every hold', () => {
    const p = plan(11);
    const sim = new WorldSimulator(p);
    const short = Math.min(p.world.width, p.world.height);
    const kinds = new Set<string>();
    for (const m of p.moves) {
      let peak = 0;
      for (let u = 0.05; u < 1; u += 0.05) peak = Math.max(peak, maxAbs(sim.stateAt(m.start + u * (m.end - m.start)).surface.z));
      expect(peak, `${m.motion.kind} move ${m.index}`).toBeGreaterThan(0.01 * short * m.motion.strength);
      expect(peak).toBeLessThan(0.5 * short);
      kinds.add(m.motion.kind);
      expect(maxAbs(sim.stateAt(m.end).surface.z)).toBeLessThan(1e-6);
      expect(maxAbs(sim.stateAt(m.end - 1e-3).surface.z)).toBeLessThan(0.002 * short);
    }
    for (const visit of p.visits) expect(maxAbs(sim.stateAt((visit.holdStart + visit.holdEnd) / 2).surface.z)).toBe(0);
    expect(kinds.size).toBeGreaterThanOrEqual(3);
  });
});

describe('camera motion', () => {
  it('keeps position and velocity continuous at every keyframe boundary', () => {
    const p = plan();
    const sim = new WorldSimulator(p);
    const pos = (t: number) => sim.stateAt(t).camera.position;
    const h = 1e-4;
    for (const m of p.moves) {
      for (const t of [m.start, m.end]) {
        expect(dist(pos(t - h), pos(t + h))).toBeLessThan(1e-3);
        const vBefore = dist(pos(t - h), pos(t - 2 * h)) / h;
        const vAfter = dist(pos(t + 2 * h), pos(t + h)) / h;
        expect(Math.abs(vBefore - vAfter)).toBeLessThan(0.05);
      }
    }
  });

  it('holds still while a photo is featured and overshoots slightly on arrival', () => {
    const p = plan();
    const sim = new WorldSimulator(p);
    const v = p.visits[3]!;
    expect(sim.stateAt(v.holdStart + 0.1).camera).toEqual(sim.stateAt(v.holdEnd - 0.1).camera);
    const m = p.moves.find((x) => x.overshoot > 0.05)!;
    const from = sim.stateAt(m.start).camera.target;
    const to = sim.stateAt(m.end).camera.target;
    const dir = [to[0] - from[0], to[1] - from[1]];
    let beyond = 0;
    for (let u = 0.5; u < 1; u += 0.01) {
      const c = sim.stateAt(m.start + u * (m.end - m.start)).camera.target;
      beyond = Math.max(beyond, (c[0] - to[0]) * dir[0]! + (c[1] - to[1]) * dir[1]!);
    }
    expect(beyond).toBeGreaterThan(0);
  });
});
