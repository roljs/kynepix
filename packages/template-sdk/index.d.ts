// The Kynepix template API, version 1.1 (specs/template-runtime).
//
// A template's code is one JavaScript file, code/template.js, whose default
// export is called once with the kit. It registers scenes with kit.scene;
// a scene draws every move of the video from one photo to the next. The app
// shows the photos at rest itself. The code runs in a sandbox: no imports,
// no network, no storage, no DOM. Three.js comes from the kit.
import type * as THREE from 'three/webgpu';
import type * as TSL from 'three/tsl';

/** What the default export of code/template.js receives. */
export interface Kit {
  /** The template API version this app provides, such as "1.1". */
  readonly api: string;
  /** Three.js (the WebGPU build, which also draws with WebGL 2). */
  readonly THREE: typeof THREE;
  /** Three.js Shading Language: shaders as nodes, for WebGPU and WebGL 2 alike. */
  readonly TSL: typeof TSL;
  /** Registers a scene by the name the template's layout gives after the slash. */
  scene(name: string, definition: SceneDefinition): void;
  /** A seeded random number generator, 0 <= n < 1. */
  seeded(seed: number): () => number;
}

/** How a scene draws. Only render is required. `this` is the definition object, for keeping state. */
export interface SceneDefinition {
  /** Once, before the first move: make meshes, materials, render targets. May be async. */
  setup?(ctx: SceneContext): void | Promise<void>;
  /** Before the first frame of a move, and again whenever the app jumps back in it. May be async. */
  enter?(ctx: SceneContext, move: MoveInfo): void | Promise<void>;
  /** Advances a simulation by one fixed step of 1/60 s. Called for every step up to the frame, in order, also when frames are skipped. */
  update?(ctx: SceneContext, frame: FrameInfo): void;
  /** Draws one frame with ctx.renderer. Must not change state: the same frame twice gives the same picture. */
  render(ctx: SceneContext, frame: FrameInfo): void;
  /** After the last frame of a move: let go of what the move needed. */
  leave?(ctx: SceneContext, move: MoveInfo): void;
  dispose?(ctx: SceneContext): void;
}

export interface SceneContext {
  THREE: typeof THREE;
  TSL: typeof TSL;
  /** Draws to the video frame. Its size is the video's. */
  renderer: THREE.WebGPURenderer;
  /**
   * Sees the photos at rest exactly as the app shows them: looking down -z at
   * the plane z = 0, which it sees 2 units high and 2 * aspect units wide.
   */
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  /** width / height */
  aspect: number;
  /** Draw less at lower quality: phones and quick previews use "medium" or "low". */
  quality: 'high' | 'medium' | 'low';
  /** The template's layout.params, after the user's settings. */
  params: Readonly<Record<string, number | string | boolean>>;
  /** The colour around photos at rest. */
  background: THREE.Color;
  /** Seeded: the same video gives the same numbers. Math.random is seeded as well. */
  random: () => number;
  seed: number;
  /** What draws: WebGL 2 in most sandboxes. TSL works with both. */
  backend: 'webgpu' | 'webgl2';
  /** A file of the package, such as "assets/data.json", as bytes; undefined if there is none. */
  asset(path: string): ArrayBuffer | undefined;
  /** A picture of the package (PNG, JPEG, WebP) as a texture: sRGB, not flipped. */
  texture(path: string): Promise<THREE.Texture>;
  /**
   * A 3D model of the package: glTF 2.0, as one .glb, or a .gltf with its files
   * beside it. Its materials are node materials. Load it in setup. Not with
   * Draco, Meshopt or KTX2 compression. Since API 1.1: put "api": "1.1" in the manifest.
   */
  model(path: string): Promise<Model>;
}

export interface Model {
  /** Add it to your scene; find parts with getObjectByName. */
  scene: THREE.Group;
  /** For a THREE.AnimationMixer: call mixer.setTime(frame.t) in render. */
  animations: THREE.AnimationClip[];
}

export interface PhotoInfo {
  /** sRGB, not flipped: image row 0 is the top, at texture v = 0. */
  texture: THREE.Texture;
  /** Size of the image in pixels. */
  width: number;
  height: number;
  /** Where the photo is at rest on the plane z = 0 seen by ctx.camera: its centre and size. */
  rect: { x: number; y: number; width: number; height: number };
  /** The part of the image shown at rest, from 0 to 1, top left first. */
  crop: { x: number; y: number; width: number; height: number };
}

export interface MoveInfo {
  index: number;
  /** The photo at rest when the move begins, and the one when it ends. */
  from: PhotoInfo;
  to: PhotoInfo;
  /** Seconds. */
  duration: number;
  /** Different for every move; the same for the same video. */
  seed: number;
  /** Seeded with the move's seed. */
  random: () => number;
}

export interface FrameInfo {
  move: MoveInfo;
  /** Seconds since the move began. */
  t: number;
  /** How far through the move: 0 at the start, 1 at the end. */
  u: number;
  /** Seconds of a step: 1/60. */
  dt: number;
  /** With music: how loud it is now (0..1), and how strong the beat is (0..1). Otherwise 0. */
  music: { level: number; beat: number };
}

/** The type of the default export of code/template.js. */
export type Register = (kit: Kit) => void | Promise<void>;
