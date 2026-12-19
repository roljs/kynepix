import { describe, expect, it } from 'vitest';
import { analyzeMusic } from '../src/music/analyze';
import { ambientPad, clickTrack, RATE, whiteNoise } from './fixtures/audio';

describe('music analysis', () => {
  it.each([90, 120, 150])('finds the beats of a %i BPM click track within 10 ms', (bpm) => {
    const { samples, truth } = clickTrack(bpm, 30);
    const a = analyzeMusic(samples, RATE);
    expect(a.beatReliable).toBe(true);
    expect(Math.abs(a.tempo - bpm) / bpm).toBeLessThan(0.02);
    expect(Math.abs(a.beats.length - truth.length)).toBeLessThanOrEqual(2);
    // Every detected beat is within 10 ms of a true click...
    for (const b of a.beats) expect(Math.min(...truth.map((t) => Math.abs(t - b)))).toBeLessThanOrEqual(0.01);
    // ...and every true click away from the edges was found.
    for (const t of truth.slice(1, -1)) expect(Math.min(...a.beats.map((b) => Math.abs(t - b)))).toBeLessThanOrEqual(0.01);
  });

  it('reports the duration and a 10 Hz energy curve', () => {
    const { samples } = clickTrack(120, 12);
    const a = analyzeMusic(samples, RATE);
    expect(a.duration).toBeCloseTo(12, 3);
    expect(a.energyRate).toBe(10);
    expect(a.energy.length).toBe(120);
    for (const e of a.energy) {
      expect(e).toBeGreaterThanOrEqual(0);
      expect(e).toBeLessThanOrEqual(1);
    }
  });

  it('gives louder passages higher energy', () => {
    const { samples } = clickTrack(120, 40, { gain: (t) => (t < 20 ? 0.08 : 0.9) });
    const a = analyzeMusic(samples, RATE);
    const avg = (from: number, to: number) => a.energy.slice(from * 10, to * 10).reduce((s, x) => s + x, 0) / ((to - from) * 10);
    expect(avg(25, 38)).toBeGreaterThan(avg(2, 18) + 0.3);
  });

  // Scenario: Ambient track (analysis half)
  it('finds no reliable beat in a beatless ambient pad', () => {
    const a = analyzeMusic(ambientPad(30), RATE);
    expect(a.beatReliable).toBe(false);
    expect(a.beats).toEqual([]);
  });

  it('finds no reliable beat in white noise', () => {
    expect(analyzeMusic(whiteNoise(20), RATE).beatReliable).toBe(false);
  });

  it('is deterministic', () => {
    const { samples } = clickTrack(100, 10);
    expect(analyzeMusic(samples, RATE)).toEqual(analyzeMusic(samples, RATE));
  });
});
