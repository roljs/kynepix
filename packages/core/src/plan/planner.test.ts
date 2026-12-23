import { describe, expect, it } from 'vitest';
import { photos } from '../../test/fixtures/photos';
import { validTemplate } from '../../test/fixtures/templates';
import { stream } from '../random/pcg';
import { resolveParam } from './params';
import { generatePlan } from './planner';
import { initialRollState, rerollMove, rerollVideo, undoReroll } from './reroll';
import type { MusicTiming, PlanInputs, ScenePlan } from './types';

const template = validTemplate();

function plan(inputs: Partial<PlanInputs> & { n?: number }): ScenePlan {
  const { n = 20, ...rest } = inputs;
  const r = generatePlan(template, { photos: photos(n), seed: 42, aspect: '16:9', ...rest });
  if (!r.ok) throw new Error(`unexpected warning ${JSON.stringify(r.warning)}`);
  return r.plan;
}

function featuredCounts(p: ScenePlan) {
  const m = new Map<string, number>();
  for (const v of p.visits) m.set(v.photoId, (m.get(v.photoId) ?? 0) + 1);
  return m;
}

describe('randomised parameters', () => {
  // Scenario: Ranged parameter varies by seed
  it('resolves a range within bounds and varies with the seed', () => {
    const param = { min: 10, max: 35 };
    const values = [1, 2, 3, 4, 5].map((s) => resolveParam(param, stream(s, 'tilt')));
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(10);
      expect(v).toBeLessThanOrEqual(35);
    }
    expect(new Set(values).size).toBeGreaterThan(1);
  });

  it('resolves choices to one of the listed values', () => {
    expect([2, 3, 4]).toContain(resolveParam({ choices: [2, 3, 4] }, stream(9, 'f')));
  });
});

describe('scene plan', () => {
  // Scenario: Plan describes the whole video
  it('places every photo and covers the video with holds and moves', () => {
    const p = plan({ n: 20, length: 60 });
    expect(p.photos).toHaveLength(20);
    expect(new Set(p.photos.map((x) => x.photoId)).size).toBe(20);
    expect(p.visits[0]!.holdStart).toBe(0);
    expect(p.visits[p.visits.length - 1]!.holdEnd).toBe(p.duration);
    // Holds and moves follow each other without gaps.
    p.moves.forEach((m, i) => {
      expect(m.start).toBe(p.visits[i]!.holdEnd);
      expect(m.end).toBe(p.visits[i + 1]!.holdStart);
    });
  });

  // Scenario: Same inputs, same plan
  it('is deterministic', () => {
    expect(JSON.stringify(plan({ seed: 42 }))).toBe(JSON.stringify(plan({ seed: 42 })));
  });

  // Scenario: Plan generated without graphics (this test runs in Node, no DOM or GPU)
  it('is plain data that survives a JSON round trip', () => {
    const p = plan({});
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });

  it('differs between seeds', () => {
    expect(JSON.stringify(plan({ seed: 1 }))).not.toBe(JSON.stringify(plan({ seed: 2 })));
  });

  it('refuses photo counts outside 5..200', () => {
    expect(() => generatePlan(template, { photos: photos(4), seed: 1, aspect: '16:9' })).toThrow(/5 to 200/);
    expect(() => generatePlan(template, { photos: photos(201), seed: 1, aspect: '16:9' })).toThrow(/5 to 200/);
  });
});

describe('every photo is featured', () => {
  // Scenario: Single pass
  it('features each photo exactly once when the duration fits one pass', () => {
    const p = plan({ n: 15, length: 15 * 2.5 + 14 * 1.5 });
    expect(p.visits).toHaveLength(15);
    for (const c of featuredCounts(p).values()) expect(c).toBe(1);
  });

  // Scenario: Revisits after a full pass
  it('features every photo before revisiting any', () => {
    const p = plan({ n: 5, length: 12 * 2.5 + 11 * 1.5 });
    expect(p.visits.length).toBeGreaterThanOrEqual(12);
    const firstPass = p.visits.slice(0, 5).map((v) => v.photoId);
    expect(new Set(firstPass).size).toBe(5);
    for (let i = 1; i < p.visits.length; i++) expect(p.visits[i]!.photoId).not.toBe(p.visits[i - 1]!.photoId);
  });
});

describe('pinned photos', () => {
  // Scenario: Pinned opening photo
  it('features the pinned photo first whatever the seed', () => {
    for (const seed of [1, 2, 3, 4, 5, 99]) expect(plan({ seed, pinnedFirst: 'p007' }).visits[0]!.photoId).toBe('p007');
  });

  it('features the pinned photo last, also with revisits', () => {
    for (const length of [60, 75, 200]) {
      const p = plan({ n: 8, length, pinnedLast: 'p003', seed: length });
      expect(p.visits[p.visits.length - 1]!.photoId).toBe('p003');
    }
  });
});

describe('duration', () => {
  const music = (duration: number): MusicTiming => ({ duration, beats: [], beatReliable: false, energy: [], energyRate: 10 });

  // Scenario: Duration follows the song
  it('follows the song', () => {
    expect(plan({ music: music(192) }).duration).toBe(192);
  });

  // Scenario: Duration set by the user
  it('uses the length the user set without music', () => {
    expect(plan({ n: 10, length: 45 }).duration).toBe(45);
  });

  it('defaults to the template suggestion and clamps to 15 s..1 h', () => {
    expect(plan({}).duration).toBe(template.timing.suggestedLength);
    expect(plan({ n: 5, length: 3 }).duration).toBe(15);
    expect(plan({ length: 5000 }).duration).toBe(3600);
  });

  // Scenario: Many photos for a long time
  it('is long enough for 200 photos of 10 seconds', () => {
    const p = plan({ n: 200, holdSeconds: 10 });
    expect(p.visits).toHaveLength(200);
    for (const v of p.visits) expect(v.holdEnd - v.holdStart).toBeGreaterThan(9.999);
  });

  // Scenario: Song too short for the photos
  it('warns when the song is too short for all photos, with the options', () => {
    const r = generatePlan(template, { photos: photos(100), seed: 1, aspect: '16:9', music: music(30) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.warning.kind).toBe('too-short-for-photos');
      expect(r.warning.available).toBe(30);
      expect(r.warning.options).toEqual(['remove-photos', 'different-music', 'shorter-holds']);
    }
  });

  it('continues with shorter holds when the user chooses to', () => {
    const r = generatePlan(template, { photos: photos(100), seed: 1, aspect: '16:9', music: music(30), allowShortHolds: true });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.visits).toHaveLength(100);
  });

  it('keeps every hold at least the minimum hold time', () => {
    const p = plan({ n: 30, length: 90 });
    for (const v of p.visits) expect(v.holdEnd - v.holdStart).toBeGreaterThanOrEqual(template.timing.minHold - 1e-6);
  });
});

describe('re-roll', () => {
  // Scenario: Re-roll and undo
  it('re-rolls the whole video and undoes it', () => {
    const s0 = initialRollState(42);
    const s1 = rerollVideo(s0, 777);
    expect(JSON.stringify(plan({ seed: s1.seed }))).not.toBe(JSON.stringify(plan({ seed: s0.seed })));
    const back = undoReroll(s1);
    expect(back.seed).toBe(42);
    expect(JSON.stringify(plan({ seed: back.seed, moveSeeds: back.moveSeeds }))).toBe(JSON.stringify(plan({ seed: 42 })));
  });

  // Scenario: One move changes
  it('re-rolls a single move without changing anything else', () => {
    const before = plan({ seed: 42 });
    const state = rerollMove(initialRollState(42), 2, 1234);
    const after = plan({ seed: state.seed, moveSeeds: state.moveSeeds });

    expect(after.visits).toEqual(before.visits);
    expect(after.photos).toEqual(before.photos);
    expect(after.moves[2]).not.toEqual(before.moves[2]);
    after.moves.forEach((m, i) => {
      expect(m.start).toBe(before.moves[i]!.start);
      expect(m.end).toBe(before.moves[i]!.end);
      if (i !== 2) expect(m).toEqual(before.moves[i]);
    });
  });

  it('keeps an undo history and does nothing when there is nothing to undo', () => {
    const s0 = initialRollState(1);
    expect(undoReroll(s0)).toBe(s0);
    const s2 = rerollMove(rerollVideo(s0, 2), 0, 3);
    expect(undoReroll(s2)).toEqual({ seed: 2, moveSeeds: {}, history: [{ seed: 1, moveSeeds: {} }] });
  });
});
