// Frame-exact MP4 export (specs/video-export, design Decision 6: WebCodecs
// through Mediabunny). Every frame is rendered at its exact plan time, so the
// result does not depend on how fast the device is. Audio is AAC; where the
// platform has no AAC encoder (Linux, some browsers) a WebAssembly one is used.
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import type { CloudState, WorldSimulator } from '@kynepix/core';
import { AudioBufferSource, CanvasSource, Mp4OutputFormat, NullTarget, Output, Quality, canEncodeAudio, canEncodeVideo, type Target } from 'mediabunny';
import { mixSounds, type TemplateSounds } from '../TemplateSounds';
import type { KynepixRenderer } from '../KynepixRenderer';
import type { CanEncode, ExportSpeed, SpeedSample } from './presets';

/** Encoding quality: high enough that photos keep their fine detail. */
const QUALITY = new Quality('very-high');

/** H.264's scale for how coarsely a frame is stored: what QUALITY comes to, and what is enough for flying grains. */
const COARSENESS = { photo: 16, grains: 30 } as const;

/**
 * Hundreds of thousands of grains in flight cannot be predicted from the last
 * frame: stored as finely as a photo, they take about nine times the space of any
 * other template, more than many players can keep up with. Nobody can tell in
 * motion. Photos, and grains that have just left one or are about to settle,
 * are stored as finely as ever. Devices that only know a bit rate ignore this.
 */
export function storedAs(cloud: Pick<CloudState, 'time' | 'duration'> | undefined): VideoEncoderEncodeOptions | undefined {
  if (!cloud) return undefined;
  const u = cloud.time / cloud.duration;
  const flying = Math.min(1, Math.max(0, Math.min(u, 1 - u) / 0.2));
  return { avc: { quantizer: Math.round(COARSENESS.photo + flying * (COARSENESS.grains - COARSENESS.photo)) } } as VideoEncoderEncodeOptions;
}

/** AAC encodes audio in blocks of this many samples per channel. */
export const AAC_FRAME = 1024;

export class ExportCancelledError extends Error {
  constructor() {
    super('The export was cancelled.');
    this.name = 'ExportCancelledError';
  }
}

export interface ExportProgress {
  frame: number;
  frames: number;
  /** 0..1 */
  fraction: number;
  elapsedMs: number;
  /** Estimated time remaining, once a few frames have been made. */
  remainingMs?: number;
}

export interface ExportJob {
  /** A renderer sized to the output (width x height) with the plan and photos set. */
  renderer: KynepixRenderer;
  sim: WorldSimulator;
  width: number;
  height: number;
  frameRate: number;
  /** The music. It ends with the video, and starts again where the video is longer. */
  audio?: AudioBuffer;
  /** The music's volume at time t, 0..1. */
  volume?: (t: number) => number;
  /** The template's own sounds, mixed in below the music. */
  sounds?: TemplateSounds;
  target: Target;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
  /** Called before each frame is drawn, to prepare the renderer for time `t`. */
  beforeFrame?: (t: number) => Promise<void>;
  /** Test hook: extra milliseconds added to every frame, to simulate a slow device. */
  frameDelayMs?: number;
}

export interface ExportResult {
  frames: number;
  durationSeconds: number;
  hasAudio: boolean;
  encoderConfig?: VideoEncoderConfig;
}

let aacReady: Promise<void> | undefined;

/** Makes AAC encoding available, using the platform encoder when there is one. */
export function ensureAacEncoder(): Promise<void> {
  aacReady ??= (async () => {
    if (!(await canEncodeAudio('aac'))) registerAacEncoder();
  })();
  return aacReady;
}

/** The device's H.264 support, for probePresets. */
export const canEncodeH264: CanEncode = ({ width, height, frameRate }) => canEncodeVideo('avc', { width, height, frameRate, quality: QUALITY, hardwareAcceleration: 'no-preference' });

/** Number of video frames for a duration: the duration to within one frame. */
export function frameCount(durationSeconds: number, frameRate: number): number {
  return Math.max(1, Math.round(durationSeconds * frameRate));
}

/** AAC blocks made at a time: about ten seconds. */
const CHUNK_BLOCKS = 470;

/**
 * The soundtrack of a video `durationSeconds` long, in pieces, so that a long
 * one never has to fit in memory: the music, from the start again whenever it
 * ends, for as many whole AAC blocks as fit. Whole blocks keep the encoder's
 * padding from making the audio track longer than the video (found by the
 * export spike on macOS).
 */
export function* soundtrack(music: AudioBuffer, durationSeconds: number, volume: (t: number) => number = () => 1, sounds?: TemplateSounds): Generator<AudioBuffer> {
  const { sampleRate, numberOfChannels } = music;
  const total = Math.max(1, Math.floor((durationSeconds * sampleRate) / AAC_FRAME)) * AAC_FRAME;
  for (let start = 0; start < total; start += CHUNK_BLOCKS * AAC_FRAME) {
    const out = new AudioBuffer({ length: Math.min(total - start, CHUNK_BLOCKS * AAC_FRAME), sampleRate, numberOfChannels });
    for (let ch = 0; ch < numberOfChannels; ch++) {
      const data = music.getChannelData(ch);
      for (let i = 0; i < out.length; ) {
        const from = (start + i) % music.length;
        const part = data.subarray(from, Math.min(music.length, from + out.length - i));
        out.copyToChannel(part, ch, i);
        i += part.length;
      }
    }
    const mixed = applyVolume(out, (t) => volume(start / sampleRate + t));
    yield sounds ? mixSounds(mixed, start / sampleRate, sounds) : mixed;
  }
}

/** Silence to put the template's sounds on, when there is no music. */
function silence(): AudioBuffer {
  return new AudioBuffer({ length: SOUND_RATE, sampleRate: SOUND_RATE, numberOfChannels: 2 });
}

/** Samples per second of a soundtrack made only of the template's sounds. */
const SOUND_RATE = 48_000;

/** Samples between the points at which the volume is worked out; in between it changes evenly. */
const VOLUME_STEP = 256;

/** Changes the loudness of a buffer over time, in place. */
function applyVolume(buffer: AudioBuffer, volume: (t: number) => number): AudioBuffer {
  const points = Float32Array.from({ length: Math.ceil(buffer.length / VOLUME_STEP) + 1 }, (_, i) => volume((i * VOLUME_STEP) / buffer.sampleRate));
  if (points.every((v) => v === 1)) return buffer;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const k = Math.floor(i / VOLUME_STEP);
      const u = i / VOLUME_STEP - k;
      d[i]! *= points[k]! * (1 - u) + points[k + 1]! * u;
    }
  }
  return buffer;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function exportVideo(job: ExportJob): Promise<ExportResult> {
  const { renderer, sim, frameRate } = job;
  const duration = sim.plan.duration;
  const frames = frameCount(duration, frameRate);
  const throwIfCancelled = () => {
    if (job.signal?.aborted) throw new ExportCancelledError();
  };
  throwIfCancelled();
  const withSounds = !!job.sounds?.events.length && job.sounds.volume > 0;
  if (job.audio || withSounds) await ensureAacEncoder();

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: job.target });
  let encoderConfig: VideoEncoderConfig | undefined;
  const video = new CanvasSource(renderer.canvas, { codec: 'avc', quality: QUALITY, keyFrameInterval: 2, hardwareAcceleration: 'no-preference', onEncoderConfig: (cfg) => (encoderConfig = cfg) });
  output.addVideoTrack(video, { frameRate });
  let audio: AudioBufferSource | undefined;
  if (job.audio || withSounds) {
    audio = new AudioBufferSource({ codec: 'aac', bitrate: 192_000 });
    output.addAudioTrack(audio);
  }

  const started = performance.now();
  try {
    await output.start();
    const sound = (job.audio || withSounds) && soundtrack(job.audio ?? silence(), duration, job.audio ? job.volume : () => 0, withSounds ? job.sounds : undefined);
    let soundUntil = 0;
    /** Adds the sound up to time t. */
    const addSound = async (t: number) => {
      while (audio && sound && soundUntil <= t) {
        const { value } = sound.next();
        if (!value) soundUntil = Infinity;
        else {
          await audio.add(value);
          soundUntil += value.duration;
        }
      }
    };
    for (let n = 0; n < frames; n++) {
      throwIfCancelled();
      const t = n / frameRate; // the exact frame time, never the wall clock
      await addSound(t + 1);
      await job.beforeFrame?.(t);
      const state = sim.stateAt(t);
      await renderer.render(state);
      // The frame is captured in the same task it was drawn in.
      await video.add(t, 1 / frameRate, storedAs(state.cloud));
      if (job.frameDelayMs) await sleep(job.frameDelayMs);
      const elapsedMs = performance.now() - started;
      const done = n + 1;
      job.onProgress?.({ frame: done, frames, fraction: done / frames, elapsedMs, remainingMs: done >= 3 ? (elapsedMs / done) * (frames - done) : undefined });
    }
    throwIfCancelled();
    await addSound(duration);
    await output.finalize();
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => undefined);
    throw job.signal?.aborted ? new ExportCancelledError() : err;
  }
  return { frames, durationSeconds: frames / frameRate, hasAudio: !!audio, encoderConfig };
}

/** Frames encoded before timing starts: they include encoder and shader start-up. */
const WARM_UP_FRAMES = 5;

/**
 * Average milliseconds per exported frame at the renderer's current size.
 * Encodes into memory for about `budgetMs`, so fast devices are timed over
 * many frames and slow ones are not kept waiting. Starts at the first camera
 * move: the surface costs nothing to simulate while the camera holds.
 */
async function timePerFrame(renderer: KynepixRenderer, sim: WorldSimulator, budgetMs: number): Promise<number> {
  const output = new Output({ format: new Mp4OutputFormat(), target: new NullTarget() });
  const video = new CanvasSource(renderer.canvas, { codec: 'avc', quality: QUALITY, hardwareAcceleration: 'no-preference' });
  output.addVideoTrack(video, { frameRate: 30 });
  await output.start();
  let n = 0;
  const start = sim.plan.moves[0]?.start ?? 0;
  const encode = async () => {
    await renderer.render(sim.stateAt((start + n / 30) % sim.plan.duration));
    await video.add(n / 30, 1 / 30);
    n++;
  };
  while (n < WARM_UP_FRAMES) await encode();
  const t0 = performance.now();
  while (n < WARM_UP_FRAMES + 5 || (performance.now() - t0 < budgetMs && n < 600)) await encode();
  await output.finalize();
  return (performance.now() - t0) / (n - WARM_UP_FRAMES);
}

/** Below this time per 1080p frame, trying 4K frames takes a moment rather than many seconds. */
const FAST_ENOUGH_FOR_4K_MS = 50;

/**
 * Measures how fast this device exports at 360p and 1080p, and at 4K when it
 * is fast enough and can encode it. Changes the renderer's size.
 */
export async function measureExportSpeed(renderer: KynepixRenderer, sim: WorldSimulator, budgetMs = 700): Promise<ExportSpeed> {
  const at = async (width: number, height: number): Promise<SpeedSample> => {
    renderer.setSize(width, height);
    return { megapixels: (width * height) / 1e6, msPerFrame: await timePerFrame(renderer, sim, budgetMs) };
  };
  const small = await at(640, 360);
  const medium = await at(1920, 1080);
  if (medium.msPerFrame > FAST_ENOUGH_FOR_4K_MS || !(await canEncodeH264({ width: 3840, height: 2160, frameRate: 30 }))) return [small, medium];
  return [small, medium, await at(3840, 2160)];
}
