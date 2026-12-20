// The world state at any time: what the renderer draws (design Decision 2).
import type { Box, ScenePlan } from '../plan/types';
import { mix, type Frame } from '../plan/shape';
import { CameraTrack, phaseOf, smoothstep, type CameraPose } from './camera';
import { heightAt, movesSurface, SurfaceSimulator, type SurfaceState } from './surface';
import { TileSimulator, type TileState } from './tiles';

/** The photo being shown full screen, if any. */
export interface Focus {
  photoId: string;
  /** Index into the plan's photos. */
  tile: number;
  /** 1: this photo alone on screen. 0: the whole collage visible. */
  amount: number;
}

export interface WorldState {
  t: number;
  camera: CameraPose;
  /** Directions the light is placed by, so that a held photo is always lit straight. */
  light: Frame;
  surface: SurfaceState;
  /** Whether the surface is moving; otherwise it is flat. */
  surfaceMoving: boolean;
  focus: Focus;
  /** One per photo of the plan. */
  tiles: TileState[];
  /** How flat each photo lies (1), instead of following the surface's shape (0). Photos not listed: 0. */
  flat: Array<{ tile: number; amount: number }>;
  /** Solid parts of the scene. */
  boxes: Box[];
}

/** Longest time, in seconds, in which everything around a photo fades out after arriving, and in again before leaving. */
const FOCUS_FADE = 0.35;

/**
 * Which photo is in focus at time t, and how much. The surroundings fade only
 * while the camera rests: fading during a flight looked like a flash of black.
 */
export function focusAt(plan: ScenePlan, t: number): Focus {
  const { visits, duration } = plan;
  let i = 0;
  while (i < visits.length - 1 && visits[i + 1]!.holdStart <= t + 1e-9) i++;
  const v = visits[i]!;
  const focus = (index: number, amount: number): Focus => ({ photoId: visits[index]!.photoId, tile: visits[index]!.tile, amount });
  if (t > v.holdEnd) {
    const next = visits[i + 1];
    return focus(next && t - v.holdEnd > next.holdStart - t ? i + 1 : i, 0);
  }
  const fade = Math.min(FOCUS_FADE, (v.holdEnd - v.holdStart) / 4);
  const since = v.holdStart <= 0 ? Infinity : t - v.holdStart;
  const left = v.holdEnd >= duration ? Infinity : v.holdEnd - t;
  return focus(i, smoothstep(Math.min(1, Math.max(0, Math.min(since, left) / fade))));
}

/** How far the camera leans in on a strong beat, as a share of its distance: while a photo is held, and midway through a move. */
const HOLD_PULSE = 0.018;
const MOVE_PULSE = 0.09;
/** How far it rolls on a strong beat midway through a move, in degrees. */
const ROLL_PULSE = 1.6;
/** A pulse swells and fades around its beat: seconds before it, and its time constant. */
const PULSE_LEAD = 0.05;
const PULSE_TIME = 0.07;

/** How much the beats push at time t: 1 on a strong beat, 0 between beats. The sign of `side` changes with every beat. */
export function pulseAt(plan: ScenePlan, t: number): { push: number; side: number } {
  let push = 0;
  let side = 0;
  for (const [i, [beat, strength]] of (plan.music.pulses ?? []).entries()) {
    const dt = t - beat + PULSE_LEAD;
    if (dt <= 0) break;
    if (dt > 1.2) continue;
    const x = strength * (dt / PULSE_TIME) * Math.exp(1 - dt / PULSE_TIME);
    push += x;
    side += i % 2 ? x : -x;
  }
  return { push: Math.min(1, push), side: Math.max(-1, Math.min(1, side)) };
}

/** Share of a move in which a photo unbends before its hold, and bends again after it. */
const FLATTEN = 0.4;

/** Samples a scene plan at any time. Deterministic: the same plan and time always give the same state. */
export class WorldSimulator {
  private readonly camera: CameraTrack;
  private readonly surface: SurfaceSimulator;
  private readonly tiles: TileSimulator;

  constructor(readonly plan: ScenePlan) {
    this.camera = new CameraTrack(plan);
    this.surface = new SurfaceSimulator(plan);
    this.tiles = new TileSimulator(plan);
  }

  stateAt(time: number): WorldState {
    const { plan } = this;
    const t = Math.min(plan.duration, Math.max(0, time));
    const surface = this.surface.stateAt(t);
    const move = plan.moves.find((m) => t > m.start && t < m.end);
    const surfaceMoving = !!move && movesSurface(move);
    const { pose, light } = this.camera.stateAt(t, surfaceMoving ? (x, y) => heightAt(surface, x, y) : undefined);
    const focus = focusAt(plan, t);
    const u = move ? phaseOf(move, t) : 0;
    let camera = pose;
    if (plan.music.pulses) {
      const { push, side } = pulseAt(plan, t);
      const midway = Math.sin(Math.PI * u) ** 2;
      camera = { ...pose, position: mix(pose.position, pose.target, push * (HOLD_PULSE + (MOVE_PULSE - HOLD_PULSE) * midway)), roll: pose.roll + ROLL_PULSE * side * midway };
    }
    let flat = [{ tile: focus.tile, amount: 1 }];
    if (move) {
      const part = (x: number) => 1 - smoothstep(Math.min(1, x / FLATTEN));
      flat = [
        { tile: plan.visits[move.index]!.tile, amount: part(u) },
        { tile: plan.visits[move.index + 1]!.tile, amount: part(1 - u) },
      ];
    }
    const open = new Map<number, number>();
    for (const f of flat) open.set(f.tile, Math.max(open.get(f.tile) ?? 0, f.amount));
    const { tiles, boxes } = this.tiles.stateAt(t, open);
    return { t, camera, light, surface, surfaceMoving, focus, tiles, flat, boxes };
  }
}
