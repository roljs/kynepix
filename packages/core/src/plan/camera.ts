// Camera framing for the scene plan (specs/templates/collage-plane: "Hold on
// each photo"). The path between holds is computed by the simulator.

import type { AspectRatio } from './types';

/** Vertical field of view used by all plans, in degrees. */
export const VERTICAL_FOV_DEG = 40;

const tanHalfFov = Math.tan((VERTICAL_FOV_DEG * Math.PI) / 360);

/**
 * Camera distance from a tile so the tile covers `fill` of the frame's width
 * or height (whichever is tighter) and stays fully in frame.
 */
export function holdDistance(tile: { width: number; height: number }, aspect: number, fill: number): number {
  const visibleHeightNeeded = Math.max(tile.height / fill, tile.width / (fill * aspect));
  return visibleHeightNeeded / (2 * tanHalfFov);
}

/** Visible height of a plane at distance `d` straight ahead. */
export function visibleHeightAt(d: number): number {
  return 2 * d * tanHalfFov;
}

const ASPECTS: Record<AspectRatio, number> = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };

export function aspectValue(aspect: AspectRatio): number {
  return ASPECTS[aspect];
}
