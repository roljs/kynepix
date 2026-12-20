// Continuous camera motion between plan keyframes (task 5.3).
//
// Holds are still. Every move starts and ends at rest, so position and
// velocity are continuous everywhere. Sideways, a move overshoots its end
// slightly and settles. Its height never overshoots: below its resting height
// the camera would cut through the photos and show nothing for a moment.
import { aspectValue, VERTICAL_FOV_DEG } from '../plan/camera';
import { add, alongSheet, cross, dot, frameAt, mix, pointAt, scale, unit, type Frame } from '../plan/shape';
import type { Flight, Move, PlacedPhoto, ScenePlan, Vec3, Visit } from '../plan/types';

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  up: Vec3;
  /** Roll around the view direction, in degrees. */
  roll: number;
  verticalFovDeg: number;
}

/** The camera, and the directions light falls from: those of the surface below it. */
export interface CameraState {
  pose: CameraPose;
  light: Frame;
}

export const smoothstep = (u: number) => u * u * (3 - 2 * u);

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

/** Where the surge is within a beat: the push comes just after it. */
const SURGE_LAG = 0.6;

/** How far a move has got at time t, 0..1. With music it surges with every beat. */
export function phaseOf(move: Move, t: number): number {
  const u = Math.min(1, Math.max(0, (t - move.start) / (move.end - move.start)));
  if (!move.surge) return u;
  const w = 2 * Math.PI * move.surge.beats;
  return u + (move.surge.amount / w) * (Math.sin(w * u - SURGE_LAG) + Math.sin(SURGE_LAG));
}

/** smoothstep between two edges. */
const ramp = (a: number, b: number, x: number) => smoothstep(Math.min(1, Math.max(0, (x - a) / (b - a))));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** A visit's photo, where it is at that visit. */
const placed = (plan: ScenePlan, visit: Visit): PlacedPhoto => (visit.place ? { ...plan.photos[visit.tile]!, ...visit.place } : plan.photos[visit.tile]!);

/** Height of the moving surface at a sheet position. */
export type SurfaceHeight = (s: number, t: number) => number;

/** The larger of a and b, blended smoothly where they are within k of each other. */
function smoothMax(a: number, b: number, k: number): number {
  const d = b - a;
  if (d <= -k) return a;
  if (d >= k) return b;
  return a + (d + k) ** 2 / (4 * k);
}

/** How far a tile is turned on the sheet, in radians. */
function turnOf(plan: ScenePlan, tile: PlacedPhoto): number {
  const f = frameAt(plan.world.shape, tile.sheet[0], tile.sheet[1]);
  return Math.atan2(-dot(tile.up, f.right), dot(tile.up, f.up));
}

/** A flat collage curling up, so that it can be seen while the camera passes its edges. */
export interface Curl {
  /** Sheet direction that curls. */
  axis: 's' | 't';
  /** 1 / radius. */
  curvature: number;
  /** How far the edges come forward. */
  depth: number;
}

/** Angle a collage is curled over at most, in radians. */
const CURL = 2.7;

/** The collage's curl at phase u of a move. */
export function curlOf(plan: ScenePlan, move: Move, u: number): Curl | undefined {
  const { flight } = move;
  if (flight.kind !== 'loop' || plan.world.shape.kind !== 'flat') return undefined;
  const axis = flight.side === 'left' || flight.side === 'right' ? 's' : 't';
  const amount = ramp(0.1, 0.34, Math.min(u, 1 - u));
  if (amount < 1e-4) return undefined;
  const size = axis === 's' ? plan.world.width : plan.world.height;
  const curvature = (CURL * amount) / size;
  return { axis, curvature, depth: (1 - Math.cos((CURL * amount) / 2)) / curvature };
}

/** Evaluates the plan's camera at any time. */
export class CameraTrack {
  private readonly eases: ((u: number) => number)[];

  constructor(private readonly plan: ScenePlan) {
    this.eases = plan.moves.map((m) => moveEasing(m.overshoot));
  }

  /** In a hold: straight in front of the photo. */
  private hold(visit: Visit): CameraState {
    const tile = placed(this.plan, visit);
    const normal = cross(tile.right, tile.up);
    return {
      pose: { position: add(tile.center, normal, visit.distance), target: [...tile.center], up: [...tile.up], roll: 0, verticalFovDeg: VERTICAL_FOV_DEG },
      light: { right: tile.right, up: tile.up, normal },
    };
  }

  stateAt(t: number, surface: SurfaceHeight = () => 0): CameraState {
    const { moves, visits } = this.plan;
    const i = moves.findIndex((m) => t > m.start && t < m.end);
    if (i < 0) {
      let visit = visits[0]!;
      for (const v of visits) {
        if (v.holdStart > t) break;
        visit = v;
      }
      return this.hold(visit);
    }
    const move = moves[i]!;
    const u = phaseOf(move, t);
    const { flight } = move;
    if (flight.kind === 'swap') return this.before(move, flight, u);
    if (flight.kind === 'sheet') return this.overSheet(move, flight, u, surface);
    if (flight.kind === 'loop') return this.around(move, flight, u);
    return this.dive(move, flight, u);
  }

  private overSheet(move: Move, flight: Extract<Flight, { kind: 'sheet' }>, u: number, surface: SurfaceHeight): CameraState {
    const { shape, maxLift, width, height } = this.plan.world;
    const va = this.plan.visits[move.index]!;
    const vb = this.plan.visits[move.index + 1]!;
    const a = placed(this.plan, va);
    const b = placed(this.plan, vb);
    const e = this.eases[move.index]!(u);
    const k = smoothstep(u);
    const ds = alongSheet(shape, a.sheet[0], b.sheet[0], flight.longWay);
    const dt = b.sheet[1] - a.sheet[1];
    const midway = Math.sin(Math.PI * k) ** 2;

    // Up to the flight's height and down again; sooner when photos stand in the way.
    const reach = maxLift > 0 ? 0.36 : 0.5;
    const up = ramp(0, reach, Math.min(u, 1 - u));
    const base = lerp(a.lift + va.distance, b.lift + vb.distance, k);
    let h = lerp(base, Math.max(flight.height, base), up);
    const lift = lerp(a.lift, b.lift, k);

    // Midway the view is kept on the collage, away from the emptiness around it.
    const seen = Math.tan((VERTICAL_FOV_DEG * Math.PI) / 360) * (h - lift);
    const inwards = (x: number, size: number, view: number) => {
      const half = size / 2;
      const room = smoothMax(half - view, 0.04 * half, 0.1 * half);
      return lerp(x, room * Math.tanh(x / room), midway);
    };
    const { kind } = shape;
    const edges = { s: kind === 'flat' || kind === 'arc', t: kind === 'flat' || kind === 'arc' || kind === 'tunnel' || (kind === 'cylinder' && shape.closed) };
    let s = a.sheet[0] + ds * e;
    let tt = a.sheet[1] + dt * e;
    if (edges.s) s = inwards(s, width, seen * aspectValue(this.plan.aspect));
    if (edges.t) tt = inwards(tt, height, seen);

    // Looking ahead: the camera trails the point it looks at, as far as the shape lets it see.
    const length = Math.hypot(ds, dt) || 1;
    const ahead = Math.tan((flight.tilt * Math.PI) / 180) * (h - lift) * midway;
    const limited = (x: number, size: number, edge: boolean) => {
      const limit = Math.min(edge ? size * 0.4 : Infinity, shape.radius ? shape.radius * 0.9 : Infinity);
      return limit === Infinity ? x : limit * Math.tanh(x / limit);
    };
    const aheadS = limited((ds / length) * ahead, width, edges.s);
    const aheadT = limited((dt / length) * ahead, height, edges.t);
    const lookS = s + aheadS / 2;
    const lookT = tt + aheadT / 2;
    s -= aheadS / 2;
    tt -= aheadT / 2;

    // Never into a wave: keep clear of the surface under the camera.
    const near = Math.min(va.distance, vb.distance);
    const probe = near * 0.25;
    const top = Math.max(surface(s, tt), surface(s - probe, tt), surface(s + probe, tt), surface(s, tt - probe), surface(s, tt + probe));
    h = smoothMax(h, top + 0.45 * near, 0.3 * near);

    const frame = frameAt(shape, s, tt);
    const position = pointAt(shape, s, tt, h);
    const target = pointAt(shape, lookS, lookT, lift);
    const turnA = turnOf(this.plan, a);
    let turn = turnOf(this.plan, b) - turnA;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    const angle = turnA + turn * k;
    return {
      pose: {
        position,
        target,
        up: add(scale(frame.up, Math.cos(angle)), frame.right, -Math.sin(angle)),
        roll: flight.roll * Math.sin(Math.PI * k),
        verticalFovDeg: VERTICAL_FOV_DEG,
      },
      light: frame,
    };
  }

  /** Back from the collage, all the way round it, passing under it, and in to the next photo. */
  private around(move: Move, flight: Extract<Flight, { kind: 'loop' }>, u: number): CameraState {
    const a = this.hold(this.plan.visits[move.index]!);
    const b = this.hold(this.plan.visits[move.index + 1]!);
    const da = this.plan.visits[move.index]!.distance;
    const db = this.plan.visits[move.index + 1]!.distance;
    const leave = ramp(0, 0.32, u);
    const arrive = ramp(0.68, 1, u);
    const curl = curlOf(this.plan, move, u);
    const middle: Vec3 = [0, 0, this.plan.world.maxLift / 2 + (curl?.depth ?? this.depth()) / 2];
    const target = mix(mix(a.pose.target, middle, leave), b.pose.target, arrive);
    const normal = unit(mix(mix(a.light.normal, [0, 0, 1], leave), b.light.normal, arrive));
    const up = unit(mix(mix(a.pose.up, [0, 1, 0], leave), b.pose.up, arrive));
    const vertical = flight.side === 'up' || flight.side === 'down';
    const side = scale(vertical ? up : cross(up, normal), flight.side === 'up' || flight.side === 'right' ? 1 : -1);
    const angle = 2 * Math.PI * ramp(0.1, 0.9, u);
    // Closer while passing the collage's edges, where less of it can be seen.
    const r = lerp(lerp(da, flight.radius * (1 - 0.35 * Math.sin(angle) ** 2), leave), db, arrive);
    const out = add(scale(normal, Math.cos(angle)), side, Math.sin(angle));
    // Going over the top or under the bottom, "up" turns with the camera.
    const turned = vertical ? add(scale(up, Math.cos(angle)), normal, flight.side === 'up' ? -Math.sin(angle) : Math.sin(angle)) : up;
    return {
      pose: { position: add(target, out, r), target, up: turned, roll: 0, verticalFovDeg: VERTICAL_FOV_DEG },
      light: { right: cross(up, normal), up, normal },
    };
  }

  /** How far a curved collage reaches towards the viewer. */
  private depth(): number {
    const { shape, width } = this.plan.world;
    return shape.kind === 'arc' ? shape.radius * (1 - Math.cos(width / 2 / shape.radius)) : 0;
  }

  /** In front of a photo turning into the next: back a little, swinging to the side, and in again. */
  private before(move: Move, flight: Extract<Flight, { kind: 'swap' }>, u: number): CameraState {
    const a = this.plan.visits[move.index]!.distance;
    const b = this.plan.visits[move.index + 1]!.distance;
    const k = smoothstep(u);
    const midway = Math.sin(Math.PI * k) ** 2;
    const d = lerp(a, b, k) * (1 + (flight.pullBack - 1) * midway);
    const yaw = ((flight.orbit[0] * Math.PI) / 180) * midway;
    const pitch = ((flight.orbit[1] * Math.PI) / 180) * midway;
    const position: Vec3 = [d * Math.sin(yaw) * Math.cos(pitch), d * Math.sin(pitch), d * Math.cos(yaw) * Math.cos(pitch)];
    return { pose: { position, target: [0, 0, 0], up: [0, 1, 0], roll: flight.roll * midway, verticalFovDeg: VERTICAL_FOV_DEG }, light: { right: [1, 0, 0], up: [0, 1, 0], normal: [0, 0, 1] } };
  }

  /** Zooms between a photo and one nested in it, in the outer photo's own space. */
  private dive(move: Move, flight: Extract<Flight, { kind: 'dive' }>, u: number): CameraState {
    const inwards = flight.direction === 'in';
    const from = this.plan.visits[move.index]!;
    const to = this.plan.visits[move.index + 1]!;
    const far = inwards ? from.distance : to.distance;
    const near = (inwards ? to.distance : from.distance) * flight.scale;
    const k = smoothstep(inwards ? u : 1 - u);
    // An even zoom: the size on screen grows by the same factor every moment.
    const d = far * (near / far) ** k;
    const w = (far - d) / (far - near);
    const angle = ((flight.twist * Math.PI) / 180) * k;
    const target: Vec3 = [flight.center[0] * w, flight.center[1] * w, 0];
    return {
      pose: { position: [target[0], target[1], d], target, up: [-Math.sin(angle), Math.cos(angle), 0], roll: 0, verticalFovDeg: VERTICAL_FOV_DEG },
      light: { right: [1, 0, 0], up: [0, 1, 0], normal: [0, 0, 1] },
    };
  }
}
