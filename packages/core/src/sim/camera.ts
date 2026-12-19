// Continuous camera motion between plan keyframes (task 5.3).
//
// Holds are still. A move follows a quadratic Bezier through the mid-flight
// key, timed by an easing curve that starts and ends at rest, so position and
// velocity are continuous everywhere. The easing overshoots its end slightly
// and settles, which gives the "slight overshoot and settle on arrival".
import type { CameraKey, Move, ScenePlan, Vec3 } from '../plan/types';

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  /** Roll around the view direction, in degrees. */
  roll: number;
  verticalFovDeg: number;
}

const smoothstep = (u: number) => u * u * (3 - 2 * u);

/** u^3 (1-u)^2: zero value and zero slope at both ends; adds overshoot near the end. */
const bump = (u: number) => u * u * u * (1 - u) * (1 - u);

/** Largest value of smoothstep(u) + beta * bump(u) - 1 over [0, 1], sampled (deterministic). */
function overshootOf(beta: number): number {
  let m = 0;
  for (let i = 0; i <= 200; i++) {
    const u = i / 200;
    m = Math.max(m, smoothstep(u) + beta * bump(u) - 1);
  }
  return m;
}

/** Beta that gives an overshoot of `target` (fraction of the move), by bisection. */
function betaFor(target: number): number {
  if (target <= 0) return 0;
  let lo = 0;
  let hi = 200;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (overshootOf(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Easing for a move: 0 -> 1 with zero velocity at both ends and an overshoot of `overshoot` near the end. */
export function moveEasing(overshoot: number): (u: number) => number {
  const beta = betaFor(overshoot);
  return (u: number) => {
    const c = Math.min(1, Math.max(0, u));
    return smoothstep(c) + beta * bump(c);
  };
}

function bezier(a: Vec3, c: Vec3, b: Vec3, s: number): Vec3 {
  const k0 = (1 - s) * (1 - s);
  const k1 = 2 * (1 - s) * s;
  const k2 = s * s;
  return [k0 * a[0] + k1 * c[0] + k2 * b[0], k0 * a[1] + k1 * c[1] + k2 * b[1], k0 * a[2] + k1 * c[2] + k2 * b[2]];
}

/** Control point that makes the quadratic Bezier from a to b pass through m at s = 0.5. */
function controlThrough(a: Vec3, m: Vec3, b: Vec3): Vec3 {
  return [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2, 2 * m[2] - (a[2] + b[2]) / 2];
}

interface MoveSegment {
  move: Move;
  from: CameraKey;
  mid: CameraKey;
  to: CameraKey;
  ease: (u: number) => number;
}

/** Evaluates the plan's camera at any time. */
export class CameraTrack {
  private readonly segments: MoveSegment[];
  private readonly holds: CameraKey[];

  constructor(private readonly plan: ScenePlan) {
    const keys = plan.cameraKeys;
    this.segments = plan.moves.map((move) => {
      const from = keys.find((k) => k.t === move.start)!;
      const to = [...keys].reverse().find((k) => k.t === move.end)!;
      const mid = keys.find((k) => k.t > move.start && k.t < move.end)!;
      return { move, from, mid, to, ease: moveEasing(move.overshoot) };
    });
    this.holds = keys;
  }

  poseAt(t: number): CameraPose {
    const fov = this.plan.camera.verticalFovDeg;
    const seg = this.segments.find((s) => t > s.move.start && t < s.move.end);
    if (!seg) {
      // In a hold: the camera rests at the hold's key.
      let key = this.holds[0]!;
      for (const k of this.holds) {
        if (k.t <= t) key = k;
        else break;
      }
      return { position: [...key.position], target: [...key.target], roll: 0, verticalFovDeg: fov };
    }
    const u = (t - seg.move.start) / (seg.move.end - seg.move.start);
    const s = seg.ease(u);
    const pc = controlThrough(seg.from.position, seg.mid.position, seg.to.position);
    const tc = controlThrough(seg.from.target, seg.mid.target, seg.to.target);
    return {
      position: bezier(seg.from.position, pc, seg.to.position, s),
      target: bezier(seg.from.target, tc, seg.to.target, s),
      roll: seg.mid.roll * Math.sin(Math.PI * smoothstep(u)),
      verticalFovDeg: fov,
    };
  }
}
