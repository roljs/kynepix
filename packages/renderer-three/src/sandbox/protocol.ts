// Messages between the app and the template runtime in its sandbox
// (specs/template-runtime). Only plain data and pictures cross.

/** The version of the template API the runtime provides. */
export const API_VERSION = '1.1';

/** Seconds of a step of a template's simulation: always the same, so a video looks the same at any frame rate. */
export const STEP = 1 / 60;

export interface PhotoPlace {
  rect: { x: number; y: number; width: number; height: number };
  crop: { x: number; y: number; width: number; height: number };
}

export type HostMessage =
  | {
      type: 'init';
      scene: string;
      width: number;
      height: number;
      fov: number;
      quality: 'high' | 'medium' | 'low';
      params: Record<string, number | string | boolean>;
      seed: number;
      background: string;
      forceWebGL: boolean;
      /** The package's own files (assets/…), copies of their bytes. */
      assets: Record<string, ArrayBuffer>;
    }
  | MoveRequest
  | FrameRequest;

export interface MoveRequest {
  type: 'move';
  index: number;
  from: PhotoPlace;
  to: PhotoPlace;
  fromImage: ImageBitmap;
  toImage: ImageBitmap;
  duration: number;
  seed: number;
}

export interface FrameRequest {
  type: 'frame';
  id: number;
  index: number;
  /** Seconds into the move. */
  t: number;
  level: number;
  beat: number;
}

export type WorkerMessage =
  | { type: 'ready'; backend: 'webgpu' | 'webgl2'; namespace: string }
  | { type: 'frame'; id: number; bitmap: ImageBitmap }
  | { type: 'error'; id?: number; message: string };
