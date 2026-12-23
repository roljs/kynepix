// specs/title-slides and specs/music-sync: slides, fades and reactions.
import { describe, expect, it } from 'vitest';
import { analyzeMusic, createProject, defaultSlide, fitsMusic, musicGain, parseProject, planInputsFor, reactionStyles, SLIDE_IDS, type Project } from '../src/index';
import { generatePlan } from '../src/plan/planner';
import { REACTION_STYLES, type MusicTiming, type PlanInputs } from '../src/plan/types';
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
    expect(() => make('collage-plane', { photos: photos(4), slides })).toThrow('needs 5 to 200 photos');
    expect(make('collage-plane', { photos: photos(200), slides }).photos.length).toBe(202);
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
  const styles = REACTION_STYLES.filter((s) => s !== 'mix');
  const still = { ...song, beatReliable: false, beats: [] };

  // Scenario: Smooth transitions
  it.each(REACTION_STYLES)('%s: moves between photos are the same as with no reaction', (style) => {
    for (const { id } of templates) {
      const [a, b] = [make(id, { music: song, reaction: { style, strength: 2 } }), make(id, { music: song, reaction: { style, strength: 0 } })];
      const [p, q] = [new WorldSimulator(a), new WorldSimulator(b)];
      for (const m of a.moves.slice(0, 3))
        for (let t = m.start; t <= m.end; t += 0.17) {
          const s = p.stateAt(t);
          expect(s.reaction).toBeUndefined();
          expect(JSON.stringify(s) === JSON.stringify(q.stateAt(t)), `${id} at ${t}`).toBe(true);
        }
    }
  });

  // Scenario: Loudness of a transition
  it('moves are as strong and as long in quiet passages as in loud ones', () => {
    for (const id of ['collage-plane', 'mobile', 'flock']) {
      const quiet = make(id, { music: { ...song, energy: song.energy.map(() => 0.8) } });
      const loud = make(id, { music: { ...song, energy: song.energy.map((_, i) => (i < 300 ? 0.8 : 0.1)) } });
      const n = Math.min(quiet.moves.length, loud.moves.length);
      expect(quiet.moves.slice(0, n).map((m) => m.motion.kind === loud.moves[m.index]!.motion.kind && m.motion.strength === loud.moves[m.index]!.motion.strength)).toEqual(Array(n).fill(true));
    }
  });

  it.each(styles)('%s: the photo full screen reacts, and comes to rest before it leaves', (style) => {
    const p = make('collage-plane', { music: song, reaction: { style, strength: 1 } });
    const sim = new WorldSimulator(p);
    for (const v of p.visits.slice(1, 5)) {
      const during = Array.from({ length: 60 }, (_, i) => sim.stateAt(v.holdStart + ((v.holdEnd - v.holdStart) * (i + 0.5)) / 60).reaction!);
      expect(during.every((r) => r.style === style)).toBe(true);
      expect(Math.max(...during.map((r) => r.amount))).toBe(1);
      expect(Math.max(...during.map((r) => r.push))).toBeGreaterThan(0.2);
      for (const t of [v.holdStart + 0.002, v.holdEnd - 0.002]) expect(sim.stateAt(t).reaction?.amount ?? 0).toBeLessThan(0.01);
    }
  });

  // Scenario: Ripples
  it('every beat sends a ripple from the middle to the edges', () => {
    const p = make('collage-plane', { music: song, reaction: { style: 'wave', strength: 1 } });
    const sim = new WorldSimulator(p);
    const v = p.visits.find((x) => x.holdEnd - x.holdStart > 1.5)!;
    const beat = p.music.pulses!.find(([t]) => t > v.holdStart + 0.2)![0];
    const ring = (dt: number) => sim.stateAt(beat + dt).reaction!.ripples[0]!;
    expect(ring(0.02).radius).toBeLessThan(0.05);
    expect(ring(0.4).radius).toBeGreaterThan(ring(0.2).radius + 0.1);
    expect(ring(0.1).height).toBeGreaterThan(0.3);
  });

  // Scenario: Sound levels
  it('the levels follow the sound, bass in the middle', () => {
    const levels = { rate: 12.5, ranges: Array.from({ length: 6 }, (_, r) => Array.from({ length: 750 }, () => (r === 0 ? 1 : 0))) };
    const p = make('collage-plane', { music: { ...song, levels }, reaction: { style: 'levels', strength: 1 } });
    const v = p.visits[2]!;
    const { bars } = new WorldSimulator(p).stateAt((v.holdStart + v.holdEnd) / 2).reaction!;
    expect(bars[bars.length / 2]).toBeGreaterThan(0.6);
    expect(bars[0]).toBe(0);
    expect(bars[bars.length - 1]).toBe(0);
  });

  it('with "mix" every photo reacts another way than the one before', () => {
    const p = make('collage-plane', { music: song, reaction: { style: 'mix', strength: 1 } });
    const seen = reactionStyles(p);
    expect(new Set(seen).size).toBeGreaterThan(3);
    seen.slice(1).forEach((s, i) => expect(s).not.toBe(seen[i]));
  });

  // Scenario: Slides stay readable
  it('slides do not react', () => {
    const slides = { opening: { id: 'open', width: 1920, height: 1080 } };
    const p = make('collage-plane', { music: song, slides, reaction: { style: 'wave', strength: 2 } });
    expect(new WorldSimulator(p).stateAt(1).reaction).toBeUndefined();
    expect(reactionStyles(p).slice(1).every((s) => s === 'wave')).toBe(true);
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
          expect(near).toBeGreaterThan(0.88);
        }
    }
  });

  // Scenario: Song without a steady beat
  it('without a steady beat, photos react to whatever stands out', () => {
    const levels = { rate: 12.5, ranges: Array.from({ length: 6 }, () => Array.from({ length: 750 }, (_, i) => (i % 31 < 4 ? 0.9 : 0.1))) };
    const p = make('collage-plane', { music: { ...still, levels }, reaction: { style: 'wave', strength: 1 } });
    expect(p.music.pulses!.length).toBeGreaterThan(20);
    for (const [t] of p.music.pulses!) expect(Math.abs(((t * 12.5 + 15) % 31) - 15)).toBeLessThanOrEqual(1.01);
  });

  // Scenario: No reaction
  it('at strength 0 nothing pushes, and moves still start on beats', () => {
    const p = make('collage-plane', { music: song, reaction: { style: 'pop', strength: 0 } });
    expect(p.moves.every((m) => m.onBeat)).toBe(true);
    expect(new WorldSimulator(p).stateAt(1).reaction).toBeUndefined();
  });

  const project: Project = { ...createProject({ id: 'p', name: 'P', now: 0, seed: 3, appVersion: '1' }), holdSeconds: 4 };
  const music = { path: 'a.mp3', fingerprint: { size: 1, modifiedMs: 1, headHash: '0'.repeat(64) } } as Project['music'];
  const analysis = { ...song, version: 3, tempo: 120, confidence: 1 } as never;

  // Scenario: Song that leaves no trace
  it('with the own timing and no reaction, the plan is the one without music', () => {
    const off = { ...planInputsFor({ ...project, music, fitMusic: false, audioReactive: false }, analysis), photos: photos(8) };
    const none = { ...planInputsFor(project, undefined), photos: photos(8) };
    expect(generatePlan(byId('flock'), off)).toEqual(generatePlan(byId('flock'), none));
  });

  it('a project saved while one switch did both keeps its own timing', () => {
    const read = (p: Project) => {
      const r = parseProject(JSON.parse(JSON.stringify(p)));
      if (!r.ok) throw new Error(r.error);
      return fitsMusic(r.project);
    };
    expect([read({ ...project, music }), read({ ...project, music, audioReactive: false }), read({ ...project, music, audioReactive: false, fitMusic: true })]).toEqual([true, false, true]);
  });

  // Scenario: Reaction turned off
  it('turning the reaction off changes no times and no moves', () => {
    for (const inputs of [{ music: song }, { music: song, fitMusic: false, length: 90 }]) {
      const [on, off] = [make('collage-plane', inputs), make('collage-plane', { ...inputs, reacts: false })];
      expect([off.duration, off.visits, off.moves]).toEqual([on.duration, on.visits, on.moves]);
      expect(reactionStyles(on).some(Boolean)).toBe(true);
      expect(reactionStyles(off).some(Boolean)).toBe(false);
    }
  });

  // Scenarios: Own timing with a song, Song shorter than the video, Song longer than the video
  it('with the own timing, photos react to the song as it repeats or stops early', () => {
    const own = { music: song, fitMusic: false, musicFade: { in: 2, out: 4 }, reaction: { style: 'levels', strength: 1 } } as const;
    for (const length of [40, 150]) {
      const [p, without] = [make('collage-plane', { ...own, length }), make('collage-plane', { length })];
      expect(p.duration).toBe(length);
      expect([p.visits, p.moves]).toEqual([without.visits, without.moves]);
      const { pulses, levels } = p.music;
      expect(pulses!.length).toBe(length * 2);
      pulses!.forEach(([t], i) => expect(t).toBeCloseTo(i / 2));
      expect(levels!.ranges[0]!.length).toBe(length * 10 + 1);
      // Quiet only at the ends of the video, not where the song starts again.
      expect(pulses![0]![1]).toBe(0);
      expect(pulses!.at(-1)![1]).toBeLessThan(0.1);
      if (length > 120) for (const i of [119, 120, 121]) expect(pulses![i]![1]).toBeCloseTo(pulses![60]![1]);
      for (const t of [12, 72, 132].filter((x) => x < length - 4)) expect(levels!.ranges[2]![t * 10]).toBeCloseTo(song.levels!.ranges[2]![120]!, 5);
    }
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
