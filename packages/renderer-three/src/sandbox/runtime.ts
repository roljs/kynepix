// The template runtime (specs/template-runtime), version 1 of the template
// API. Runs in a worker inside a sandboxed frame with no origin, no network
// and no storage; the template's code is added after it in the same script.
// It draws each frame the app asks for on its own canvas and hands it back.
//
// Bundled on its own, with Three.js, by sandbox-plugin.mjs: nothing here may
// be shared with the app at run time.
import * as TSL from 'three/tsl';
import * as THREE from 'three/webgpu';
import { loadModel, type Model } from './models';
import { API_VERSION, STEP, type FrameRequest, type HostMessage, type MoveRequest, type WorkerMessage } from './protocol';

/** What a template's code registers: how it draws the moves of a scene. */
export interface SceneDefinition {
  setup?(ctx: SceneContext): void | Promise<void>;
  enter?(ctx: SceneContext, move: MoveInfo): void | Promise<void>;
  update?(ctx: SceneContext, frame: FrameInfo): void;
  render(ctx: SceneContext, frame: FrameInfo): void;
  leave?(ctx: SceneContext, move: MoveInfo): void;
  dispose?(ctx: SceneContext): void;
}

export interface PhotoInfo {
  texture: THREE.Texture;
  width: number;
  height: number;
  rect: { x: number; y: number; width: number; height: number };
  crop: { x: number; y: number; width: number; height: number };
}

export interface MoveInfo {
  index: number;
  from: PhotoInfo;
  to: PhotoInfo;
  duration: number;
  seed: number;
  random: () => number;
}

export interface FrameInfo {
  move: MoveInfo;
  /** Seconds into the move. */
  t: number;
  /** How far through the move, 0 to 1. */
  u: number;
  dt: number;
  music: { level: number; beat: number };
}

export interface SceneContext {
  THREE: typeof THREE;
  TSL: typeof TSL;
  renderer: THREE.WebGPURenderer;
  /** A camera that sees the photos at rest exactly as the app shows them. */
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  aspect: number;
  quality: 'high' | 'medium' | 'low';
  params: Record<string, number | string | boolean>;
  background: THREE.Color;
  /** The same numbers every time for the same video. */
  random: () => number;
  seed: number;
  backend: 'webgpu' | 'webgl2';
  /** A file of the package, such as "assets/clouds.png", as bytes; undefined if there is none. */
  asset(path: string): ArrayBuffer | undefined;
  /** A picture of the package as a texture (sRGB, not flipped). */
  texture(path: string): Promise<THREE.Texture>;
  /** A 3D model of the package (glTF 2.0: .glb or .gltf). Since API 1.1. */
  model(path: string): Promise<Model>;
}

/** A small seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const scenes = new Map<string, SceneDefinition>();
let namespace = '';
const kit = Object.freeze({
  api: API_VERSION,
  THREE,
  TSL,
  /** Registers how a scene draws, under the name the template's layout gives after the slash. */
  scene(name: string, definition: SceneDefinition) {
    if (typeof name !== 'string' || typeof definition?.render !== 'function') throw new TypeError('kit.scene(name, { render(ctx, frame) { … } })');
    scenes.set(name, definition);
  },
  seeded,
});

// What the video looks like must not depend on when or where it is made.
let clock = 0;
Math.random = seeded(1);
const fixedNow = () => clock * 1000;
performance.now = fixedNow;
Date.now = () => 1_767_225_600_000 + fixedNow();

let port: MessagePort | undefined;
let ctx: SceneContext | undefined;
let scene: SceneDefinition | undefined;
let current: { info: MoveInfo; request: MoveRequest; steps: number; t: number } | undefined;
let pending: MoveRequest | undefined;
/** Whether the app has told of a move since the last was begun. */
let fresh = false;

const post = (message: WorkerMessage, transfer: Transferable[] = []) => port!.postMessage(message, transfer);

function texture(image: ImageBitmap): THREE.Texture {
  const t = new THREE.Texture(image as unknown as HTMLImageElement);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

function closeImages(request: MoveRequest) {
  request.fromImage.close();
  request.toImage.close();
}

async function enter(request: MoveRequest) {
  if (current) {
    scene!.leave?.(ctx!, current.info);
    current.info.from.texture.dispose();
    current.info.to.texture.dispose();
    if (current.request !== request) closeImages(current.request);
  }
  const photo = (p: MoveRequest['from'], image: ImageBitmap): PhotoInfo => ({ texture: texture(image), width: image.width, height: image.height, rect: p.rect, crop: p.crop });
  const info: MoveInfo = { index: request.index, from: photo(request.from, request.fromImage), to: photo(request.to, request.toImage), duration: request.duration, seed: request.seed, random: seeded(request.seed) };
  clock = 0;
  Math.random = seeded(request.seed);
  current = { info, request, steps: 0, t: 0 };
  await scene!.enter?.(ctx!, info);
}

async function frame(request: FrameRequest) {
  // A jump back, or to another move, starts the move again: what it shows may depend on all that came before.
  if (pending && (fresh || !current || request.t < current.t)) {
    fresh = false;
    await enter(pending);
  }
  if (!current || current.info.index !== request.index) throw new Error(`frame of move ${request.index} asked for before the move`);
  const { info } = current;
  const music = { level: request.level, beat: request.beat };
  const target = Math.floor(request.t / STEP + 1e-6);
  while (current.steps < target) {
    current.steps++;
    clock = current.steps * STEP;
    scene!.update?.(ctx!, { move: info, t: clock, u: Math.min(1, clock / info.duration), dt: STEP, music });
  }
  clock = request.t;
  current.t = request.t;
  scene!.render(ctx!, { move: info, t: request.t, u: Math.min(1, request.t / info.duration), dt: STEP, music });
  const canvas = ctx!.renderer.domElement as unknown as OffscreenCanvas;
  // WebGPU draws when its work is submitted; wait for it, so the picture handed back is complete.
  const device = (ctx!.renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device;
  if (device) await device.queue.onSubmittedWorkDone();
  const bitmap = canvas.transferToImageBitmap();
  post({ type: 'frame', id: request.id, bitmap }, [bitmap]);
}

async function init(message: Extract<HostMessage, { type: 'init' }>) {
  const [ns, name] = message.scene.split('/') as [string, string];
  namespace = ns;
  const register = (self as unknown as { __kynepixTemplate?: (k: typeof kit) => unknown }).__kynepixTemplate;
  if (typeof register !== 'function') throw new Error('the template has no `export default` function');
  await register(kit);
  scene = scenes.get(name);
  if (!scene) throw new Error(`the template's code registers no scene "${name}" (it registers ${[...scenes.keys()].map((s) => `"${s}"`).join(', ') || 'none'})`);
  const canvas = new OffscreenCanvas(message.width, message.height);
  const renderer = new THREE.WebGPURenderer({ canvas: canvas as unknown as HTMLCanvasElement, antialias: true, forceWebGL: message.forceWebGL });
  await renderer.init();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(1);
  renderer.setSize(message.width, message.height, false);
  const aspect = message.width / message.height;
  const camera = new THREE.PerspectiveCamera(message.fov, aspect, 0.01, 1000);
  camera.position.set(0, 0, 1 / Math.tan((message.fov * Math.PI) / 360));
  camera.lookAt(0, 0, 0);
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  ctx = Object.seal({
    THREE,
    TSL,
    renderer,
    camera,
    width: message.width,
    height: message.height,
    aspect,
    quality: message.quality,
    params: Object.freeze({ ...message.params }),
    background: new THREE.Color(message.background),
    random: seeded(message.seed),
    seed: message.seed,
    backend,
    asset: (path: string) => message.assets[path]?.slice(0),
    async texture(path: string) {
      const bytes = message.assets[path];
      if (!bytes) throw new Error(`the package has no file "${path}"`);
      return texture(await createImageBitmap(new Blob([bytes])));
    },
    model: (path: string) => loadModel(path, (p) => message.assets[p]),
  });
  Math.random = seeded(message.seed);
  await scene.setup?.(ctx);
  post({ type: 'ready', backend, namespace });
}

self.addEventListener('message', (e: MessageEvent) => {
  if (port || !(e.data?.port instanceof MessagePort)) return;
  port = e.data.port as MessagePort;
  // One message at a time, in order: every frame depends on the ones before.
  let queue = Promise.resolve();
  port.onmessage = ({ data }: MessageEvent<HostMessage>) => {
    queue = queue.then(async () => {
      try {
        if (data.type === 'init') await init(data);
        else if (data.type === 'move') {
          // Images of a move that was never begun are not needed any more.
          if (pending && fresh) closeImages(pending);
          pending = data;
          fresh = true;
        }
        else if (data.type === 'frame') await frame(data);
      } catch (err) {
        post({ type: 'error', id: data.type === 'frame' ? data.id : undefined, message: err instanceof Error ? `${err.name}: ${err.message}` : String(err) });
      }
    });
  };
});
