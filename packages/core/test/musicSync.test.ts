import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeMusic } from '../src/music/analyze';
import { paramMax, paramMin } from '../src/plan/params';
import { generatePlan } from '../src/plan/planner';
import { phaseOf } from '../src/sim/camera';
import { WorldSimulator } from '../src/sim/world';
import { validateTemplate } from '../src/template/validate';
import { ambientPad, clickTrack, RATE } from './fixtures/audio';
import { photos } from './fixtures/photos';

const v = validateTemplate(JSON.parse(readFileSync(new URL('../../templates/collage-plane.json', import.meta.url), 'utf8')));
if (!v.ok) throw new Error('invalid template');
const template = v.template;

describe('music sync', () => {
  // Scenario: Moves aligned to beats (120 BPM, exported at 30 fps)
  it('starts every camera move within one frame of a detected beat', () => {
    const music = analyzeMusic(clickTrack(120, 60).samples, RATE);
    const r = generatePlan(template, { photos: photos(12), seed: 3, aspect: '16:9', music });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.music).toMatchObject({ used: true, beatSynced: true });
    const frame = 1 / 30;
    for (const m of r.plan.moves) {
      expect(m.onBeat).toBe(true);
      expect(Math.min(...music.beats.map((b) => Math.abs(b - m.start)))).toBeLessThanOrEqual(frame);
    }
  });

  // Scenario: Loud and quiet passages
  it('cuts quickly in loud passages and lingers in quiet ones, whatever time on each photo is set', () => {
    const music = analyzeMusic(clickTrack(120, 120, { gain: (t) => (t < 50 ? 0.06 : 0.9) }).samples, RATE);
    const make = (more: object) => generatePlan(template, { photos: photos(20), seed: 1, aspect: '16:9', music, ...more });
    const r = make({});
    if (!r.ok) throw new Error('no plan');
    const hold = (v: { holdStart: number; holdEnd: number }) => v.holdEnd - v.holdStart;
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const [quiet, loud] = [r.plan.visits.filter((v) => v.holdEnd < 48).map(hold), r.plan.visits.filter((v) => v.holdStart > 55).map(hold)];
    expect(mean(quiet)).toBeGreaterThan(mean(loud) * 1.5);
    expect(r.plan.duration).toBeCloseTo(music.duration, 3);
    // Nothing to set: neither the time on each photo nor the length changes the video.
    expect(make({ holdSeconds: 8, length: 200 })).toEqual(r);
  });

  // Scenario: Moves land on the beat
  it('ends moves on a beat too, and picks the beats that stand out', () => {
    const beats = Array.from({ length: 240 }, (_, i) => i / 2);
    const music = { duration: 120, beats, accents: beats.map((_, i) => (i % 4 ? 0.2 : 1)), beatReliable: true, energy: new Array(1200).fill(0.6) as number[], energyRate: 10 };
    const r = generatePlan(template, { photos: photos(20), seed: 2, aspect: '16:9', music });
    if (!r.ok) throw new Error('no plan');
    for (const m of r.plan.moves) {
      expect(m.surge?.beats).toBeCloseTo((m.end - m.start) * 2, 3);
      expect((m.end * 2) % 1).toBeCloseTo(0, 3);
    }
    const accented = r.plan.moves.filter((m) => Math.abs((m.start / 2) % 1) < 1e-4).length;
    expect(accented / r.plan.moves.length).toBeGreaterThan(0.6);
  });

  // Scenario: Camera answers to the beat
  it('leans in on every beat, only ever towards the photo, and never runs backwards', () => {
    const beats = Array.from({ length: 120 }, (_, i) => i / 2);
    const music = { duration: 60, beats, accents: beats.map(() => 1), beatReliable: true, energy: new Array(600).fill(0.9) as number[], energyRate: 10 };
    const inputs = { photos: photos(8), seed: 2, aspect: '16:9' as const, music };
    const r = generatePlan(template, inputs);
    if (!r.ok) throw new Error('no plan');
    const sim = new WorldSimulator(r.plan);
    const away = (t: number) => {
      const { position, target } = sim.stateAt(t).camera;
      return Math.hypot(...position.map((x, i) => x - target[i]!));
    };
    for (const v of r.plan.visits) {
      const beat = beats.find((b) => b > v.holdStart + 0.1 && b < v.holdEnd - 0.1);
      if (beat === undefined) continue;
      expect(away(beat + 0.02)).toBeLessThan(v.distance * 0.995);
      for (let t = v.holdStart; t < v.holdEnd; t += 0.02) {
        expect(away(t)).toBeLessThanOrEqual(v.distance * 1.00001);
        expect(away(t)).toBeGreaterThan(v.distance * 0.975);
      }
    }
    for (const m of r.plan.moves) {
      expect(phaseOf(m, m.start)).toBeCloseTo(0, 5);
      expect(phaseOf(m, m.end)).toBeCloseTo(1, 5);
      for (let t = m.start; t < m.end; t += 0.01) expect(phaseOf(m, t + 0.01)).toBeGreaterThanOrEqual(phaseOf(m, t));
    }
  });

  // Scenario: Quiet and loud passages
  it('makes world motion stronger in loud passages, within the template bounds', () => {
    const music = analyzeMusic(clickTrack(120, 120, { gain: (t) => (t < 50 ? 0.06 : 0.9) }).samples, RATE);
    const r = generatePlan(template, { photos: photos(30), seed: 8, aspect: '16:9', music });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const quiet = r.plan.moves.filter((m) => m.end < 48).map((m) => m.motion.strength);
    const loud = r.plan.moves.filter((m) => m.start > 55).map((m) => m.motion.strength);
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(quiet.length).toBeGreaterThan(3);
    expect(loud.length).toBeGreaterThan(3);
    expect(mean(loud)).toBeGreaterThan(mean(quiet) * 1.5);
    const strengths = template.motion.palette.map((p) => p.strength);
    const lowest = Math.min(...strengths.map(paramMin)) * template.motion.energyResponse.min;
    const highest = Math.max(...strengths.map((s) => (typeof s === 'number' ? s : 'max' in s ? s.max : Math.max(...s.choices)))) * template.motion.energyResponse.max;
    for (const m of r.plan.moves) {
      expect(m.motion.strength).toBeGreaterThanOrEqual(lowest - 1e-6);
      expect(m.motion.strength).toBeLessThanOrEqual(highest + 1e-6);
    }
  });

  it('makes camera moves faster in loud passages, within the template bounds', () => {
    const music = analyzeMusic(clickTrack(120, 120, { gain: (t) => (t < 50 ? 0.06 : 0.9) }).samples, RATE);
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    for (const seed of [1, 2, 8]) {
      const r = generatePlan(template, { photos: photos(20), seed, aspect: '16:9', music });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const length = (m: { start: number; end: number }) => m.end - m.start;
      const quiet = r.plan.moves.filter((m) => m.end < 45).map(length);
      const loud = r.plan.moves.filter((m) => m.start > 58).map(length);
      expect(mean(loud)).toBeLessThan(mean(quiet) * 0.85);
      for (const m of r.plan.moves) {
        expect(length(m)).toBeGreaterThanOrEqual(paramMin(template.timing.move) - 1e-5);
        expect(length(m)).toBeLessThanOrEqual(paramMax(template.timing.move) + 1e-5);
      }
    }
  });

  // Scenario: Ambient track
  it('still plans a video for a beatless track, without beat sync', () => {
    const music = analyzeMusic(ambientPad(45), RATE);
    expect(music.beatReliable).toBe(false);
    const r = generatePlan(template, { photos: photos(10), seed: 4, aspect: '16:9', music });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.duration).toBeCloseTo(45, 3);
    expect(r.plan.music).toMatchObject({ used: true, beatSynced: false });
    expect(r.plan.moves.every((m) => !m.onBeat)).toBe(true);
  });
});
