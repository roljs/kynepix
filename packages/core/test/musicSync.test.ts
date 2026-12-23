import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeMusic } from '../src/music/analyze';
import { paramMax, paramMin } from '../src/plan/params';
import { generatePlan } from '../src/plan/planner';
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
    let [accented, all] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const r = generatePlan(template, { photos: photos(20), seed, aspect: '16:9', music });
      if (!r.ok) throw new Error('no plan');
      for (const m of r.plan.moves) expect((m.end * 2) % 1).toBeCloseTo(0, 3);
      accented += r.plan.moves.filter((m) => Math.abs((m.start / 2) % 1) < 1e-4).length;
      all += r.plan.moves.length;
    }
    // One beat in four stands out: by chance it would be 0.25.
    expect(accented / all).toBeGreaterThan(0.45);
  });

  // Scenario: Camera answers to the beat
  it('leans in on every beat while a photo is held, only ever towards it', () => {
    const beats = Array.from({ length: 120 }, (_, i) => i / 2);
    const music = { duration: 60, beats, accents: beats.map(() => 1), beatReliable: true, energy: new Array(600).fill(0.9) as number[], energyRate: 10 };
    const r = generatePlan(template, { photos: photos(8), seed: 2, aspect: '16:9', music });
    if (!r.ok) throw new Error('no plan');
    const sim = new WorldSimulator(r.plan);
    const away = (t: number) => {
      const { position, target } = sim.stateAt(t).camera;
      return Math.hypot(...position.map((x, i) => x - target[i]!));
    };
    for (const v of r.plan.visits) {
      const beat = beats.find((b) => b > v.holdStart + 0.35 && b < v.holdEnd - 0.4);
      if (beat !== undefined) expect(away(beat + 0.035)).toBeLessThan(v.distance * 0.97);
      for (let t = v.holdStart; t < v.holdEnd; t += 0.02) {
        expect(away(t)).toBeLessThanOrEqual(v.distance * 1.00001);
        expect(away(t)).toBeGreaterThan(v.distance * 0.94);
      }
    }
  });

  // Scenario: Loudness of a transition
  it('keeps moves equally strong and long in quiet and loud passages', () => {
    const music = analyzeMusic(clickTrack(120, 120, { gain: (t) => (t < 50 ? 0.06 : 0.9) }).samples, RATE);
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const { min, max } = template.motion.energyResponse;
    const all = { quiet: [] as number[], loud: [] as number[] };
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const r = generatePlan(template, { photos: photos(20), seed, aspect: '16:9', music });
      if (!r.ok) throw new Error('no plan');
      for (const m of r.plan.moves) {
        const length = m.end - m.start;
        if (m.end < 45) all.quiet.push(length);
        if (m.start > 58) all.loud.push(length);
        expect(length).toBeGreaterThanOrEqual(paramMin(template.timing.move) - 1e-5);
        expect(length).toBeLessThanOrEqual(paramMax(template.timing.move) + 1e-5);
        const spec = template.motion.palette.filter((p) => p.kind === m.motion.kind);
        const k = ((min + max) / 2) * (template.motion.intensity ?? 1);
        expect(m.motion.strength).toBeGreaterThanOrEqual(Math.min(...spec.map((p) => paramMin(p.strength))) * k - 1e-5);
        expect(m.motion.strength).toBeLessThanOrEqual(Math.max(...spec.map((p) => paramMax(p.strength))) * k + 1e-5);
      }
    }
    expect(mean(all.loud) / mean(all.quiet)).toBeGreaterThan(0.85);
    expect(mean(all.loud) / mean(all.quiet)).toBeLessThan(1.15);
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
