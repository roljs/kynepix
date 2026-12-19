// Video duration and the hold/move timeline (specs/scene-planning, specs/music-sync).
import type { Rng } from '../random/pcg';
import type { Template } from '../template/schema';
import { paramMidpoint, paramMin, resolveParam } from './params';
import type { MusicTiming, TimingWarning } from './types';

export const MIN_LENGTH = 15;
export const MAX_LENGTH = 600;

/** Video duration: the song's length with music, otherwise the user's length (default: the template's suggestion). */
export function planDuration(template: Template, length: number | undefined, music: MusicTiming | undefined): number {
  if (music) return music.duration;
  const requested = length ?? template.timing.suggestedLength;
  return Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, requested));
}

/** Seconds needed to show `photoCount` photos for at least the minimum hold, with the shortest moves. */
export function neededDuration(template: Template, photoCount: number): number {
  return photoCount * template.timing.minHold + (photoCount - 1) * paramMin(template.timing.move);
}

/** The warning shown when the duration cannot give every photo its minimum hold, or null when it can. */
export function checkTiming(template: Template, photoCount: number, duration: number, hasMusic: boolean): TimingWarning | null {
  const needed = neededDuration(template, photoCount);
  if (duration + 1e-9 >= needed) return null;
  return {
    kind: 'too-short-for-photos',
    needed,
    available: duration,
    options: ['remove-photos', hasMusic ? 'different-music' : 'longer-length', 'shorter-holds'],
  };
}

/** How many photo visits fit the duration at the template's preferred pacing (never fewer than one per photo). */
export function visitCount(template: Template, photoCount: number, duration: number): number {
  const hold = paramMidpoint(template.timing.hold);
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
  options: { music?: MusicTiming; allowShortHolds?: boolean } = {},
): Timeline {
  const { minHold } = template.timing;
  let moves = Array.from({ length: visits - 1 }, () => resolveParam(template.timing.move, rng));
  const weights = Array.from({ length: visits }, () => Math.max(0.01, resolveParam(template.timing.hold, rng)));

  // Keep at least minHold for every hold, shortening moves if the sampled ones are too long.
  const holdFloor = options.allowShortHolds ? Math.min(minHold, (duration * 0.5) / visits) : minHold;
  const movesTotal = moves.reduce((s, m) => s + m, 0);
  const room = duration - visits * holdFloor;
  if (movesTotal > room) {
    const f = Math.max(0, room) / (movesTotal || 1);
    moves = moves.map((m) => m * f);
  }
  const holdsTotal = duration - moves.reduce((s, m) => s + m, 0);
  const spare = Math.max(0, holdsTotal - visits * holdFloor);
  const weightSum = weights.reduce((s, w) => s + w, 0);
  const holds = weights.map((w) => holdFloor + (w / weightSum) * spare);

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
 * time that still leaves every hold at least `minHold` long. A backward pass
 * pulls moves earlier when the end of the video would leave the last hold short.
 */
function snapToBeats(starts: number[], moves: number[], beats: number[], duration: number, minHold: number, onBeat: boolean[]) {
  const n = starts.length;
  let prevEnd = 0;
  for (let i = 0; i < n; i++) {
    const earliest = prevEnd + minHold;
    const k = firstBeatAtOrAfter(beats, earliest);
    let best: number | undefined;
    for (const j of [k, k + 1, k + 2]) {
      const b = beats[j];
      if (b === undefined) break;
      if (best === undefined || Math.abs(b - starts[i]!) < Math.abs(best - starts[i]!)) best = b;
    }
    if (best !== undefined) {
      starts[i] = best;
      onBeat[i] = true;
    } else {
      starts[i] = Math.max(starts[i]!, earliest);
      onBeat[i] = false;
    }
    prevEnd = starts[i]! + moves[i]!;
  }
  // Backward pass: keep every following hold at least minHold long.
  let nextStart = duration;
  for (let i = n - 1; i >= 0; i--) {
    const latest = nextStart - minHold - moves[i]!;
    if (starts[i]! > latest + 1e-9) {
      const k = firstBeatAtOrAfter(beats, latest + 1e-9) - 1;
      const b = k >= 0 ? beats[k] : undefined;
      const earliest = i === 0 ? minHold : starts[i - 1]! + moves[i - 1]! + minHold;
      if (b !== undefined && b >= earliest - 1e-9) {
        starts[i] = b;
        onBeat[i] = true;
      } else {
        starts[i] = Math.max(earliest, latest);
        onBeat[i] = false;
      }
    }
    nextStart = starts[i]!;
  }
}

/** Music energy (0..1) at time t; 0.5 without music. */
export function energyAt(music: MusicTiming | undefined, t: number): number {
  if (!music || music.energy.length === 0) return 0.5;
  const i = Math.min(music.energy.length - 1, Math.max(0, Math.round(t * music.energyRate)));
  return music.energy[i]!;
}
