// specs/title-slides and specs/music-sync: slides, fades and reactions.
import { describe, expect, it } from 'vitest';
import { analyzeMusic, createProject, defaultSlide, musicGain, parseProject, planInputsFor, SLIDE_IDS } from '../src/index';
import { generatePlan } from '../src/plan/planner';
import { REACTION_STYLES, type MusicTiming, type PlanInputs, type ReactionStyle } from '../src/plan/types';
import { WorldSimulator } from '../src/sim/world';
import { byId, size, sub, templates } from './fixtures/builtin';
import { photos } from './fixtures/photos';

const picture = (id: string) => ({ id, width: 1920, height: 1080 });
const slides = { opening: picture('a'), closing: picture('z') };
const song: MusicTiming = {
  duration: 60,
  beats: Array.from({ length: 120 }, (_, i) => i * 0.5),
  beatReliable: true,
  energy: Array.from({ length: 600 }, () => 0.8),
  energyRate: 10,
  accents: Array.from({ length: 120 }, () => 1),
  levels: { rate: 10, ranges: Array.from({ length: 6 }, (_, r) => Array.from({ length: 600 }, (_, i) => 0.5 + 0.5 * Math.sin(i * (0.4 + r / 5)))) },
};
const make = (id: string, inputs: Partial<PlanInputs>) => {
  const r = generatePlan(byId(id), { photos: photos(12), seed: 3, aspect: '16:9', holdSeconds: 1, ...inputs });
  if (!r.ok) throw new Error(JSON.stringify(r.warning));
  return r.plan;
};

describe('title and outro slides', () => {
  // Scenario: Both slides
  it.each(templates.map((t) => t.id))('%s: come first and last, once, for long enough to read', (id) => {
    for (const inputs of [{ length: 90 }, { music: song }, {}]) {
      const p = make(id, { ...inputs, slides });
      const ids = p.visits.map((v) => v.photoId);
      expect(ids[0]).toBe('a');
      expect(ids.at(-1)).toBe('z');
      expect(ids.filter((x) => x === 'a' || x === 'z').length).toBe(2);
      expect(new Set(ids).size).toBe(14);
      for (const v of [p.visits[0]!, p.visits.at(-1)!]) expect(v.holdEnd - v.holdStart).toBeGreaterThan(2.499);
    }
  });

  // Scenario: Pinned photo with a title
  it('leave the pinned photos next to them', () => {
    const ids = make('collage-plane', { slides, pinnedFirst: 'p003', pinnedLast: 'p007', length: 60 }).visits.map((v) => v.photoId);
    expect([ids[1], ids.at(-2)]).toEqual(['p003', 'p007']);
  });

  it('do not count as photos', () => {
    expect(() => make('collage-plane', { photos: photos(4), slides })).toThrow('needs 5 to 100 photos');
    expect(make('collage-plane', { photos: photos(100), slides }).photos.length).toBe(102);
  });

  // Scenario: Slide turned off
  it('are left out when they are off, and stay in the project', () => {
    const p = { ...createProject({ id: 'x', name: 'Trip', now: 0, seed: 1, appVersion: '1' }), slides: { opening: defaultSlide('opening', 'Trip'), closing: { ...defaultSlide('closing', 'Trip'), on: false } } };
    const read = parseProject(JSON.parse(JSON.stringify(p)));
    expect(read.ok && read.project).toEqual(p);
    const s = planInputsFor({ ...p, aspect: '9:16' }, undefined).slides!;
    expect(s.opening).toEqual({ id: SLIDE_IDS.opening, width: 1080, height: 1920 });
    expect(s.closing).toBeUndefined();
  });
});

describe('soundtrack fades', () => {
  it('rise from silence and end in it, and are shortened when they do not both fit', () => {
    const f = { in: 2, out: 4 };
    expect([0, 1, 2, 30, 56, 58, 60].map((t) => musicGain(f, 60, t))).toEqual([0, 0.5, 1, 1, 1, 0.5, 0]);
    expect(musicGain(f, 3, 1)).toBe(1);
    expect([0, 60].map((t) => musicGain({ in: 0, out: 0 }, 60, t))).toEqual([1, 1]);
  });

  it('quieten the beats the picture answers to', () => {
    const pulses = make('collage-plane', { music: song, musicFade: { in: 10, out: 0 } }).music.pulses!;
    expect(pulses[0]![1]).toBe(0);
    expect(pulses[4]![1]).toBeLessThan(pulses[30]![1] / 2);
  });
});

describe('reactions to the sound', () => {
  const styles = REACTION_STYLES.filter((s) => s !== 'lean');
  const moved = (id: string, style: ReactionStyle, strength: number, music = song) => {
    const [a, b] = [make(id, { music, reaction: { style, strength } }), make(id, { music, reaction: { style, strength: 0 } })];
    expect(a.visits).toEqual(b.visits);
    const [p, q] = [new WorldSimulator({ ...a, moves: b.moves }), new WorldSimulator(b)];
    let most = 0;
    for (const m of a.moves.slice(0, 6))
      for (let t = m.start; t < m.end; t += 0.05) {
        const [x, y] = [p.stateAt(t), q.stateAt(t)];
        x.tiles.forEach((tile, i) => (most = Math.max(most, size(sub(tile.center, y.tiles[i]!.center)) + size(sub(tile.up, y.tiles[i]!.up)) + Math.abs(tile.scale - y.tiles[i]!.scale))));
      }
    return most;
  };

  it.each(styles)('%s: photos move, twice as strongly at twice the strength', (style) => {
    for (const id of ['collage-plane', 'mobile', 'flock', 'shapeshifter', 'endless-stairs']) {
      const normal = moved(id, style, 1);
      expect(normal, id).toBeGreaterThan(0.15);
      expect(moved(id, style, 2), id).toBeGreaterThan(normal * 1.5);
    }
  });

  it.each(REACTION_STYLES)('%s: a held photo stays in place and still fills the frame', (style) => {
    for (const { id } of templates) {
      const p = make(id, { music: song, reaction: { style, strength: 2 } });
      const sim = new WorldSimulator(p);
      for (const v of p.visits.slice(0, 5))
        for (let t = v.holdStart; t < v.holdEnd; t += 0.04) {
          const s = sim.stateAt(t);
          const tile = p.photos[v.tile]!;
          expect(size(sub(s.tiles[v.tile]!.center, (v.place ?? tile).center))).toBeLessThan(1e-4);
          const near = size(sub(s.camera.position, s.camera.target)) / v.distance;
          // Never further away than where the photo fills the frame, even when the camera rocks.
          expect(near).toBeLessThanOrEqual(1 - Math.sin((Math.abs(s.camera.roll) * Math.PI) / 180) * 1.7 + 1e-6);
          expect(near).toBeGreaterThan(0.95);
        }
    }
  });

  // Scenario: Song without a steady beat
  it('sound levels work without a beat', () => {
    expect(moved('collage-plane', 'levels', 1, { ...song, beatReliable: false, beats: [] })).toBeGreaterThan(0.15);
  });

  // Scenario: No reaction
  it('at strength 0 nothing pushes, and moves still start on beats', () => {
    const p = make('collage-plane', { music: song, reaction: { style: 'pop', strength: 0 } });
    expect(p.moves.every((m) => m.onBeat && !m.surge?.amount)).toBe(true);
  });
});

it('the analysis tells low from high sounds', () => {
  const rate = 44100;
  // Two seconds of bass, then two of treble, twice.
  const samples = Float32Array.from({ length: rate * 8 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * (Math.floor(i / rate / 2) % 2 ? 3000 : 80) * i) / rate));
  const { levels } = analyzeMusic(samples, rate);
  const at = (range: number, t: number) => levels!.ranges[range]![Math.round(t * levels!.rate)]!;
  expect(at(0, 1)).toBeGreaterThan(0.8);
  expect(at(0, 3)).toBeLessThan(0.3);
  expect(at(5, 3)).toBeGreaterThan(0.8);
  expect(at(5, 1)).toBeLessThan(0.3);
});
