// Video duration and the hold/move timeline (specs/scene-planning, specs/music-sync).
import type { Rng } from '../random/pcg';
import type { Template } from '../template/schema';
import { paramMax, paramMidpoint, paramMin, resolveParam } from './params';
import type { MusicTiming, TimingWarning } from './types';

export const MIN_LENGTH = 15;
export const MAX_LENGTH = 600;

/** How much of a move's duration the music's energy decides; the rest is the seed's choice. */
const ENERGY_SHARE = 0.7;

/** Shortest time a slide is shown, in seconds: long enough to read two lines. */
export const SLIDE_MIN_HOLD = 2.5;

/** Video duration: the song's length with music, otherwise the user's length (default: the template's suggestion, or long enough to show every photo). */
export function planDuration(template: Template, photoCount: number, length: number | undefined, music: MusicTiming | undefined, slideTime = 0): number {
  if (music) return music.duration;
  const onePass = photoCount * template.timing.minHold + (photoCount - 1) * paramMidpoint(template.timing.move) + slideTime;
  const requested = length ?? Math.max(template.timing.suggestedLength, onePass);
  return Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, requested));
}

/** Seconds needed to show `photoCount` photos for at least the minimum hold, with the shortest moves. */
export function neededDuration(template: Template, photoCount: number): number {
  return photoCount * template.timing.minHold + (photoCount - 1) * paramMin(template.timing.move);
}

/** The warning shown when the duration cannot give every photo its minimum hold, or null when it can. */
/** slideTime: seconds that slides need beyond a photo's minimum. */
export function checkTiming(template: Template, photoCount: number, duration: number, hasMusic: boolean, slideTime = 0): TimingWarning | null {
  const needed = neededDuration(template, photoCount) + slideTime;
  if (duration + 1e-9 >= needed) return null;
  return {
    kind: 'too-short-for-photos',
    needed,
    available: duration,
    options: ['remove-photos', hasMusic ? 'different-music' : 'longer-length', 'shorter-holds'],
  };
}

/** Average seconds between beats, or 0 without a reliable beat. */
function beatInterval(music: MusicTiming | undefined): number {
  const beats = music?.beatReliable ? music.beats : [];
  return beats.length > 1 ? (beats[beats.length - 1]! - beats[0]!) / (beats.length - 1) : 0;
}

/** How many photo visits fit the duration at the template's preferred pacing (never fewer than one per photo). */
export function visitCount(template: Template, photoCount: number, duration: number, music?: MusicTiming): number {
  // A move waits for the next beat, so a hold can take up to a beat longer than the shortest one.
  const hold = Math.max(paramMidpoint(template.timing.hold), template.timing.minHold + beatInterval(music));
  const move = paramMidpoint(template.timing.move);
  return Math.max(photoCount, Math.floor((duration + move) / (hold + move)));
}

export interface Slot {
  holdStart: number;
  holdEnd: number;
}

export interface Timeline {
  /** One hold per visit. Move i runs from slots[i].holdEnd to slots[i + 1].holdStart. */
  slots: Slot[];
  /** Whether each move starts on a beat. */
  onBeat: boolean[];
  /** With music: how many beats each move spans, if it also ends on one. */
  beats?: Array<number | undefined>;
}

/**
 * Lays out `visits` holds and the moves between them over `duration`.
 * Move durations come from `rng` (the timing stream), never from a move's own
 * stream, so re-rolling one move cannot shift any other part of the video.
 */
export function buildTimeline(
  template: Template,
  visits: number,
  duration: number,
  rng: Rng,
  options: { music?: MusicTiming; allowShortHolds?: boolean; /** How much longer than usual each move takes. */ pace?: number[]; /** Shortest first and last holds, if longer than the rest. */ firstHold?: number; lastHold?: number } = {},
): Timeline {
  const { minHold } = template.timing;
  let moves = Array.from({ length: visits - 1 }, () => resolveParam(template.timing.move, rng));
  const weights = Array.from({ length: visits }, () => Math.max(0.01, resolveParam(template.timing.hold, rng)));

  // Keep at least minHold for every hold, shortening moves if the sampled ones are too long.
  const shortest = (hold: number) => (options.allowShortHolds ? Math.min(hold, (duration * 0.5) / visits) : hold);
  const holdFloor = shortest(minHold);
  const floors = weights.map((_, i) => shortest(Math.max(minHold, (i === 0 ? options.firstHold : i === visits - 1 ? options.lastHold : 0) ?? 0)));
  const floorSum = floors.reduce((s, f) => s + f, 0);
  if (options.music && options.music.energy.length > 0) moves = followEnergy(template, moves, weights, duration, options.music);
  if (options.pace) moves = moves.map((m, i) => m * (options.pace![i] ?? 1));
  const movesTotal = moves.reduce((s, m) => s + m, 0);
  const room = duration - floorSum;
  if (movesTotal > room) {
    const f = Math.max(0, room) / (movesTotal || 1);
    moves = moves.map((m) => m * f);
  }
  const holdsTotal = duration - moves.reduce((s, m) => s + m, 0);
  const spare = Math.max(0, holdsTotal - floorSum);
  const weightSum = weights.reduce((s, w) => s + w, 0);
  const holds = weights.map((w, i) => floors[i]! + (w / weightSum) * spare);

  // Nominal timeline.
  const starts: number[] = []; // move start times
  let t = 0;
  for (let i = 0; i < visits; i++) {
    t += holds[i]!;
    if (i < visits - 1) {
      starts.push(t);
      t += moves[i]!;
    }
  }

  const onBeat = starts.map(() => false);
  const beats = options.music?.beatReliable ? options.music.beats : [];
  if (beats.length > 0) snapToBeats(starts, moves, beats, duration, holdFloor, onBeat);

  const slots: Slot[] = [];
  for (let i = 0; i < visits; i++) {
    const holdStart = i === 0 ? 0 : starts[i - 1]! + moves[i - 1]!;
    const holdEnd = i === visits - 1 ? duration : starts[i]!;
    slots.push({ holdStart, holdEnd });
  }
  return { slots, onBeat };
}

/**
 * Makes moves faster in loud passages and slower in quiet ones, within the
 * template's range of move durations (specs/music-sync: Intensity follows energy).
 */
function followEnergy(template: Template, moves: number[], weights: number[], duration: number, music: MusicTiming): number[] {
  const slowest = paramMax(template.timing.move);
  const fastest = paramMin(template.timing.move);
  // Roughly when each move happens: holds and moves at their sampled lengths, scaled to the video.
  const total = moves.reduce((s, m) => s + m, 0) + weights.reduce((s, w) => s + w, 0);
  let t = 0;
  return moves.map((m, i) => {
    t += weights[i]!;
    const energy = energyAt(music, (t / total) * duration);
    t += m;
    return m + ENERGY_SHARE * (slowest - (slowest - fastest) * energy - m);
  });
}

/** Index of the first beat >= t. */
function firstBeatAtOrAfter(beats: number[], t: number): number {
  let lo = 0;
  let hi = beats.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid]! < t - 1e-9) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Moves each camera move's start onto a beat: the beat nearest its nominal
 * time that leaves every hold, before and after it, at least `minHold` long.
 * Where no beat does, the move starts as near its nominal time as it can.
 */
function snapToBeats(starts: number[], moves: number[], beats: number[], duration: number, minHold: number, onBeat: boolean[]) {
  const n = starts.length;
  // Latest start of each move that still leaves room for everything after it.
  const latest: number[] = new Array<number>(n);
  let limit = duration;
  for (let i = n - 1; i >= 0; i--) limit = latest[i] = limit - minHold - moves[i]!;
  let prevEnd = 0;
  for (let i = 0; i < n; i++) {
    const earliest = prevEnd + minHold;
    let best: number | undefined;
    for (let j = firstBeatAtOrAfter(beats, earliest); j < beats.length && beats[j]! <= latest[i]! + 1e-9; j++) {
      const b = beats[j]!;
      if (best !== undefined && Math.abs(b - starts[i]!) >= Math.abs(best - starts[i]!)) break;
      best = b;
    }
    onBeat[i] = best !== undefined;
    starts[i] = best ?? Math.max(earliest, Math.min(starts[i]!, latest[i]!));
    prevEnd = starts[i]! + moves[i]!;
  }
}

/** Music energy (0..1) at time t; 0.5 without music. */
export function energyAt(music: MusicTiming | undefined, t: number): number {
  if (!music || music.energy.length === 0) return 0.5;
  const i = Math.min(music.energy.length - 1, Math.max(0, Math.round(t * music.energyRate)));
  return music.energy[i]!;
}
