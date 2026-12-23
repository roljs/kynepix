// Rendering test harness. Builds a real Collage Plane plan with synthetic,
// numbered photos and exposes hooks on `window.harness` for Playwright.
import { centreCrop, generatePlan, validateTemplate, WorldSimulator, type AspectRatio, type Reaction, type ScenePlan, type SettingValues } from '@kynepix/core';
import assemblyPoint from '@kynepix/templates/assembly-point.json';
import collagePlane from '@kynepix/templates/collage-plane.json';
import endlessStairs from '@kynepix/templates/endless-stairs.json';
import flock from '@kynepix/templates/flock.json';
import infiniteZoom from '@kynepix/templates/infinite-zoom.json';
import kineticMosaic from '@kynepix/templates/kinetic-mosaic.json';
import mobile from '@kynepix/templates/mobile.json';
import pointCloud from '@kynepix/templates/point-cloud.json';
import shapeshifter from '@kynepix/templates/shapeshifter.json';
import { ALL_FORMATS, AudioBufferSink, BufferSource, BufferTarget, CanvasSink, VideoSampleSink, Input } from 'mediabunny';
import { exportVideo, GraphicsUnavailableError, heldPhotoSide, KynepixRenderer, PreviewPlayer, provideTemplateCode, RENDERER_INFO, TEMPLATE_LIMITS, type PhotoImage } from '../src/index';

const TEMPLATES = { 'collage-plane': collagePlane, 'kinetic-mosaic': kineticMosaic, 'assembly-point': assemblyPoint, mobile, 'endless-stairs': endlessStairs, 'infinite-zoom': infiniteZoom, flock, shapeshifter, 'point-cloud': pointCloud };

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

function greyCard(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#777';
  g.fillRect(0, 0, w, h);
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
  /** Video length in seconds without music (default 60). */
  length?: number;
  template?: keyof typeof TEMPLATES;
  settings?: SettingValues;
  quality?: 'high' | 'medium' | 'low';
  /** Real pictures, by address, used in turn instead of numbered cards. */
  pictures?: string[];
  /** With music: how photos react to it. */
  reaction?: Reaction;
  /** Plain grey photos instead of numbered cards. */
  blank?: boolean;
  /** A template from a package, with its code: used instead of `template`. */
  pkg?: { template: unknown; code?: string; files?: Record<string, number[]> };
  /** Milliseconds a template's code may take for a frame. */
  frameLimitMs?: number;
}

/** Failures of a template's code, as the renderer reported them. */
const failures: string[] = [];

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
let musicBlob: Blob | undefined;
let images = new Map<string, PhotoImage>();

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
  const v = validateTemplate(opts.pkg?.template ?? TEMPLATES[opts.template ?? 'collage-plane']);
  failures.length = 0;
  TEMPLATE_LIMITS.frame = opts.frameLimitMs ?? 8000;
  if (v.ok && v.template.layout.kind === 'scene') provideTemplateCode(v.template.layout.scene.split('/')[0]!, opts.pkg?.code, Object.fromEntries(Object.entries(opts.pkg?.files ?? {}).map(([p, b]) => [p, Uint8Array.from(b)])));
  if (!v.ok) throw new Error('invalid template');
  const n = opts.photos ?? 12;
  const pictures = opts.pictures && (await Promise.all(opts.pictures.map(async (url) => createImageBitmap(await (await fetch(url)).blob()))));
  const shapes = pictures?.map((b) => [b.width, b.height] as const) ?? SHAPES;
  const photos = Array.from({ length: n }, (_, i) => {
    const [w, h] = shapes[i % shapes.length]!;
    return { id: `p${i + 1}`, width: w, height: h };
  });
  let music;
  audio?.pause();
  audio = undefined;
  if (opts.musicSeconds) {
    musicBlob = clickWav(opts.musicSeconds);
    audio = new Audio(URL.createObjectURL(musicBlob));
    await new Promise((res, rej) => {
      audio!.onloadedmetadata = res;
      audio!.onerror = rej;
    });
    const beats = Array.from({ length: Math.floor(opts.musicSeconds * 2) }, (_, i) => i * 0.5);
    const ranges = Array.from({ length: 6 }, (_, r) => Array.from({ length: Math.ceil(opts.musicSeconds! * 12.5) }, (_, i) => 0.5 + 0.5 * Math.sin(i * (0.5 + r * 0.37))));
    music = { duration: audio.duration, beats, beatReliable: true, energy: [], energyRate: 10, levels: { rate: 12.5, ranges } };
  }
  const r = generatePlan(v.template, { photos, seed: opts.seed ?? 7, aspect: opts.aspect ?? '16:9', length: opts.length ?? 60, music, reaction: opts.reaction, quality: opts.quality }, opts.settings);
  if (!r.ok) throw new Error('timing warning');
  plan = r.plan;
  sim = new WorldSimulator(plan);
  try {
    renderer?.dispose();
    renderer = await KynepixRenderer.create({ canvas, width, height, forceWebGL: opts.forceWebGL, onTemplateFailure: (e) => failures.push(e.message) });
  } catch (err) {
    if (err instanceof GraphicsUnavailableError) return { ok: false as const, error: err.message };
    throw err;
  }
  images = new Map<string, PhotoImage>(photos.map((p, i) => [p.id, opts.blank ? greyCard(p.width, p.height) : card(i, p.width, p.height)]));
  if (pictures) images = new Map(photos.map((p, i) => [p.id, pictures[i % pictures.length]!]));
  renderer.setPlan(plan, images);
  player?.dispose();
  const frames: number[] = [];
  player = new PreviewPlayer(renderer, sim, { audio, onFrame: (t) => frames.push(t) });
  (window.harness as { frames?: number[] }).frames = frames;
  return { ok: true as const, backend: renderer.backend, plan };
}

/** Changes the settings of a template's code as the studio does: a new plan for the same renderer, and a new player. */
function changeParams(params: Record<string, number | string | boolean>) {
  plan = { ...plan!, scene: { ...plan!.scene!, params } };
  sim = new WorldSimulator(plan);
  player!.dispose();
  renderer!.setPlan(plan, images);
  player = new PreviewPlayer(renderer!, sim);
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

/** The frame as RGBA bytes. */
function pixels(): Uint8ClampedArray {
  const src = document.getElementById('view') as HTMLCanvasElement;
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  return ctx.getImageData(0, 0, copy.width, copy.height).data;
}

/** Fraction of pixels that are not the background colour. */
function coverage(): number {
  const data = pixels();
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i]! + data[i + 1]! + data[i + 2]! > 80) lit++;
  return lit / (data.length / 4);
}

/** Fraction of the frame covered by the photo held at time t when it reaches the frame's edges in one direction, alone. */
function heldCoverage(t: number): number {
  const visit = plan!.visits.find((v) => t >= v.holdStart && t <= v.holdEnd)!;
  const photo = plan!.photos.find((p) => p.photoId === visit.photoId)!;
  const [a, b] = plan!.aspect.split(':').map(Number) as [number, number];
  const ratio = photo.width / photo.height / (a / b);
  return Math.min(ratio, 1 / ratio);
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

const bytesToBase64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

interface ExportOptions {
  width: number;
  height: number;
  fps: number;
  /** Export only the first `seconds` of the video (keeps 4K tests short). */
  seconds?: number;
  audio?: boolean;
  frameDelayMs?: number;
  /** Times at which to compare the exported frame with a preview render of the same time. */
  compareAt?: number[];
}

/** Exports the current plan and reads the file back: metadata, audio onsets and frame comparisons. */
async function exportClip(o: ExportOptions) {
  if (!plan || !sim) throw new Error('init first');
  const canvas = document.createElement('canvas');
  canvas.width = o.width;
  canvas.height = o.height;
  const r = await KynepixRenderer.create({ canvas, width: o.width, height: o.height, forceWebGL: true });
  r.setPlan(plan, images);
  const clipPlan = o.seconds ? { ...plan, duration: o.seconds } : plan;
  const clipSim = { plan: clipPlan, stateAt: (t: number) => sim!.stateAt(t) } as WorldSimulator;
  let audioBuffer: AudioBuffer | undefined;
  if (o.audio && musicBlob) {
    const ctx = new OfflineAudioContext(2, 48000, 48000);
    audioBuffer = await ctx.decodeAudioData(await musicBlob.arrayBuffer());
  }
  const target = new BufferTarget();
  const progress: number[] = [];
  const t0 = performance.now();
  const result = await exportVideo({
    renderer: r,
    sim: clipSim,
    width: o.width,
    height: o.height,
    frameRate: o.fps,
    audio: audioBuffer,
    target,
    frameDelayMs: o.frameDelayMs,
    onProgress: (p) => progress.push(p.fraction),
  });
  const exportMs = performance.now() - t0;
  const bytes = new Uint8Array(target.buffer!);

  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  const vtrack = (await input.getPrimaryVideoTrack())!;
  const stats = await vtrack.computePacketStats();
  const atrack = await input.getPrimaryAudioTrack();
  const onsets: number[] = [];
  let audioCodec: string | null = null;
  const audioDebug = { buffers: 0, peak: 0, decodable: false };
  if (atrack) {
    audioCodec = atrack.codec;
    // Click onsets: where the level jumps after a quiet stretch.
    audioDebug.decodable = await atrack.canDecode();
    const sink = new AudioBufferSink(atrack);
    let quiet = Infinity;
    for await (const { buffer, timestamp } of sink.buffers()) {
      const d = buffer.getChannelData(0);
      audioDebug.buffers++;
      for (const x of d) audioDebug.peak = Math.max(audioDebug.peak, Math.abs(x));
      for (let i = 0; i < d.length; i++) {
        const v = Math.abs(d[i]!);
        // A click starts where the level passes 0.2 after at least 0.2 s without passing it.
        if (v > 0.2) {
          if (quiet > buffer.sampleRate * 0.2) onsets.push(timestamp + i / buffer.sampleRate);
          quiet = 0;
        } else quiet++;
      }
    }
  }
  // Compare exported frames with the preview drawn at the same times.
  const frameDiffs: number[] = [];
  if (o.compareAt?.length) {
    const sink = new CanvasSink(vtrack, { poolSize: 1 });
    for (const t of o.compareAt) {
      const frame = await sink.getCanvas(t + 0.25 / o.fps);
      await r.render(sim.stateAt(Math.round(t * o.fps) / o.fps));
      frameDiffs.push(meanDifference(r.canvas as HTMLCanvasElement, frame!.canvas as HTMLCanvasElement));
    }
  }
  r.dispose();
  return {
    result,
    exportMs,
    progress: { count: progress.length, last: progress.at(-1) ?? 0 },
    width: vtrack.displayWidth,
    height: vtrack.displayHeight,
    packets: stats.packetCount,
    fps: stats.averagePacketRate,
    duration: await input.computeDuration(),
    videoCodec: vtrack.codec,
    audioCodec,
    onsets,
    audioDebug,
    frameDiffs,
    base64: bytes.length < 40e6 ? bytesToBase64(bytes) : null,
  };
}

/** Mean absolute difference per channel (0..255) between two same-size canvases. */
function meanDifference(a: HTMLCanvasElement, b: HTMLCanvasElement): number {
  const read = (c: HTMLCanvasElement) => {
    const copy = document.createElement('canvas');
    copy.width = a.width;
    copy.height = a.height;
    const ctx = copy.getContext('2d')!;
    ctx.drawImage(c, 0, 0, a.width, a.height);
    return ctx.getImageData(0, 0, a.width, a.height).data;
  };
  const x = read(a);
  const y = read(b);
  let sum = 0;
  for (let i = 0; i < x.length; i += 4) sum += Math.abs(x[i]! - y[i]!) + Math.abs(x[i + 1]! - y[i + 1]!) + Math.abs(x[i + 2]! - y[i + 2]!);
  return sum / ((x.length / 4) * 3);
}

/**
 * Centre-crop check: photo p1 becomes a 3:2 image with coloured bands shown in
 * a square slot. Red and blue bands sit in the parts that must be cropped away,
 * yellow bands just inside them.
 */
async function cropCheck() {
  if (!plan || !renderer || !sim) throw new Error('init first');
  const img = document.createElement('canvas');
  img.width = 600;
  img.height = 400;
  const g = img.getContext('2d')!;
  const band = (x: number, w: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x, 0, w, 400);
  };
  band(0, 100, '#ff0000');
  band(100, 12, '#ffff00');
  band(112, 376, '#00c000');
  band(488, 12, '#ffff00');
  band(500, 100, '#0000ff');
  const side = Math.min(plan.photos[0]!.width, plan.photos[0]!.height);
  const cropped: ScenePlan = {
    ...plan,
    photos: plan.photos.map((p, i) => (i === 0 ? { ...p, width: side, height: side, crop: centreCrop(600, 400, 1) } : p)),
  };
  const local = new Map(images);
  local.set(plan.photos[0]!.photoId, img);
  renderer.setPlan(cropped, local);
  const visit = plan.visits.find((v) => v.photoId === plan!.photos[0]!.photoId)!;
  await renderer.render(new WorldSimulator(cropped).stateAt((visit.holdStart + visit.holdEnd) / 2));
  const src = renderer.canvas as HTMLCanvasElement;
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const row = Math.floor(src.height / 2);
  const { data } = ctx.getImageData(0, row, src.width, 1);
  const px = (x: number) => [data[x * 4]!, data[x * 4 + 1]!, data[x * 4 + 2]!] as const;
  const isBackground = ([r, g2, b]: readonly number[]) => r! + g2! + b! < 60;
  const kind = ([r, g2, b]: readonly number[]) =>
    r! > 120 && g2! > 120 && b! < 90 ? 'yellow' : r! > 120 && g2! < 80 && b! < 80 ? 'red' : b! > 120 && r! < 80 && g2! < 80 ? 'blue' : g2! > 80 && r! < 80 ? 'green' : 'other';
  const mid = Math.floor(src.width / 2);
  let left = mid;
  while (left > 0 && !isBackground(px(left - 1))) left--;
  let right = mid;
  while (right < src.width - 1 && !isBackground(px(right + 1))) right++;
  const kinds = Array.from({ length: right - left + 1 }, (_, i) => kind(px(left + i)));
  const run = (from: number, step: number) => {
    let n = 0;
    for (let i = from; i >= 0 && i < kinds.length && kinds[i] !== 'green'; i += step) if (kinds[i] === 'yellow') n++;
    return n;
  };
  renderer.setPlan(plan, images);
  return {
    width: right - left + 1,
    centre: kinds[Math.floor(kinds.length / 2)],
    redOrBlue: kinds.filter((k) => k === 'red' || k === 'blue').length,
    yellowLeft: run(0, 1),
    yellowRight: run(kinds.length - 1, -1),
  };
}

/** Patches of the fidelity chart: neutrals, skin, and strong colours. */
const PATCHES = [
  [255, 255, 255],
  [128, 128, 128],
  [40, 40, 40],
  [224, 172, 138],
  [200, 60, 50],
  [70, 140, 60],
  [50, 90, 190],
  [235, 200, 60],
] as const;

/** A photo as detailed as a camera's: colour patches above, fine texture and small text below. */
function fidelityChart(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  PATCHES.forEach(([r, gr, b], i) => {
    g.fillStyle = `rgb(${r},${gr},${b})`;
    g.fillRect((i * w) / PATCHES.length, 0, w / PATCHES.length + 1, h / 2);
  });
  g.fillStyle = 'rgb(236,232,224)';
  g.fillRect(0, h / 2, w, h / 2);
  g.fillStyle = 'rgb(40,44,60)';
  const size = h / 54; // about 20 px in a 1080p video
  g.font = `${size}px sans-serif`;
  for (let y = h / 2 + size * 1.5, n = 0; y < h - size; y += size * 1.4, n++) g.fillText('Sharp photos keep fine detail: leaves, hair, fabric, 0123456789. '.repeat(8).slice(n * 3), size, y);
  return c;
}

/**
 * How faithfully the featured photo is shown: draws the chart as the first
 * visited photo, and compares the preview and an exported MP4 with the
 * original scaled to the same size.
 */
async function fidelity(o: { width: number; height: number; chartWidth?: number; forceWebGL?: boolean; exportToo?: boolean }) {
  if (!plan || !sim) throw new Error('init first');
  const visit = plan.visits[0]!;
  const tile = plan.photos.find((p) => p.photoId === visit.photoId)!;
  const cw = o.chartWidth ?? 4000;
  const chart = fidelityChart(cw, Math.round((cw * tile.height) / tile.width));
  const t = (visit.holdStart + visit.holdEnd) / 2;
  const state = sim.stateAt(t);
  // Where the photo lands in the frame.
  const pxPerUnit = o.height / (2 * visit.distance * Math.tan((state.camera.verticalFovDeg * Math.PI) / 360));
  const pw = tile.width * pxPerUnit;
  const ph = tile.height * pxPerUnit;
  const rect = { x: (o.width - pw) / 2, y: (o.height - ph) / 2, w: pw, h: ph };

  const canvas = document.createElement('canvas');
  canvas.width = o.width;
  canvas.height = o.height;
  const r = await KynepixRenderer.create({ canvas, width: o.width, height: o.height, forceWebGL: o.forceWebGL });
  const local = new Map(images);
  const image = await featuredImage(chart, heldPhotoSide(plan, visit.photoId, o.height));
  local.set(visit.photoId, image);
  r.setPlan(plan, local);
  await r.render(state);

  const read = (src: CanvasImageSource, dx = 0, dy = 0, dw = o.width, dh = o.height) => {
    const copy = document.createElement('canvas');
    copy.width = o.width;
    copy.height = o.height;
    const ctx = copy.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, dx, dy, dw, dh);
    return ctx.getImageData(0, 0, o.width, o.height).data;
  };
  const ideal = read(chart, rect.x, rect.y, rect.w, rect.h);
  const compare = (shown: Uint8ClampedArray) => {
    const patches = PATCHES.map((want, i) => {
      const x = Math.round(rect.x + ((i + 0.5) / PATCHES.length) * rect.w);
      const y = Math.round(rect.y + rect.h * 0.25);
      const k = (y * o.width + x) * 4;
      return { want: [...want], got: [shown[k]!, shown[k + 1]!, shown[k + 2]!] };
    });
    // Detail: error in the textured half, and how much of the original's local contrast survives.
    let error = 0;
    let n = 0;
    let contrastIdeal = 0;
    let contrastShown = 0;
    for (let y = Math.ceil(rect.y + rect.h * 0.55); y < rect.y + rect.h * 0.95; y++)
      for (let x = Math.ceil(Math.max(0, rect.x) + rect.w * 0.05); x < rect.x + rect.w * 0.95; x++) {
        const k = (y * o.width + x) * 4 + 1;
        error += (ideal[k]! - shown[k]!) ** 2;
        contrastIdeal += Math.abs(ideal[k]! - ideal[k + 4]!);
        contrastShown += Math.abs(shown[k]! - shown[k + 4]!);
        n++;
      }
    return {
      patches,
      worstPatch: Math.max(...patches.flatMap((p) => p.want.map((v, i) => Math.abs(v - p.got[i]!)))),
      psnr: 10 * Math.log10(255 ** 2 / (error / n)),
      contrast: contrastShown / contrastIdeal,
    };
  };
  const preview = compare(read(canvas));
  let exported;
  let colorSpace;
  if (o.exportToo) {
    const target = new BufferTarget();
    const still = { plan: { ...plan, duration: 1 }, stateAt: () => state } as unknown as WorldSimulator;
    await exportVideo({ renderer: r, sim: still, width: o.width, height: o.height, frameRate: 30, target });
    const input = new Input({ source: new BufferSource(new Uint8Array(target.buffer!)), formats: ALL_FORMATS });
    const track = (await input.getPrimaryVideoTrack())!;
    colorSpace = await track.getColorSpace();
    const sample = (await new VideoSampleSink(track).getSample(0.8))!;
    // Chromium's decoder mislabels the colours under software rendering, so
    // read the pixels with the colour space written in the file, as players do.
    const bytes = new Uint8Array(sample.allocationSize());
    const layout = await sample.copyTo(bytes);
    const frame = new VideoFrame(bytes, { format: sample.format as VideoPixelFormat, codedWidth: sample.codedWidth, codedHeight: sample.codedHeight, timestamp: 0, layout, colorSpace });
    sample.close();
    exported = compare(read(frame, 0, 0, frame.displayWidth, frame.displayHeight));
    frame.close();
  }
  r.dispose();
  return { rect, preview, exported, colorSpace };
}

/** The image the app would give the renderer for a featured photo. */
async function featuredImage(photo: HTMLCanvasElement, side: number): Promise<PhotoImage> {
  const s = Math.min(1, side / Math.max(photo.width, photo.height));
  return createImageBitmap(photo, { resizeWidth: Math.round(photo.width * s), resizeHeight: Math.round(photo.height * s), resizeQuality: 'high' });
}

declare global {
  interface Window {
    harness: {
      ready: boolean;
      info: typeof RENDERER_INFO;
      init: typeof init;
      renderAt: typeof renderAt;
      coverage: typeof coverage;
      pixels: typeof pixels;
      heldCoverage: typeof heldCoverage;
      plan: () => ScenePlan | undefined;
      preview: typeof preview;
      exportClip: typeof exportClip;
      cropCheck: typeof cropCheck;
      fidelity: typeof fidelity;
      failures: () => string[];
      changeParams: typeof changeParams;
    };
  }
}

window.harness = { ready: true, info: RENDERER_INFO, init, renderAt, coverage, pixels, heldCoverage, plan: () => plan, preview, exportClip, cropCheck, fidelity, failures: () => [...failures], changeParams };
