// The world state at any time: what the renderer draws (design Decision 2).
import { aspectValue } from '../plan/camera';
import type { Box, ReactionStyle, ScenePlan } from '../plan/types';
import { mix, type Frame } from '../plan/shape';
import { CameraTrack, phaseOf, smoothstep, type CameraPose } from './camera';
import { reactCamera, reactTile, reactionStyles } from './reaction';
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

/** Share of a move in which a photo unbends before its hold, and bends again after it. */
const FLATTEN = 0.4;

/** Samples a scene plan at any time. Deterministic: the same plan and time always give the same state. */
export class WorldSimulator {
  private readonly camera: CameraTrack;
  private readonly surface: SurfaceSimulator;
  private readonly tiles: TileSimulator;
  /** How the picture reacts to the sound around each move. */
  private readonly styles: ReactionStyle[];

  constructor(readonly plan: ScenePlan) {
    this.camera = new CameraTrack(plan);
    this.surface = new SurfaceSimulator(plan);
    this.tiles = new TileSimulator(plan);
    this.styles = reactionStyles(plan);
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
    const style = this.styles[move?.index ?? this.nearestMove(t)] ?? 'lean';
    const strength = plan.music.reaction?.strength ?? 0;
    if (strength > 0) {
      const { lean, roll } = reactCamera(plan, style, t, Math.sin(Math.PI * u) ** 2, aspectValue(plan.aspect));
      camera = { ...pose, position: mix(pose.position, pose.target, lean), roll: pose.roll + roll };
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
    const { tiles, boxes } = this.tiles.stateAt(
      t,
      open,
      // Nested photos must stay exactly inside each other.
      strength > 0 && style !== 'lean' && plan.world.kind !== 'nested' ? (tile, i, free) => reactTile(plan, style, t, tile, i, pose.target, free * strength) : undefined,
    );
    return { t, camera, light, surface, surfaceMoving, focus, tiles, flat, boxes };
  }

  /** In a hold: the move just made while it begins, and the one to come while it ends. */
  private nearestMove(t: number): number {
    const { moves, visits } = this.plan;
    let i = 0;
    while (i < visits.length - 1 && visits[i + 1]!.holdStart <= t) i++;
    const v = visits[i]!;
    return Math.min(moves.length - 1, Math.max(0, i > 0 && t < (v.holdStart + v.holdEnd) / 2 ? i - 1 : i));
  }
}
