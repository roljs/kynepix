// How photos themselves move: hanging from a machine, nested in each other, or
// in pieces. At every hold they are back at rest (specs/scene-planning).
import type { Box, Move, PlacedPhoto, ScenePlan, Vec3 } from '../plan/types';
import { curlOf, phaseOf, smoothstep, type Curl } from './camera';
import { flockAt } from './flock';
import { machineAt, machinePhase } from './machine';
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

const ramp = (u: number, length: number) => smoothstep(Math.min(1, Math.max(0, u / length)));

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
  }

  /** flat: how much each photo has opened up, by tile. */
  stateAt(t: number, flat: ReadonlyMap<number, number>): TilesState {
    const { plan } = this;
    if (plan.machine) return machineAt(plan, plan.machine, machinePhase(plan, plan.machine, t), flat);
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
    return this.rest;
  }

  /** The photo on screen, or the pieces of two photos on their way. */
  private stage(move: Move | undefined, t: number): TilesState {
    const { plan } = this;
    const tiles = this.rest.tiles.map((x) => ({ ...x, visible: false }) as TileState);
    // The renderer draws what is left of both photos with the cloud between them.
    if (move?.flight.kind === 'cloud') return { tiles, boxes: [] };
    // The template's code draws the move; the app keeps the nearer photo at rest, to blend with at the edges.
    if (move?.flight.kind === 'scene') {
      tiles[plan.visits[move.index + (phaseOf(move, t) < 0.5 ? 0 : 1)]!.tile]!.visible = true;
      return { tiles, boxes: [] };
    }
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
