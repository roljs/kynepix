// Rendering test harness. Builds a real Collage Plane plan with synthetic,
// numbered photos and exposes hooks on `window.harness` for Playwright.
import { generatePlan, validateTemplate, WorldSimulator, type AspectRatio, type ScenePlan } from '@kynepix/core';
import collagePlane from '@kynepix/templates/collage-plane.json';
import { GraphicsUnavailableError, KynepixRenderer, PreviewPlayer, RENDERER_INFO, type PhotoImage } from '../src/index';

const SHAPES: Array<[number, number]> = [
  [600, 400],
  [400, 600],
  [640, 480],
  [640, 360],
  [500, 500],
];

/** A photo-like card: coloured gradient, a white frame, an up-arrow and its number. */
function card(i: number, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, `hsl(${(i * 47) % 360} 65% 55%)`);
  grad.addColorStop(1, `hsl(${(i * 47 + 140) % 360} 65% 32%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'white';
  g.lineWidth = Math.max(4, w / 60);
  g.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
  g.fillStyle = 'white';
  g.beginPath();
  g.moveTo(w / 2, h * 0.12);
  g.lineTo(w * 0.42, h * 0.28);
  g.lineTo(w * 0.58, h * 0.28);
  g.fill();
  g.font = `bold ${Math.round(h * 0.3)}px sans-serif`;
  g.textAlign = 'center';
  g.fillText(String(i + 1), w / 2, h * 0.7);
  return c;
}

interface InitOptions {
  photos?: number;
  seed?: number;
  aspect?: AspectRatio;
  width?: number;
  height?: number;
  forceWebGL?: boolean;
  breakGraphics?: boolean;
  /** Seconds of generated click-track music (120 BPM) to attach; the video follows its length. */
  musicSeconds?: number;
}

/** A 16-bit mono WAV click track at 120 BPM. */
function clickWav(seconds: number): Blob {
  const rate = 22050;
  const n = Math.round(seconds * rate);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const k = i % (rate / 2);
    const s = k < 600 ? Math.exp(-k / 90) * Math.sin((2 * Math.PI * 1000 * k) / rate) * 0.6 : 0;
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

let renderer: KynepixRenderer | undefined;
let sim: WorldSimulator | undefined;
let plan: ScenePlan | undefined;
let player: PreviewPlayer | undefined;
let audio: HTMLAudioElement | undefined;

async function init(opts: InitOptions = {}) {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const width = opts.width ?? 640;
  const height = opts.height ?? 360;
  canvas.width = width;
  canvas.height = height;
  if (opts.breakGraphics) {
    // Simulate a device without WebGPU or WebGL.
    Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true });
    HTMLCanvasElement.prototype.getContext = () => null;
  }
  const v = validateTemplate(collagePlane);
  if (!v.ok) throw new Error('invalid template');
  const n = opts.photos ?? 12;
  const photos = Array.from({ length: n }, (_, i) => {
    const [w, h] = SHAPES[i % SHAPES.length]!;
    return { id: `p${i + 1}`, width: w, height: h };
  });
  let music;
  audio?.pause();
  audio = undefined;
  if (opts.musicSeconds) {
    audio = new Audio(URL.createObjectURL(clickWav(opts.musicSeconds)));
    await new Promise((res, rej) => {
      audio!.onloadedmetadata = res;
      audio!.onerror = rej;
    });
    const beats = Array.from({ length: Math.floor(opts.musicSeconds * 2) }, (_, i) => i * 0.5);
    music = { duration: audio.duration, beats, beatReliable: true, energy: [], energyRate: 10 };
  }
  const r = generatePlan(v.template, { photos, seed: opts.seed ?? 7, aspect: opts.aspect ?? '16:9', length: 60, music });
  if (!r.ok) throw new Error('timing warning');
  plan = r.plan;
  sim = new WorldSimulator(plan);
  try {
    renderer?.dispose();
    renderer = await KynepixRenderer.create({ canvas, width, height, forceWebGL: opts.forceWebGL });
  } catch (err) {
    if (err instanceof GraphicsUnavailableError) return { ok: false as const, error: err.message };
    throw err;
  }
  const images = new Map<string, PhotoImage>(photos.map((p, i) => [p.id, card(i, p.width, p.height)]));
  renderer.setPlan(plan, images);
  player?.dispose();
  const frames: number[] = [];
  player = new PreviewPlayer(renderer, sim, { audio, onFrame: (t) => frames.push(t) });
  (window.harness as { frames?: number[] }).frames = frames;
  return { ok: true as const, backend: renderer.backend, plan };
}

const preview = {
  play: () => player!.play(),
  pause: () => player!.pause(),
  seek: (t: number) => player!.seek(t),
  restart: () => player!.restart(),
  setRenderDelay: (ms: number) => {
    player!.renderDelayMs = ms;
  },
  status: () => ({
    time: player!.time,
    playing: player!.isPlaying,
    duration: player!.duration,
    audioTime: audio?.currentTime ?? null,
    stats: { ...player!.stats },
    lastFrame: (window.harness as { frames?: number[] }).frames?.at(-1) ?? null,
  }),
};

async function renderAt(t: number) {
  if (!renderer || !sim) throw new Error('init first');
  const state = sim.stateAt(t);
  await renderer.render(state);
  // Read pixels in the same task as the render: WebGL clears the drawing buffer once it is shown.
  return { t: state.t, camera: state.camera, coverage: coverage(), centreIsPhoto: centreIsPhoto() };
}

/** Fraction of pixels that are not the background colour. */
function coverage(): number {
  const src = document.getElementById('view') as HTMLCanvasElement;
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i]! + data[i + 1]! + data[i + 2]! > 80) lit++;
  return lit / (data.length / 4);
}

/** Whether a small block at the centre of the frame is all photo (no background). */
function centreIsPhoto(): boolean {
  const src = document.getElementById('view') as HTMLCanvasElement;
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const { data } = ctx.getImageData(Math.floor(src.width / 2) - 4, Math.floor(src.height / 2) - 4, 8, 8);
  for (let i = 0; i < data.length; i += 4) if (data[i]! + data[i + 1]! + data[i + 2]! < 60) return false;
  return true;
}

declare global {
  interface Window {
    harness: {
      ready: boolean;
      info: typeof RENDERER_INFO;
      init: typeof init;
      renderAt: typeof renderAt;
      coverage: typeof coverage;
      plan: () => ScenePlan | undefined;
      preview: typeof preview;
    };
  }
}

window.harness = { ready: true, info: RENDERER_INFO, init, renderAt, coverage, plan: () => plan, preview };
