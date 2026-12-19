// Camera framing and keyframes for the scene plan (specs/templates/collage-plane:
// "Hold on each photo", "Flight between photos"). The continuous path between
// keyframes is computed by the simulator.
import type { CameraKey, PlacedPhoto, Vec3 } from './types';

/** Vertical field of view used by all plans, in degrees. */
export const VERTICAL_FOV_DEG = 40;

const tanHalfFov = Math.tan((VERTICAL_FOV_DEG * Math.PI) / 360);

/**
 * Camera distance above a tile so the tile covers `fill` of the frame's width
 * or height (whichever is tighter) and stays fully in frame.
 */
export function holdDistance(tile: PlacedPhoto, aspect: number, fill: number): number {
  const visibleHeightNeeded = Math.max(tile.height / fill, tile.width / (fill * aspect));
  return visibleHeightNeeded / (2 * tanHalfFov);
}

/** Visible height of the plane at distance `d` straight ahead. */
export function visibleHeightAt(d: number): number {
  return 2 * d * tanHalfFov;
}

export function holdKey(t: number, tile: PlacedPhoto, aspect: number, fill: number): CameraKey {
  const [x, y] = tile.center;
  return { t, position: [x, y, holdDistance(tile, aspect, fill)], target: [x, y, 0], roll: 0 };
}

/** The mid-flight keyframe: pulled back and lifted along an arc between two holds. */
export function flightKey(
  t: number,
  from: CameraKey,
  to: CameraKey,
  shape: { pullBack: number; arcHeight: number; roll: number },
): CameraKey {
  const mid: Vec3 = [(from.target[0] + to.target[0]) / 2, (from.target[1] + to.target[1]) / 2, 0];
  const distance = Math.hypot(to.target[0] - from.target[0], to.target[1] - from.target[1]);
  const height = Math.max(from.position[2], to.position[2]) * shape.pullBack + shape.arcHeight * distance;
  return { t, position: [mid[0], mid[1], height], target: mid, roll: shape.roll };
}
