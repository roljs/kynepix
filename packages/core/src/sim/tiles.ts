// How photos themselves move: hanging from a mobile, nested in each other, or
// in pieces. At every hold they are back at rest (specs/scene-planning).
import { cross } from '../plan/shape';
import type { Box, Move, PlacedPhoto, ScenePlan, Vec3 } from '../plan/types';
import { curlOf, phaseOf, smoothstep, type Curl } from './camera';
import { flockAt } from './flock';
import { swapPieces, type PieceState } from './pieces';

export interface TileState {
  center: Vec3;
  right: Vec3;
  up: Vec3;
  scale: number;
  visible: boolean;
  /** Curvature, where it differs from the plan's. */
  bend?: [number, number];
  /** How a creature holds its wings or tail (see creaturePoint). */
  pose?: [number, number];
  /** The photo's pieces, where they have left their places. */
  pieces?: PieceState[];
  /** How clearly the photo's own pixels show, 0..1, and how many it has. */
  pixels?: { columns: number; rows: number; amount: number };
}

/** Thickness of a mobile's arms and strings. */
const ARM = 0.05;
const STRING = 0.014;

const ramp = (u: number, length: number) => smoothstep(Math.min(1, Math.max(0, u / length)));

/** Swing of part `i` of a mobile at phase u of a move: starts and ends at rest, dying away. */
function swing(move: Move, i: number, u: number): number {
  const envelope = Math.sin(Math.PI * u) ** 2;
  // Parts swing at their own pace; the golden ratio keeps them out of step.
  const phase = ((i * 0.618034) % 1) * 2 * Math.PI;
  const seconds = u * (move.end - move.start);
  return move.motion.strength * envelope * Math.sin(2 * Math.PI * (0.45 + 0.25 * ((i * 0.381966) % 1)) * seconds + phase);
}

const turned = (yaw: number): { right: Vec3; normal: Vec3 } => ({ right: [Math.cos(yaw), 0, -Math.sin(yaw)], normal: [Math.sin(yaw), 0, Math.cos(yaw)] });

/** A thin box from a to b. */
function rod(a: Vec3, b: Vec3, thickness: number): Box {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(...d) || 1e-6;
  const up: Vec3 = [d[0] / length, d[1] / length, d[2] / length];
  let right = cross(up, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const n = Math.hypot(...right);
  right = [right[0] / n, right[1] / n, right[2] / n];
  return { center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], right, up, size: [thickness, length, thickness], shade: 0.85 };
}

/** A photo of a flat collage, carried along as the collage curls. */
function curled(p: PlacedPhoto, { axis, curvature }: Curl): TileState {
  const along = axis === 's' ? p.sheet[0] : p.sheet[1];
  const sin = Math.sin(along * curvature);
  const cos = Math.cos(along * curvature);
  const r = 1 / curvature;
  const d = (r - p.lift) * sin;
  const z = r - (r - p.lift) * cos;
  return axis === 's'
    ? { center: [d, p.sheet[1], z], right: [cos, 0, sin], up: [0, 1, 0], scale: 1, visible: true, bend: [-curvature, 0] }
    : { center: [p.sheet[0], d, z], right: [1, 0, 0], up: [0, cos, sin], scale: 1, visible: true, bend: [0, -curvature] };
}

export interface TilesState {
  /** One per photo of the plan. */
  tiles: TileState[];
  /** Solid parts of the scene. */
  boxes: Box[];
}

export class TileSimulator {
  private readonly rest: TilesState;

  constructor(private readonly plan: ScenePlan) {
    const tiles = plan.photos.map((p) => ({ center: p.center, right: p.right, up: p.up, scale: 1, visible: true }));
    this.rest = { tiles, boxes: plan.boxes };
    if (plan.mobiles.length) this.rest = this.hang(undefined, 0);
  }

  /** flat: how much each photo has opened up, by tile. */
  stateAt(t: number, flat: ReadonlyMap<number, number>): TilesState {
    const { plan } = this;
    const move = plan.moves.find((m) => t > m.start && t < m.end);
    if (plan.flock) {
      // In a hold the flock flies as at the nearer end of the move next to it.
      const near = move ?? plan.moves.reduce((a, b) => (Math.abs(b.start - t) < Math.min(Math.abs(a.start - t), Math.abs(a.end - t)) || Math.abs(b.end - t) < Math.min(Math.abs(a.start - t), Math.abs(a.end - t)) ? b : a));
      return flockAt(plan, plan.flock, t, near, move ? phaseOf(move, t) : 0, flat);
    }
    if (plan.world.kind === 'stage') return this.stage(move, t);
    if (plan.world.kind === 'nested') return this.nest(move, t);
    const curl = move && curlOf(plan, move, phaseOf(move, t));
    if (curl) return { tiles: plan.photos.map((p) => curled(p, curl)), boxes: this.rest.boxes };
    if (!move || !plan.mobiles.length) return this.rest;
    return this.hang(move, phaseOf(move, t));
  }

  /** The photo on screen, or the pieces of two photos on their way. */
  private stage(move: Move | undefined, t: number): TilesState {
    const { plan } = this;
    const tiles = this.rest.tiles.map((x) => ({ ...x, visible: false }) as TileState);
    if (!move || move.flight.kind !== 'swap') {
      let at = 0;
      plan.visits.forEach((v, i) => {
        if (v.holdStart <= t + 1e-9) at = i;
      });
      tiles[plan.visits[at]!.tile]!.visible = true;
      return { tiles, boxes: [] };
    }
    const { from, to } = swapPieces(plan, move, move.flight, phaseOf(move, t));
    for (const [visit, pieces] of [[move.index, from], [move.index + 1, to]] as const) {
      const i = plan.visits[visit]!.tile;
      tiles[i] = { ...tiles[i]!, visible: true, pieces };
    }
    return { tiles, boxes: [] };
  }

  private hang(move: Move | undefined, u: number): TilesState {
    const tiles = this.plan.photos.map((p) => ({ center: p.center, right: p.right, up: p.up, scale: 1, visible: true }));
    const boxes: Box[] = [...this.plan.boxes];
    let part = 0;
    for (const mobile of this.plan.mobiles) {
      let from = mobile.top;
      // How far the arms above have carried this arm.
      let shift: Vec3 = [0, 0, 0];
      let yawAbove = 0;
      for (const arm of mobile.arms) {
        const yaw = yawAbove * 0.6 + (move ? swing(move, part++, u) * 0.9 : 0);
        const pivot: Vec3 = [arm.pivot[0] + shift[0], arm.pivot[1], arm.pivot[2] + shift[2]];
        const { right } = turned(yaw);
        const end = (x: number): Vec3 => [pivot[0] + right[0] * x, pivot[1], pivot[2] + right[2] * x];
        const hangPhoto = (index: number, x: number) => {
          const p = this.plan.photos[index]!;
          const hook = end(x);
          const spin = move ? swing(move, part++, u) * 0.8 : 0;
          const lean = move ? swing(move, part++, u) * 0.16 : 0;
          const drop = p.center[1] - arm.pivot[1];
          const c = Math.cos(lean);
          const s = Math.sin(lean);
          // Swings from its hook, sideways, and turns on its string.
          const center: Vec3 = [hook[0] - s * drop, hook[1] + c * drop, hook[2]];
          const face = turned(yaw * 0.5 + spin);
          const up: Vec3 = [-s, c, 0];
          const r = face.right;
          const k = r[0] * up[0] + r[1] * up[1] + r[2] * up[2];
          const flat: Vec3 = [r[0] - k * up[0], r[1] - k * up[1], r[2] - k * up[2]];
          const n = Math.hypot(...flat);
          tiles[index] = { center, right: [flat[0] / n, flat[1] / n, flat[2] / n], up, scale: 1, visible: true };
          boxes.push(rod(hook, [center[0] + up[0] * (p.height / 2), center[1] + up[1] * (p.height / 2), center[2]], STRING));
        };
        boxes.push(rod(from, pivot, STRING), rod(end(arm.toPhoto), end(arm.toNext), ARM));
        hangPhoto(arm.tile, arm.toPhoto);
        if (arm.otherTile !== undefined) hangPhoto(arm.otherTile, arm.toNext);
        from = end(arm.toNext);
        shift = [from[0] - (arm.pivot[0] + arm.toNext), 0, from[2] - arm.pivot[2]];
        yawAbove = yaw;
      }
    }
    return { tiles, boxes };
  }

  /** Only the photo on screen, the one inside it and the one around it, sized relative to the outer one. */
  private nest(move: Move | undefined, t: number): TilesState {
    const hidden: TileState = { center: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], scale: 1, visible: false };
    const tiles = this.plan.photos.map(() => hidden);
    const { moves, visits } = this.plan;
    if (!move) {
      let at = 0;
      visits.forEach((v, i) => {
        if (v.holdStart <= t + 1e-9) at = i;
      });
      tiles[at] = { ...hidden, visible: true };
      // The photo around it, seen beside it until it fades.
      const link = moves.find((m) => m.flight.kind === 'dive' && (m.flight.direction === 'in' ? m.index === at - 1 : m.index === at));
      if (link) {
        const outer = link.flight.kind === 'dive' && link.flight.direction === 'in' ? at - 1 : at + 1;
        tiles[outer] = outerOf(link, visits[at]!.distance);
      }
      return { tiles, boxes: [] };
    }
    const flight = move.flight;
    if (flight.kind !== 'dive') return { tiles, boxes: [] };
    const inwards = flight.direction === 'in';
    const outer = inwards ? move.index : move.index + 1;
    const inner = inwards ? move.index + 1 : move.index;
    const u = phaseOf(move, t);
    // The inner photo opens up as the zoom starts (and closes as it ends, going out): a held photo is whole.
    const toInner = inwards ? u : 1 - u;
    const grown = ramp(toInner, 0.25);
    // The camera's distance, which the space between the photos shrinks with.
    const [far, near] = [visits[outer]!.distance, visits[inner]!.distance * flight.scale];
    const zoom = smoothstep(toInner);
    const distance = far * (near / far) ** zoom;
    tiles[outer] = { ...hidden, center: [0, 0, -LAYER * grown * distance], visible: true };
    let size = flight.scale * grown;
    if (flight.pixel) {
      const { scale, columns, rows } = flight.pixel;
      // One pixel of the outer photo, until its pixels can nearly be made out.
      size = scale * (flight.scale / scale) ** smoothstep(Math.min(1, Math.max(0, (zoom - 0.25) / 0.65)));
      const pixel = this.plan.photos[outer]!.height / rows / (distance * 0.73);
      tiles[outer]!.pixels = { columns, rows, amount: smoothstep(Math.min(1, Math.max(0, (pixel - 1 / 400) / (1 / 130 - 1 / 400)))) };
    }
    const around = moves[inwards ? move.index - 1 : move.index + 1];
    if (around) tiles[inwards ? move.index - 1 : move.index + 2] = outerOf(around, visits[outer]!.distance);
    const a = (flight.twist * Math.PI) / 180;
    tiles[inner] = {
      center: [flight.center[0], flight.center[1], 0],
      right: [Math.cos(a), Math.sin(a), 0],
      up: [-Math.sin(a), Math.cos(a), 0],
      scale: Math.max(1e-6, size),
      visible: size > 0,
    };
    return { tiles, boxes: [] };
  }
}

/** How far a photo stands behind the one nested in it, as a share of the camera's distance. */
const LAYER = 0.0004;

/** The outer photo of a move, seen from its inner photo's own space, held at `distance`. */
function outerOf(move: Move, distance: number): TileState {
  const f = move.flight as Extract<Move['flight'], { kind: 'dive' }>;
  const a = (-f.twist * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [x, y] = [-f.center[0] / f.scale, -f.center[1] / f.scale];
  return { center: [x * c - y * s, x * s + y * c, -LAYER * distance], right: [c, s, 0], up: [-s, c, 0], scale: 1 / f.scale, visible: true, ...(f.pixel ? { pixels: { columns: f.pixel.columns, rows: f.pixel.rows, amount: 1 } } : {}) };
}
