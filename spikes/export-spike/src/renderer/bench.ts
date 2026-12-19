// Export spike benchmark (tasks 2.1-2.2).
//
// Renders a scene comparable to Collage Plane (a deforming, subdivided plane
// carrying many photo-sized textures) frame by frame at exact timestamps,
// encodes it with WebCodecs through Mediabunny into MP4, then reads the file
// back to check duration, frame count and audio.
import * as THREE from 'three';
import {
  AudioBufferSource,
  BufferTarget,
  BufferSource,
  CanvasSource,
  Input,
  ALL_FORMATS,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';

declare global {
  interface Window {
    spike: {
      save(name: string, data: Uint8Array | string): Promise<string>;
      log(line: string): void;
      done(ok: boolean): void;
    };
  }
}

const log = (line: string) => {
  console.log(line);
  window.spike.log(line);
};

const quick = new URLSearchParams(location.search).has('quick');

// Presets from specs/video-export (short side x aspect 16:9).
const RESOLUTIONS = { '720p': [1280, 720], '1080p': [1920, 1080], '1440p': [2560, 1440], '4K': [3840, 2160] } as const;
const FRAME_RATES = [24, 25, 30, 50, 60] as const;

type Case = { name: keyof typeof RESOLUTIONS; fps: number; seconds: number; audio: boolean; keep: boolean };
const CASES: Case[] = quick
  ? [{ name: '720p', fps: 30, seconds: 2, audio: true, keep: true }]
  : [
      { name: '1080p', fps: 30, seconds: 6, audio: true, keep: true },
      { name: '1440p', fps: 30, seconds: 4, audio: false, keep: false },
      { name: '4K', fps: 30, seconds: 3, audio: false, keep: false },
      { name: '4K', fps: 60, seconds: 3, audio: true, keep: false },
    ];

/** Makes a photo-like texture: a gradient with a label, 1024 px on its long side. */
function makePhotoTexture(i: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = i % 3 === 0 ? 1365 : 683;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, c.width, c.height);
  grad.addColorStop(0, `hsl(${(i * 37) % 360} 70% 55%)`);
  grad.addColorStop(1, `hsl(${(i * 37 + 120) % 360} 70% 30%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'white';
  g.font = 'bold 200px sans-serif';
  g.fillText(String(i + 1), 60, 260);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Builds the test scene: 60 photo tiles on a 10x6 grid, each a subdivided plane that ripples. */
function buildScene(aspect: number) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d12);
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 5, 8);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 200);
  const tiles: { mesh: THREE.Mesh; base: Float32Array; cx: number; cy: number }[] = [];
  for (let i = 0; i < 60; i++) {
    const geom = new THREE.PlaneGeometry(1.5, 1, 24, 16);
    const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ map: makePhotoTexture(i), roughness: 0.7 }));
    const cx = (i % 10) * 1.6 - 7.2;
    const cy = Math.floor(i / 10) * 1.1 - 2.75;
    mesh.position.set(cx, cy, 0);
    scene.add(mesh);
    tiles.push({ mesh, base: Float32Array.from(geom.attributes.position!.array as Float32Array), cx, cy });
  }
  return { scene, camera, tiles };
}

/** Poses the world for time t (seconds): ripple across the plane and a flying camera. */
function pose(world: ReturnType<typeof buildScene>, t: number) {
  for (const { mesh, base, cx, cy } of world.tiles) {
    const pos = mesh.geometry.attributes.position!;
    const arr = pos.array as Float32Array;
    for (let v = 0; v < arr.length; v += 3) {
      const x = base[v]! + cx;
      const y = base[v + 1]! + cy;
      arr[v + 2] = 0.35 * Math.sin(x * 0.9 - t * 2.4) * Math.cos(y * 0.7 + t * 1.3);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
  const a = t * 0.5;
  world.camera.position.set(Math.sin(a) * 6, Math.cos(a * 0.7) * 2.5, 6 + Math.sin(a * 1.3) * 3);
  world.camera.lookAt(Math.sin(a * 0.8) * 3, Math.cos(a) * 1.5, 0);
}

/** Generates a stereo click track: a short burst every 0.5 s (120 BPM) over a quiet tone. */
function makeClickTrack(seconds: number, sampleRate = 48000): AudioBuffer {
  const length = Math.round(seconds * sampleRate);
  const buf = new AudioBuffer({ length, sampleRate, numberOfChannels: 2 });
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const sinceBeat = t % 0.5;
      d[i] = 0.05 * Math.sin(2 * Math.PI * 220 * t) + (sinceBeat < 0.01 ? 0.8 * Math.sin(2 * Math.PI * 1000 * t) : 0);
    }
  }
  return buf;
}

async function probePresets() {
  const table: Record<string, Record<string, { software: boolean; hardware: boolean }>> = {};
  for (const [name, [w, h]] of Object.entries(RESOLUTIONS)) {
    table[name] = {};
    for (const fps of FRAME_RATES) {
      const base = { width: w, height: h, frameRate: fps, bitrate: QUALITY_HIGH };
      const [hardware, software] = await Promise.all([
        canEncodeVideo('avc', { ...base, hardwareAcceleration: 'prefer-hardware' }),
        canEncodeVideo('avc', { ...base, hardwareAcceleration: 'prefer-software' }),
      ]);
      table[name][String(fps)] = { hardware, software };
    }
  }
  return table;
}

/** Asks the browser directly which implementation it would use for H.264 at a size. */
async function encoderDetails(width: number, height: number, framerate: number) {
  const out: Record<string, unknown> = {};
  for (const hw of ['prefer-hardware', 'prefer-software'] as const) {
    // High profile, level 5.2: covers up to 4K60.
    const r = await VideoEncoder.isConfigSupported({ codec: 'avc1.640034', width, height, framerate, hardwareAcceleration: hw, avc: { format: 'avc' } });
    out[hw] = r.supported ?? false;
  }
  return out;
}

let aacAvailable = false;

async function runCase(c: Case) {
  const [width, height] = RESOLUTIONS[c.name];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const world = buildScene(width / height);

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  let encoderConfig: VideoEncoderConfig | undefined;
  const video = new CanvasSource(canvas, {
    codec: 'avc',
    bitrate: QUALITY_HIGH,
    keyFrameInterval: 2,
    // Let the browser use a hardware encoder when there is one, software otherwise.
    hardwareAcceleration: 'no-preference',
    onEncoderConfig: (cfg) => (encoderConfig = cfg),
  });
  output.addVideoTrack(video, { frameRate: c.fps });
  let audio: AudioBufferSource | undefined;
  if (c.audio && aacAvailable) {
    audio = new AudioBufferSource({ codec: 'aac', bitrate: 192_000 });
    output.addAudioTrack(audio);
  }
  await output.start();

  const frames = Math.round(c.seconds * c.fps);
  let renderMs = 0;
  const t0 = performance.now();
  for (let n = 0; n < frames; n++) {
    const t = n / c.fps; // exact frame time: export never depends on wall-clock speed
    const r0 = performance.now();
    pose(world, t);
    renderer.render(world.scene, world.camera);
    renderMs += performance.now() - r0;
    await video.add(t, 1 / c.fps);
  }
  if (audio) await audio.add(makeClickTrack(c.seconds));
  await output.finalize();
  const totalMs = performance.now() - t0;
  const bytes = new Uint8Array((output.target as BufferTarget).buffer!);

  // Read the file back and check it.
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  const vtrack = await input.getPrimaryVideoTrack();
  const stats = vtrack ? await vtrack.computePacketStats() : undefined;
  const duration = await input.computeDuration();
  const audioTracks = await input.getAudioTracks();

  renderer.dispose();
  const label = `${c.name}${c.fps}`;
  let savedAs: string | undefined;
  if (c.keep) savedAs = await window.spike.save(`spike-${label}.mp4`, bytes);

  const result = {
    case: label,
    width,
    height,
    fps: c.fps,
    seconds: c.seconds,
    frames,
    totalMs: Math.round(totalMs),
    renderMs: Math.round(renderMs),
    throughputFps: +((frames * 1000) / totalMs).toFixed(1),
    realtimeFactor: +((c.seconds * 1000) / totalMs).toFixed(2),
    bytes: bytes.byteLength,
    encoderConfig: encoderConfig ? { codec: encoderConfig.codec, hardwareAcceleration: encoderConfig.hardwareAcceleration } : null,
    check: {
      decodedDuration: +duration.toFixed(3),
      videoPackets: stats?.packetCount ?? 0,
      audioTracks: audioTracks.length,
      framesMatch: stats?.packetCount === frames,
      durationWithinOneFrame: Math.abs(duration - c.seconds) <= 1 / c.fps + 1e-6,
    },
    savedAs,
  };
  log(`${label}: ${result.throughputFps} fps (${result.realtimeFactor}x real time), frames ok=${result.check.framesMatch}, duration ok=${result.check.durationWithinOneFrame}, audio tracks=${result.check.audioTracks}`);
  return result;
}

async function main() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
  const environment = {
    userAgent: navigator.userAgent,
    webgl2: Boolean(gl),
    gpu: gl && dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
    webgpu: 'gpu' in navigator,
    webcodecs: typeof VideoEncoder !== 'undefined',
  };
  log(`environment: ${JSON.stringify(environment)}`);

  const audioSupport = {
    aac: await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 192_000 }),
    opus: await canEncodeAudio('opus', { numberOfChannels: 2, sampleRate: 48000 }),
  };
  log(`audio encode support: ${JSON.stringify(audioSupport)}`);
  aacAvailable = audioSupport.aac;
  const presets = await probePresets();
  log(`H.264 preset support: ${JSON.stringify(presets)}`);
  const encoder4k60 = await encoderDetails(3840, 2160, 60);
  log(`4K60 H.264 config check: ${JSON.stringify(encoder4k60)}`);

  const results = [];
  let ok = true;
  for (const c of CASES) {
    try {
      const r = await runCase(c);
      results.push(r);
      // Missing AAC is a finding to record, not a spike failure: FFmpeg is the planned fallback for audio.
      ok &&= r.check.framesMatch && r.check.durationWithinOneFrame && (!c.audio || !aacAvailable || r.check.audioTracks === 1);
    } catch (err) {
      ok = false;
      log(`${c.name}${c.fps} FAILED: ${String(err)}`);
      results.push({ case: `${c.name}${c.fps}`, error: String(err) });
    }
  }
  await window.spike.save('spike-results.json', JSON.stringify({ environment, audioSupport, presets, encoder4k60, results }, null, 2));
  window.spike.done(ok);
}

main().catch((err) => {
  log(`spike crashed: ${String(err)}`);
  window.spike.done(false);
});
