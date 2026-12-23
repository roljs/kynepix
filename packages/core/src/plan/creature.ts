// Creatures that tile the plane, after M.C. Escher (specs/templates/flock).
//
// One curve makes the whole animal. It runs from the nose to the lower
// wingtip; its mirror image is the front of the upper wing, and both, moved
// by half a body length, are the backs of the wings and the tail. So every
// creature fits exactly between its neighbours, with no gaps.
//
// Each creature is also a mesh that can open up into a rectangle: every point
// knows its place in the creature and its place in the photo.
import type { CreatureKind } from '../template/schema';
import type { Vec3 } from './types';

type Point = [number, number];

interface Outline {
  /** Half the creature's length, and half its width: the step from one creature to the next ones. */
  half: Point;
  /** From the nose (0, 0) to the lower wingtip (-half[0], -half[1]). */
  curve: Point[];
  eye: { at: Point; radius: number };
  /** Direction the body moves along: lines across it are where the mesh can bend. */
  bends: 0 | 1;
}

const OUTLINES: Record<CreatureKind, Outline> = {
  birds: {
    half: [0.75, 1.1],
    curve: [[0, 0], [-0.12, -0.03], [-0.18, -0.11], [-0.3, -0.145], [-0.42, -0.11], [-0.48, -0.17], [-0.34, -0.36], [-0.14, -0.54], [-0.06, -0.68], [-0.14, -0.82], [-0.34, -0.93], [-0.55, -1.01], [-0.75, -1.1]],
    eye: { at: [-0.22, 0.055], radius: 0.03 },
    bends: 1,
  },
  fish: {
    half: [1.15, 0.64],
    curve: [[0, 0], [-0.06, -0.1], [-0.2, -0.22], [-0.42, -0.3], [-0.6, -0.34], [-0.78, -0.48], [-0.96, -0.59], [-1.0, -0.5], [-1.04, -0.44], [-1.15, -0.64]],
    eye: { at: [-0.22, 0.09], radius: 0.035 },
    bends: 0,
  },
};

export interface CreatureMesh {
  half: Point;
  /** x, y in the creature (centred), then x, y in a unit square (-0.5..0.5) for every point. */
  points: Float32Array;
  index: number[];
  eye: { at: Point; radius: number };
}

const STEPS = 4;
/** Distance between the lines the mesh can bend at. */
const SLICE = 0.09;

/** A smooth curve through points (Catmull-Rom). */
function smooth(p: Point[]): Point[] {
  const at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))]!;
  const out: Point[] = [];
  for (let i = 0; i < p.length - 1; i++)
    for (let j = 0; j < STEPS; j++) {
      const t = j / STEPS;
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  out.push(p[p.length - 1]!);
  return out;
}

/** The outline, counter-clockwise from the nose: four copies of one curve. Centred on the body. */
export function creatureOutline(kind: CreatureKind): { outline: Point[]; side: number } {
  const { half, curve } = OUTLINES[kind];
  const [a, b] = half;
  const front = smooth(curve).map(([x, y]): Point => [x + a, y]); // nose to lower tip
  const back = front.map(([x, y]): Point => [x - a, b + y]); // upper tip to tail
  const mirror = (p: Point[]) => p.map(([x, y]): Point => [x, -y]);
  // nose -> upper tip -> tail -> lower tip -> nose
  const outline = [...mirror(front).slice(0, -1), ...back.slice(0, -1), ...mirror(back).reverse().slice(0, -1), ...front.slice().reverse().slice(0, -1)];
  return { outline, side: front.length - 1 };
}

const area = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Cuts a simple counter-clockwise polygon into triangles. */
function triangulate(p: Point[]): Array<[number, number, number]> {
  const left = p.map((_, i) => i);
  const out: Array<[number, number, number]> = [];
  while (left.length > 3) {
    let best = -1;
    let bestShape = -Infinity;
    for (let i = 0; i < left.length; i++) {
      const [ia, ib, ic] = [left[(i + left.length - 1) % left.length]!, left[i]!, left[(i + 1) % left.length]!];
      const [a, b, c] = [p[ia]!, p[ib]!, p[ic]!];
      const size = area(a, b, c);
      if (size <= 1e-12) continue;
      // The roundest ear first, to avoid slivers.
      const longest = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(a[0] - c[0], a[1] - c[1]));
      const shape = size / longest ** 2 - longest * 0.2;
      if (shape <= bestShape) continue;
      const inside = left.some((k) => k !== ia && k !== ib && k !== ic && area(a, b, p[k]!) >= 0 && area(b, c, p[k]!) >= 0 && area(c, a, p[k]!) >= 0);
      if (inside) continue;
      best = i;
      bestShape = shape;
    }
    if (best < 0) throw new Error('the outline crosses itself');
    out.push([left[(best + left.length - 1) % left.length]!, left[best]!, left[(best + 1) % left.length]!]);
    left.splice(best, 1);
  }
  out.push([left[0]!, left[1]!, left[2]!]);
  return out;
}

/** Where each outline point goes when the creature opens into a unit square: nose and tail, and the wingtips, to the middles of the sides. */
function squareOf(outline: Point[], side: number): Point[] {
  const middles: Point[] = [[0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5]];
  const corners: Point[] = [[0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]];
  const out: Point[] = [];
  for (let q = 0; q < 4; q++) {
    const part = Array.from({ length: side + 1 }, (_, i) => outline[(q * side + i) % outline.length]!);
    const along = [0];
    for (let i = 1; i <= side; i++) along.push(along[i - 1]! + Math.hypot(part[i]![0] - part[i - 1]![0], part[i]![1] - part[i - 1]![1]));
    const total = along[side]!;
    // The point nearest the middle of this part becomes the corner.
    let turn = 1;
    for (let i = 1; i < side; i++) if (Math.abs(along[i]! - total / 2) < Math.abs(along[turn]! - total / 2)) turn = i;
    const [from, corner, to] = [middles[q]!, corners[q]!, middles[(q + 1) % 4]!];
    for (let i = 0; i < side; i++) {
      const [a, b, k] = i <= turn ? [from, corner, along[i]! / along[turn]!] : [corner, to, (along[i]! - along[turn]!) / (total - along[turn]!)];
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
}

const meshes = new Map<CreatureKind, CreatureMesh>();

export function creatureMesh(kind: CreatureKind): CreatureMesh {
  const made = meshes.get(kind);
  if (made) return made;
  const spec = OUTLINES[kind];
  const { outline, side } = creatureOutline(kind);
  const square = squareOf(outline, side);
  const points: number[] = [];
  const index: number[] = [];
  const known = new Map<string, number>();
  type V = [number, number, number, number];
  const add = (v: V) => {
    const key = v.map((x) => x.toFixed(6)).join();
    let i = known.get(key);
    if (i === undefined) {
      known.set(key, (i = points.length / 4));
      points.push(...v);
    }
    return i;
  };
  const axis = spec.bends;
  for (const t of triangulate(outline)) {
    const corners = t.map((i): V => [...outline[i]!, ...square[i]!]);
    const lo = Math.floor(Math.min(...corners.map((v) => v[axis])) / SLICE);
    const hi = Math.ceil(Math.max(...corners.map((v) => v[axis])) / SLICE);
    for (let s = lo; s < hi; s++) {
      let poly = corners;
      for (const [edge, sign] of [[s * SLICE, 1], [(s + 1) * SLICE, -1]] as const) {
        const next: V[] = [];
        poly.forEach((v, i) => {
          const w = poly[(i + 1) % poly.length]!;
          const dv = (v[axis] - edge) * sign;
          const dw = (w[axis] - edge) * sign;
          if (dv >= 0) next.push(v);
          if ((dv > 0 && dw < 0) || (dv < 0 && dw > 0)) next.push(v.map((x, k) => x + ((w[k]! - x) * dv) / (dv - dw)) as V);
        });
        poly = next;
      }
      const ids = poly.map(add).filter((id, i, all) => id !== all[(i + 1) % all.length]);
      for (let i = 1; i + 1 < ids.length; i++) index.push(ids[0]!, ids[i]!, ids[i + 1]!);
    }
  }
  const mesh: CreatureMesh = { half: spec.half, points: new Float32Array(points), index, eye: { at: [spec.eye.at[0] + spec.half[0], spec.eye.at[1]], radius: spec.eye.radius } };
  meshes.set(kind, mesh);
  return mesh;
}

/** Half the width of a bird's body, which stays still while its wings beat. */
const BODY = 0.1;

/**
 * A point of a creature in motion, and the surface's direction there.
 * birds: pose is the wings' angle at the body, and how much further they bend towards the tips.
 * fish: pose is the sideways swing of the tail, and its phase.
 */
export function creaturePoint(kind: CreatureKind, pose: readonly [number, number], x: number, y: number): { point: Vec3; normal: Vec3 } {
  if (kind === 'fish') {
    const [swing, phase] = pose;
    const back = 0.5 - x / (2 * OUTLINES.fish.half[0]); // 0 at the nose, 1 at the tail
    const amount = swing * (0.12 + 0.88 * back * back);
    const a = phase + 3.2 * back;
    return { point: [x, y + amount * Math.sin(a), amount * 0.6 * Math.cos(a)], normal: [0, 0, 1] };
  }
  const [angle, curl] = pose;
  const r = Math.abs(y) - BODY;
  if (r <= 0) return { point: [x, y, 0], normal: [0, 0, 1] };
  const side = Math.sign(y);
  const end = angle + curl * r;
  const [out, up] = Math.abs(curl) < 1e-5 ? [r * Math.cos(angle), r * Math.sin(angle)] : [(Math.sin(end) - Math.sin(angle)) / curl, (Math.cos(angle) - Math.cos(end)) / curl];
  return { point: [x, side * (BODY + out), up], normal: [0, -side * Math.sin(end), Math.cos(end)] };
}
