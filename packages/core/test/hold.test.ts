// Time on each photo and full-screen holds (specs/scene-planning, specs/templates/collage-plane).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/plan/planner';
import type { MusicTiming, PlanInputs, ScenePlan } from '../src/plan/types';
import { createProject, parseProject, planInputsFor } from '../src/project/model';
import { focusAt } from '../src/sim/world';
import { validateTemplate } from '../src/template/validate';
import { photos } from './fixtures/photos';

const v = validateTemplate(JSON.parse(readFileSync(new URL('../../templates/collage-plane.json', import.meta.url), 'utf8')));
if (!v.ok) throw new Error('invalid template');
const template = v.template;

function plan(n: number, inputs: Partial<PlanInputs> = {}): ScenePlan {
  const r = generatePlan(template, { photos: photos(n), seed: 5, aspect: '16:9', ...inputs });
  if (!r.ok) throw new Error(JSON.stringify(r.warning));
  return r.plan;
}
const holds = (p: ScenePlan) => p.visits.map((x) => x.holdEnd - x.holdStart);

const song = (duration: number, bpm: number): MusicTiming => ({
  duration,
  beats: Array.from({ length: Math.floor((duration * bpm) / 60) }, (_, i) => (i * 60) / bpm),
  beatReliable: true,
  energy: Array.from({ length: duration * 10 }, (_, i) => (i % 400) / 400),
  energyRate: 10,
});

describe('time on each photo', () => {
  // Scenarios: Longer time on each photo, Duration grows with the photos
  it.each([
    [12, 5],
    [40, 4],
    [5, 1],
  ])('holds each of %i photos for at least %d seconds, making the video long enough', (n, holdSeconds) => {
    const p = plan(n, { holdSeconds });
    expect(new Set(p.visits.map((x) => x.photoId)).size).toBe(n);
    expect(Math.min(...holds(p))).toBeGreaterThanOrEqual(holdSeconds - 1e-5);
  });

  it('keeps the length the user set, and warns when the photos do not fit', () => {
    expect(plan(6, { holdSeconds: 4, length: 45 }).duration).toBe(45);
    const r = generatePlan(template, { photos: photos(20), seed: 5, aspect: '16:9', holdSeconds: 6, length: 60 });
    expect(r.ok).toBe(false);
  });

  // Scenario: Song that only just fits
  it.each([90, 120, 128])('shows every photo of a short song at %i BPM for at least a second, on the beat', (bpm) => {
    const music = song(80, bpm);
    const p = plan(25, { holdSeconds: 3, music });
    expect(new Set(p.visits.map((x) => x.photoId)).size).toBe(25);
    expect(Math.min(...holds(p))).toBeGreaterThanOrEqual(1 - 1e-5);
    for (const m of p.moves) expect(Math.min(...music.beats.map((b) => Math.abs(b - m.start)))).toBeLessThan(1e-5);
  });

  it('warns when a song is too short for the photos', () => {
    expect(generatePlan(template, { photos: photos(25), seed: 5, aspect: '16:9', music: song(40, 120) }).ok).toBe(false);
  });

  it('starts new projects at 3 seconds and leaves older ones on the template timing', () => {
    const project = createProject({ id: 'a', name: 'A', now: 1, seed: 1, appVersion: '0' });
    expect(planInputsFor(project, undefined).holdSeconds).toBe(3);
    const older: Partial<typeof project> = { ...project };
    delete older.holdSeconds;
    const r = parseProject(older);
    expect(r.ok && planInputsFor(r.project, undefined).holdSeconds).toBe(undefined);
  });
});

describe('full-screen focus', () => {
  // Scenarios: Featured photo alone on screen, Collage returns during the flight
  it('shows the held photo alone and the whole collage during every move', () => {
    const p = plan(12);
    for (const x of p.visits) expect(focusAt(p, (x.holdStart + x.holdEnd) / 2)).toEqual({ photoId: x.photoId, tile: x.tile, amount: 1 });
    for (const m of p.moves) for (const u of [0, 0.01, 0.5, 0.99, 1]) expect(focusAt(p, m.start + u * (m.end - m.start)).amount).toBe(0);
  });

  it('fades without jumps', () => {
    const p = plan(12);
    let last = 1;
    for (let t = 0; t <= p.duration; t += 1 / 240) {
      const { amount } = focusAt(p, t);
      expect(Math.abs(amount - last)).toBeLessThan(0.05);
      last = amount;
    }
  });
});
