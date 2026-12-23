// How a photo reacts to the sound while it is shown full screen (specs/music-sync:
// Photos react to the sound). Moves between photos never react.
import { stream } from '../random/pcg';
import { REACTION_STYLES, type ReactionStyle, type ScenePlan } from '../plan/types';

export type HeldStyle = Exclude<ReactionStyle, 'mix'>;

/** A pulse swells and fades around its beat: seconds before it, and its time constant. */
const PULSE_LEAD = 0.05;
const PULSE_TIME = 0.085;
/** Seconds after which a pulse is over. */
const PULSE_END = 1.2;
/** Seconds a ripple takes from the middle of the photo to past its corners. */
export const RIPPLE_SECONDS = 1.25;

/** Index of the first pulse later than t. */
function pulseAfter(pulses: ReadonlyArray<readonly [number, number]>, t: number): number {
  let lo = 0;
  let hi = pulses.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pulses[mid]![0] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** How much the beats push at time t: 1 on a strong beat, 0 between beats. The sign of `side` changes with every beat. */
export function pulseAt(plan: ScenePlan, t: number): { push: number; side: number } {
  const pulses = plan.music.pulses ?? [];
  let push = 0;
  let side = 0;
  for (let i = pulseAfter(pulses, t + PULSE_LEAD - PULSE_END); i < pulses.length; i++) {
    const [beat, strength] = pulses[i]!;
    const dt = t - beat + PULSE_LEAD;
    if (dt <= 0) break;
    const x = strength * (dt / PULSE_TIME) * Math.exp(1 - dt / PULSE_TIME);
    push += x;
    side += i % 2 ? x : -x;
  }
  return { push: Math.min(1, push), side: Math.max(-1, Math.min(1, side)) };
}

/** Loudness of one range of the sound at time t, 0..1. Ranges go from bass to treble. */
export function levelAt(plan: ScenePlan, t: number, range: number): number {
  const { levels } = plan.music;
  const curve = levels?.ranges[range];
  if (!levels || !curve?.length) return 0;
  const x = Math.max(0, t * levels.rate);
  const i = Math.min(curve.length - 1, Math.floor(x));
  const next = curve[Math.min(curve.length - 1, i + 1)]!;
  return curve[i]! + (next - curve[i]!) * Math.min(1, x - i);
}

/** The reaction during each visit: the chosen one, or with "mix" another for every photo. Slides stay still, so that they can be read. */
export function reactionStyles(plan: ScenePlan): Array<HeldStyle | undefined> {
  const { reaction, pulses, levels } = plan.music;
  if (!reaction || reaction.strength <= 0) return plan.visits.map(() => undefined);
  const { style } = reaction;
  // Sound levels show every sound; the others need something that stands out.
  const possible = REACTION_STYLES.filter((s): s is HeldStyle => s !== 'mix' && (s === 'levels' ? !!levels : !!pulses?.length));
  const rng = stream(plan.seed, 'reaction');
  let last: HeldStyle | undefined;
  return plan.visits.map((v) => {
    if (v.slide) return undefined;
    if (style !== 'mix') return possible.includes(style) ? style : undefined;
    const others = possible.filter((s) => s !== last);
    last = others.length ? rng.pick(others) : possible[0];
    return last;
  });
}

/** What happens to the photo shown full screen. */
export interface HeldReaction {
  style: HeldStyle;
  /** How far the reaction is let through: 0 as the photo arrives and leaves. Times the chosen strength. */
  amount: number;
  /** How hard the beat pushes right now, 0..1. */
  push: number;
  /** Rings on their way outwards, newest first: distance from the middle (1 = the corners) and height (0..1). */
  ripples: Array<{ radius: number; height: number }>;
  /** Heights of the sound's levels from left to right, 0..1: bass in the middle, treble at both ends. */
  bars: number[];
}

/** How many ripples are drawn at once. */
export const MAX_RIPPLES = 5;

function ripplesAt(plan: ScenePlan, t: number): HeldReaction['ripples'] {
  const pulses = plan.music.pulses ?? [];
  const out: HeldReaction['ripples'] = [];
  for (let i = pulseAfter(pulses, t) - 1; i >= 0 && out.length < MAX_RIPPLES; i--) {
    const [beat, strength] = pulses[i]!;
    const age = (t - beat) / RIPPLE_SECONDS;
    if (age >= 1) break;
    if (strength <= 0.02) continue;
    // Rises out of the middle and flattens towards the edges. Quiet beats still show.
    const height = Math.min(1, age / 0.08) * (1 - age) ** 0.7 * (0.35 + 0.65 * strength) * Math.min(1, strength / 0.1);
    out.push({ radius: 1.2 * age, height });
  }
  return out;
}

function barsAt(plan: ScenePlan, t: number, aspect: number): number[] {
  const ranges = plan.music.levels?.ranges.length ?? 0;
  const count = aspect >= 1.2 ? 44 : aspect >= 0.85 ? 32 : 24;
  return Array.from({ length: count }, (_, i) => {
    const out = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2);
    const x = out * (ranges - 1);
    const a = Math.min(ranges - 1, Math.floor(x));
    const k = (x - a) * (x - a) * (3 - 2 * (x - a));
    const level = levelAt(plan, t, a) * (1 - k) + levelAt(plan, t, Math.min(ranges - 1, a + 1)) * k;
    // Neighbours differ a little, as the notes in a range do.
    return Math.min(1, level * (0.84 + 0.16 * Math.sin(i * 2.4 + t * (5 + (i % 5)))));
  });
}

/** The reaction of the photo on screen. shown: how far everything around it has faded, 0..1. */
export function heldReaction(plan: ScenePlan, style: HeldStyle | undefined, tile: number, shown: number, t: number): HeldReaction | undefined {
  if (!style || shown <= 0) return undefined;
  const { width, height } = plan.photos[tile]!;
  return {
    style,
    amount: shown * shown * (3 - 2 * shown) * (plan.music.reaction?.strength ?? 1),
    push: pulseAt(plan, t).push,
    ripples: style === 'wave' ? ripplesAt(plan, t) : [],
    bars: style === 'levels' ? barsAt(plan, t, width / height) : [],
  };
}

/** How far the camera leans in on a strong beat, as a share of its distance. */
const LEAN = 0.05;
/** How far a dancing photo rocks, in degrees, and leans in. */
const ROCK = 1.1;
const ROCK_LEAN = 0.012;

/** The camera's part in a reaction: how far it leans in, as a share of its distance, and its roll in degrees. aspect: of the frame. */
export function reactCamera(plan: ScenePlan, { style, amount, push }: HeldReaction, t: number, aspect: number): { lean: number; roll: number } {
  if (style === 'lean') return { lean: LEAN * push * amount, roll: 0 };
  if (style !== 'dance') return { lean: 0, roll: 0 };
  const roll = ROCK * pulseAt(plan, t).side * amount;
  // Close enough for a rocking photo to still reach the frame's edges.
  return { lean: ROCK_LEAN * push * amount + Math.max(aspect, 1 / aspect) * Math.sin((Math.abs(roll) * Math.PI) / 180), roll };
}
