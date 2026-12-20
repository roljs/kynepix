// Surfaces a collage can be laid on (specs/templates/collage-plane: Collage
// shape). Everything that lies on or flies over a collage uses the same sheet
// coordinates (s right, t up, h above), so one layout, one set of motions and
// one camera work on every shape.
import type { Vec3, WorldShape } from './types';

export const FLAT: WorldShape = { kind: 'flat', radius: 0, closed: false };

export interface Frame {
  right: Vec3;
  up: Vec3;
  normal: Vec3;
}

export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const unit = (a: Vec3): Vec3 => scale(a, 1 / (Math.hypot(...a) || 1));

/** Directions at a point of the sheet: along s, along t, and towards the viewer. */
export function frameAt(shape: WorldShape, s: number, t: number): Frame {
  if (shape.kind === 'flat') return { right: [1, 0, 0], up: [0, 1, 0], normal: [0, 0, 1] };
  const a = s / shape.radius;
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  switch (shape.kind) {
    case 'arc':
    case 'tunnel':
      return { right: [cos, 0, sin], up: [0, 1, 0], normal: [-sin, 0, cos] };
    case 'cylinder':
      return { right: [cos, 0, -sin], up: [0, 1, 0], normal: [sin, 0, cos] };
    case 'sphere': {
      const b = t / shape.radius;
      const sb = Math.sin(b);
      const cb = Math.cos(b);
      return { right: [cos, 0, -sin], up: [-sin * sb, cb, -cos * sb], normal: [sin * cb, sb, cos * cb] };
    }
  }
}

/** The point of the world at sheet position (s, t) and height h. */
export function pointAt(shape: WorldShape, s: number, t: number, h: number): Vec3 {
  const r = shape.radius;
  switch (shape.kind) {
    case 'flat':
      return [s, t, h];
    case 'arc':
    case 'tunnel': {
      const a = s / r;
      return [(r - h) * Math.sin(a), t, r - (r - h) * Math.cos(a)];
    }
    case 'cylinder': {
      const a = s / r;
      return [(r + h) * Math.sin(a), t, (r + h) * Math.cos(a)];
    }
    case 'sphere':
      return scale(frameAt(shape, s, t).normal, r + h);
  }
}

/** Curvature of a tile lying on the shape. */
export function bendOf(shape: WorldShape): [number, number] {
  switch (shape.kind) {
    case 'flat':
      return [0, 0];
    case 'arc':
    case 'tunnel':
      return [-1 / shape.radius, 0];
    case 'cylinder':
      return [1 / shape.radius, 0];
    case 'sphere':
      return [1 / shape.radius, 1 / shape.radius];
  }
}

/**
 * A point of a bent tile in the tile's own axes, (u, v) from its centre, and
 * the surface's direction there. The renderer raises it by the sheet's height.
 */
export function bendPoint(bend: readonly [number, number], u: number, v: number): { point: Vec3; normal: Vec3 } {
  const [kx, ky] = bend;
  const a = u * kx;
  const b = v * ky;
  const normal: Vec3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
  if (kx !== 0 && ky !== 0) return { point: [normal[0] / kx, normal[1] / ky, (normal[2] - 1) / kx], normal };
  if (kx !== 0) return { point: [Math.sin(a) / kx, v, (Math.cos(a) - 1) / kx], normal };
  if (ky !== 0) return { point: [u, Math.sin(b) / ky, (Math.cos(b) - 1) / ky], normal };
  return { point: [u, v, 0], normal };
}

/** Distance along s from `from` to `to`: the short way round on a closed shape, or the long way. */
export function alongSheet(shape: WorldShape, from: number, to: number, longWay = false): number {
  let d = to - from;
  if (!shape.closed) return d;
  const round = 2 * Math.PI * shape.radius;
  d -= Math.round(d / round) * round;
  return longWay ? d - Math.sign(d || 1) * round : d;
}
