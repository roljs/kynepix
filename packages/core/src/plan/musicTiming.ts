// The music sets the pace (specs/music-sync: Music sets the pace). Loud
// passages cut quickly from photo to photo, quiet ones linger. Moves start on
// the beats that stand out and land on a beat too.
import type { Rng } from '../random/pcg';
import type { Template } from '../template/schema';
import { paramMax, paramMin } from './params';
import { energyAt, type Slot, type Timeline } from './timing';
import type { MusicTiming, SoundLevels } from './types';

/** Shortest time a photo is shown with music, in seconds. */
export const MUSIC_MIN_HOLD = 1;
/** Holds at the quietest and at the loudest, as shares of the template's longest and shortest. */
const SLOW_HOLD = 1.4;
const FAST_HOLD = 0.7;
/** Seconds a move may miss the beat it lands on, to stay within the template's pace. */
const BEAT_SLACK = 0.03;
/** Photos a video can visit at most. */
const MAX_VISITS = 700;

/** Average energy over the seconds that follow t. */
function energyAfter(music: MusicTiming, t: number, seconds: number): number {
  let sum = 0;
  const steps = 8;
  for (let i = 0; i < steps; i++) sum += energyAt(music, Math.min(music.duration, t + (i / steps) * seconds));
  return sum / steps;
}

/** How much a beat invites a change: how hard it is struck, and how much louder the music gets there. */
function callOf(music: MusicTiming, i: number): number {
  const b = music.beats[i]!;
  const rise = energyAfter(music, b, 1.5) - energyAfter(music, Math.max(0, b - 1.5), 1.5);
  return (music.accents?.[i] ?? 0.5) + 2 * Math.max(0, rise);
}

/** Shortest time the first and the last picture are shown, where they are slides. */
export interface SlideHolds {
  firstHold?: number;
  lastHold?: number;
}

/**
 * Lays out the whole video from the music alone: how many photos are shown,
 * how long each stays, and when and how fast the camera moves. Undefined when
 * the song is too short to show every photo at any musical pace.
 */
export function buildMusicTimeline(template: Template, photoCount: number, music: MusicTiming, rng: Rng, paceAt: (move: number) => number, slides: SlideHolds = {}): Timeline | undefined {
  // Drawn once, so that trying another tempo changes nothing else.
  const jitter = Array.from({ length: MAX_VISITS }, () => [rng.next(), rng.next()] as const);
  const calls = music.beatReliable ? music.beats.map((_, i) => callOf(music, i)) : [];
  for (let scale = 1; scale > 0.2; scale *= 0.93) {
    const timeline = attempt(template, music, calls, jitter, paceAt, scale, slides);
    if (timeline.slots.length >= photoCount) return timeline;
  }
  return undefined;
}

function attempt(template: Template, music: MusicTiming, calls: number[], jitter: ReadonlyArray<readonly [number, number]>, paceAt: (move: number) => number, scale: number, slides: SlideHolds): Timeline {
  const { hold, move, minHold } = template.timing;
  const beats = music.beatReliable ? music.beats : [];
  const [slowHold, fastHold] = [paramMax(hold) * SLOW_HOLD, paramMin(hold) * FAST_HOLD];
  const [slowMove, fastMove] = [paramMax(move), paramMin(move)];
  const slots: Slot[] = [];
  const onBeat: boolean[] = [];
  let t = 0;
  let next = 0; // first beat not yet passed
  for (let i = 0; i < jitter.length; i++) {
    const [jh, jm] = jitter[i]!;
    const energy = energyAfter(music, t, 3);
    const floor = i === 0 ? Math.max(minHold, slides.firstHold ?? 0) : minHold;
    const wanted = Math.max(floor, (slowHold + (fastHold - slowHold) * energy) * (0.85 + 0.3 * jh) * scale);
    let start = t + wanted;
    let startBeat = -1;
    if (beats.length) {
      const interval = (beats[beats.length - 1]! - beats[0]!) / Math.max(1, beats.length - 1);
      const reach = Math.max(1.6 * interval, 0.7);
      while (next < beats.length && beats[next]! < t + floor - 1e-6) next++;
      let best = -Infinity;
      for (let k = next; k < beats.length && beats[k]! <= start + reach; k++) {
        const score = calls[k]! - 1.6 * (Math.abs(beats[k]! - start) / reach) ** 2;
        if (score > best) [best, startBeat] = [score, k];
      }
      if (startBeat >= 0) start = beats[startBeat]!;
    }

    const pace = paceAt(i);
    const [shortest, longest] = [fastMove * pace, slowMove * pace];
    // How long a move takes does not depend on how loud it is.
    const length = Math.max(shortest, longest + (shortest - longest) * jm) * Math.min(1, scale + 0.3);
    let end = start + Math.max(shortest, length);
    if (startBeat >= 0) {
      // Land on a beat, if one is within the template's pace.
      let nearest = Infinity;
      let landing: number | undefined;
      for (let k = startBeat + 1; k < beats.length && beats[k]! <= start + longest + BEAT_SLACK; k++) {
        if (beats[k]! < start + shortest - BEAT_SLACK) continue;
        const off = Math.abs(beats[k]! - start - length);
        if (off < nearest) [nearest, landing] = [off, beats[k]!];
      }
      if (landing !== undefined) end = Math.min(start + longest, Math.max(start + shortest, landing));
    }
    // The last photo stays until the song ends.
    if (end + Math.max(minHold, slides.lastHold ?? 0) > music.duration) break;
    slots.push({ holdStart: t, holdEnd: start });
    onBeat.push(startBeat >= 0);
    t = end;
  }
  slots.push({ holdStart: t, holdEnd: music.duration });
  return { slots, onBeat };
}

/** The beats photos react to, and how strongly: hard beats in loud passages most. Very fast beats count in pairs. */
export function pulsesOf(music: MusicTiming): Array<[number, number]> {
  const { beats } = music;
  const interval = beats.length > 1 ? (beats[beats.length - 1]! - beats[0]!) / (beats.length - 1) : 1;
  const step = interval < 0.36 ? 2 : 1;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < beats.length; i += step) out.push([beats[i]!, energyAt(music, beats[i]!) * (0.35 + 0.65 * (music.accents?.[i] ?? 0.5))]);
  return out;
}

/** Least rise in loudness that counts as something new, and least seconds between two of them. */
const ONSET_RISE = 0.1;
const ONSET_GAP = 0.3;

/** Moments that stand out in a song without a steady beat: where its lower and middle sounds suddenly get louder. */
export function onsetsOf({ rate, ranges }: SoundLevels): Array<[number, number]> {
  const heard = ranges.slice(0, Math.max(1, Math.ceil(ranges.length * 0.7)));
  const count = ranges[0]?.length ?? 0;
  const rise = Array.from({ length: count }, (_, i) => heard.reduce((sum, r) => sum + Math.max(0, r[i]! - (r[i - 2] ?? r[0]!)), 0) / heard.length);
  const out: Array<[number, number]> = [];
  for (let i = 1; i < count; i++) {
    if (rise[i]! < ONSET_RISE || rise[i]! < rise[i - 1]! || rise[i]! < (rise[i + 1] ?? 0)) continue;
    const t = i / rate;
    const last = out[out.length - 1];
    const strength = Math.min(1, 0.3 + 1.5 * rise[i]!);
    if (!last || t - last[0] >= ONSET_GAP) out.push([t, strength]);
    else if (strength > last[1]) out[out.length - 1] = [t, strength];
  }
  return out;
}
