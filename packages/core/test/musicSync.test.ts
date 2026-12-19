import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeMusic } from '../src/music/analyze';
import { paramMin } from '../src/plan/params';
import { generatePlan } from '../src/plan/planner';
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
    expect(r.plan.music).toEqual({ used: true, beatSynced: true });
    const frame = 1 / 30;
    for (const m of r.plan.moves) {
      expect(m.onBeat).toBe(true);
      expect(Math.min(...music.beats.map((b) => Math.abs(b - m.start)))).toBeLessThanOrEqual(frame);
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

  // Scenario: Ambient track
  it('still plans a video for a beatless track, without beat sync', () => {
    const music = analyzeMusic(ambientPad(45), RATE);
    expect(music.beatReliable).toBe(false);
    const r = generatePlan(template, { photos: photos(10), seed: 4, aspect: '16:9', music });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.duration).toBeCloseTo(45, 3);
    expect(r.plan.music).toEqual({ used: true, beatSynced: false });
    expect(r.plan.moves.every((m) => !m.onBeat)).toBe(true);
  });
});
