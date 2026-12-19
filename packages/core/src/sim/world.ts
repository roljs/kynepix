// The world state at any time: what the renderer draws (design Decision 2).
import type { ScenePlan } from '../plan/types';
import { CameraTrack, type CameraPose } from './camera';
import { SurfaceSimulator, type SurfaceState } from './surface';

export interface WorldState {
  t: number;
  camera: CameraPose;
  surface: SurfaceState;
}

/** Samples a scene plan at any time. Deterministic: the same plan and time always give the same state. */
export class WorldSimulator {
  private readonly camera: CameraTrack;
  private readonly surface: SurfaceSimulator;

  constructor(readonly plan: ScenePlan) {
    this.camera = new CameraTrack(plan);
    this.surface = new SurfaceSimulator(plan);
  }

  stateAt(t: number): WorldState {
    const clamped = Math.min(this.plan.duration, Math.max(0, t));
    return { t: clamped, camera: this.camera.poseAt(clamped), surface: this.surface.stateAt(clamped) };
  }
}
