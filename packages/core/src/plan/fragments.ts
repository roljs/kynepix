// Photos in pieces (specs/templates/kinetic-mosaic, viewpoint-convergence).
// Every piece floats at its own depth, scaled so that from the spot where the
// camera stops, and only from there, the pieces line up into the whole photo.
import { stream } from '../random/pcg';
import { aspectValue, holdDistance } from './camera';
import type { ScenePlan } from './types';

/** How far towards the camera's stop a piece can float. */
export const MAX_SCATTER = 0.5;

export interface Piece {
  /** The piece's part of the photo, as fractions from its left and bottom edges. */
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  /** Share of the way towards the camera's stop, 0..MAX_SCATTER. */
  depth: number;
}

/** The pieces of one photo, and the distance of the spot they line up from. */
export function piecesOf(plan: ScenePlan, tile: number): { pieces: Piece[]; distance: number } {
  const { width, height } = plan.photos[tile]!;
  const distance = holdDistance({ width, height }, aspectValue(plan.aspect), 1);
  if (plan.pieces) return { pieces: grid(plan.pieces.columns, plan.pieces.rows, () => 0), distance };
  if (!plan.fragments) return { pieces: [{ u0: 0, u1: 1, v0: 0, v1: 1, depth: 0 }], distance };
  const { pieces: count, scatter, seed } = plan.fragments;
  const rng = stream(seed, `fragments/${tile}`);
  const long = Math.max(width, height);
  const columns = Math.max(1, Math.round((count * width) / long));
  const rows = Math.max(1, Math.round((count * height) / long));
  return { pieces: grid(columns, rows, () => rng.next() * scatter * MAX_SCATTER), distance };
}

function grid(columns: number, rows: number, depth: () => number): Piece[] {
  const pieces: Piece[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) pieces.push({ u0: c / columns, u1: (c + 1) / columns, v0: r / rows, v1: (r + 1) / rows, depth: depth() });
  return pieces;
}
