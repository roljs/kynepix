// Deterministic simulation of the collage surface (task 5.2, design Decision 4).
//
// The plane is a grid of particles that move along z (a height field). Each
// particle is held by a spring to its rest height and coupled to its
// neighbours (a damped elastic membrane), which gives cloth-like waves,
// bends and settling. Forces from the move's motion event drive it.
//
// Every camera move simulates from rest: the plane is calm at the start of
// each hold (spec: "plane returns to calm"), so a move's state never depends
// on earlier moves. Seeking costs at most one move of simulation, and playing
// and seeking give identical states. Fixed step: 1/240 s.
import type { Move, MotionEvent, ScenePlan } from '../plan/types';

export const SIM_RATE = 240;
const DT = 1 / SIM_RATE;

/** Physics grid cells along the collage's long side; the renderer interpolates finer meshes. */
export const PHYSICS_RESOLUTION = 48;

/** Share of a move during which forces act; afterwards the surface is faded back to rest. */
const FORCE_END = 0.7;
/** Peak displacement for strength 1, as a share of the collage's short side. */
const AMPLITUDE = 0.12;
/** Number of membrane coupling iterations per step (stiffer, smoother surface). */
const COUPLING = 2;

export interface SurfaceGrid {
  cols: number;
  rows: number;
  /** World-space extent of the grid (the collage rectangle, centred on the origin). */
  width: number;
  height: number;
}

export interface SurfaceState extends SurfaceGrid {
  /** Height (z) of each grid point, row-major from the top-left, length (cols + 1) * (rows + 1). */
  z: Float32Array;
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function gridFor(plan: ScenePlan): SurfaceGrid {
  const { width, height } = plan.world;
  const long = Math.max(width, height);
  const cols = Math.max(4, Math.round((PHYSICS_RESOLUTION * width) / long));
  const rows = Math.max(4, Math.round((PHYSICS_RESOLUTION * height) / long));
  return { cols, rows, width, height };
}

/** Force per unit mass on a point at (x, y) at simulation phase u in [0, 1] of the move. */
function forceField(m: MotionEvent, grid: SurfaceGrid, u: number, x: number, y: number): number {
  if (u >= FORCE_END) return 0;
  const envelope = Math.sin((Math.PI * u) / FORCE_END);
  const short = Math.min(grid.width, grid.height);
  const halfDiag = Math.hypot(grid.width, grid.height) / 2;
  const along = (x * m.direction[0] + y * m.direction[1]) / halfDiag; // -1..1 along travel
  const gain = m.strength * AMPLITUDE * short;
  switch (m.kind) {
    case 'tilt':
      return gain * envelope * along;
    case 'bend':
      return gain * envelope * (along * along - 1 / 3) * 2;
    case 'ripple': {
      const k = (Math.PI * m.frequency) / 1; // waves across the diagonal
      return gain * envelope * Math.sin(k * along - 2 * Math.PI * 1.5 * u);
    }
    case 'warp': {
      const radius = Math.max(grid.width, grid.height) / (2 * m.frequency);
      const d2 = ((x - m.origin[0]) ** 2 + (y - m.origin[1]) ** 2) / (radius * radius);
      return gain * envelope * m.polarity * Math.exp(-d2) * 1.5;
    }
    case 'sway':
    case 'fly':
    case 'none':
      return 0;
  }
}

/** Simulates one move from rest, step by step. */
class MoveSimulation {
  readonly grid: SurfaceGrid;
  private readonly n: number;
  private z: Float64Array;
  /** Heights one step earlier, for interpolating between fixed steps. */
  private zPrev: Float64Array;
  private v: Float64Array;
  private step = 0;
  private readonly totalSteps: number;
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private readonly k: number;
  private readonly c: number;
  private readonly couple: number;

  constructor(
    readonly move: Move,
    grid: SurfaceGrid,
    stiffness: number,
    damping: number,
  ) {
    this.grid = grid;
    const nx = grid.cols + 1;
    const ny = grid.rows + 1;
    this.n = nx * ny;
    this.z = new Float64Array(this.n);
    this.zPrev = new Float64Array(this.n);
    this.v = new Float64Array(this.n);
    this.xs = new Float64Array(this.n);
    this.ys = new Float64Array(this.n);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        this.xs[j * nx + i] = -grid.width / 2 + (grid.width * i) / grid.cols;
        this.ys[j * nx + i] = grid.height / 2 - (grid.height * j) / grid.rows;
      }
    this.totalSteps = Math.max(1, Math.round((move.end - move.start) * SIM_RATE));
    // Natural frequency ~1.6 Hz scaled by stiffness; damping ratio ~0.35 scaled by damping.
    const omega = 2 * Math.PI * 1.6 * Math.sqrt(stiffness);
    this.k = omega * omega;
    this.c = 2 * 0.35 * damping * omega;
    this.couple = 0.18;
  }

  get currentStep() {
    return this.step;
  }

  /** Advances to `target` steps since the move started. */
  advanceTo(target: number) {
    const nx = this.grid.cols + 1;
    const ny = this.grid.rows + 1;
    const next = new Float64Array(this.n);
    while (this.step < target) {
      this.zPrev.set(this.z);
      const u = this.step / this.totalSteps;
      // Semi-implicit Euler for the anchored, damped oscillator at each point.
      for (let p = 0; p < this.n; p++) {
        const f = forceField(this.move.motion, this.grid, u, this.xs[p]!, this.ys[p]!);
        const a = f * this.k - this.k * this.z[p]! - this.c * this.v[p]!;
        this.v[p] = this.v[p]! + a * DT;
        this.z[p] = this.z[p]! + this.v[p]! * DT;
      }
      // Membrane coupling: relax each point toward its neighbours' mean (cloth-like smoothness).
      for (let it = 0; it < COUPLING; it++) {
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const p = j * nx + i;
            let sum = 0;
            let cnt = 0;
            if (i > 0) {
              sum += this.z[p - 1]!;
              cnt++;
            }
            if (i < nx - 1) {
              sum += this.z[p + 1]!;
              cnt++;
            }
            if (j > 0) {
              sum += this.z[p - nx]!;
              cnt++;
            }
            if (j < ny - 1) {
              sum += this.z[p + nx]!;
              cnt++;
            }
            next[p] = this.z[p]! + this.couple * (sum / cnt - this.z[p]!);
          }
        this.z.set(next);
      }
      this.step++;
    }
  }

  /**
   * Heights between the previous and the current step (`fraction` 0..1),
   * faded to exactly flat by the end of the move. `u` is the exact move phase.
   */
  heights(fraction: number, u: number, out: Float32Array) {
    const fade = 1 - smoothstep(FORCE_END, 1, u);
    for (let p = 0; p < this.n; p++) out[p] = (this.zPrev[p]! + (this.z[p]! - this.zPrev[p]!) * fraction) * fade;
  }
}

/** Whether a move's motion deforms the surface at all. */
export const movesSurface = (m: Move) => m.motion.strength > 0 && m.motion.kind !== 'sway' && m.motion.kind !== 'fly' && m.motion.kind !== 'none';

/** Gives the surface state at any time of a plan. */
export class SurfaceSimulator {
  readonly grid: SurfaceGrid;
  private current?: MoveSimulation;

  constructor(private readonly plan: ScenePlan) {
    this.grid = gridFor(plan);
  }

  private flat(): SurfaceState {
    return { ...this.grid, z: new Float32Array((this.grid.cols + 1) * (this.grid.rows + 1)) };
  }

  stateAt(t: number): SurfaceState {
    const move = this.plan.moves.find((m) => t > m.start && t < m.end);
    if (!move || !movesSurface(move)) return this.flat();
    const exact = (t - move.start) * SIM_RATE;
    const target = Math.floor(exact) + 1; // the fixed step just after t
    // Playing forward reuses the running simulation; going back restarts the move from rest.
    if (!this.current || this.current.move !== move || this.current.currentStep > target) {
      this.current = new MoveSimulation(move, this.grid, this.plan.surface.stiffness, this.plan.surface.damping);
    }
    this.current.advanceTo(target);
    const out = this.flat();
    this.current.heights(exact - (target - 1), (t - move.start) / (move.end - move.start), out.z);
    return out;
  }
}

/** Height of the surface at world position (x, y), bilinearly interpolated. */
export function heightAt(state: SurfaceState, x: number, y: number): number {
  const fx = ((x + state.width / 2) / state.width) * state.cols;
  const fy = ((state.height / 2 - y) / state.height) * state.rows;
  const i = Math.min(state.cols - 1, Math.max(0, Math.floor(fx)));
  const j = Math.min(state.rows - 1, Math.max(0, Math.floor(fy)));
  const tx = Math.min(1, Math.max(0, fx - i));
  const ty = Math.min(1, Math.max(0, fy - j));
  const nx = state.cols + 1;
  const z00 = state.z[j * nx + i]!;
  const z10 = state.z[j * nx + i + 1]!;
  const z01 = state.z[(j + 1) * nx + i]!;
  const z11 = state.z[(j + 1) * nx + i + 1]!;
  return (z00 * (1 - tx) + z10 * tx) * (1 - ty) + (z01 * (1 - tx) + z11 * tx) * ty;
}
