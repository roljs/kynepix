// Frame-exact MP4 export (specs/video-export, design Decision 6: WebCodecs
// through Mediabunny). Every frame is rendered at its exact plan time, so the
// result does not depend on how fast the device is. Audio is AAC; where the
// platform has no AAC encoder (Linux, some browsers) a WebAssembly one is used.
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import type { WorldSimulator } from '@kynepix/core';
import {
  AudioBufferSource,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  canEncodeAudio,
  canEncodeVideo,
  type Target,
} from 'mediabunny';
import type { KynepixRenderer } from '../KynepixRenderer';
import type { CanEncode } from './presets';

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
  /** The music. It is cut to the video's length. */
  audio?: AudioBuffer;
  target: Target;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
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
export const canEncodeH264: CanEncode = ({ width, height, frameRate }) =>
  canEncodeVideo('avc', { width, height, frameRate, quality: QUALITY_HIGH, hardwareAcceleration: 'no-preference' });

/** Number of video frames for a duration: the duration to within one frame. */
export function frameCount(durationSeconds: number, frameRate: number): number {
  return Math.max(1, Math.round(durationSeconds * frameRate));
}

/**
 * The music for a video `durationSeconds` long: the first whole AAC blocks
 * that fit. Trimming to whole blocks keeps the encoder's padding from making
 * the audio track longer than the video (found by the export spike on macOS).
 */
export function trimAudio(buffer: AudioBuffer, durationSeconds: number): AudioBuffer {
  const wanted = Math.min(buffer.length, Math.floor((durationSeconds * buffer.sampleRate) / AAC_FRAME) * AAC_FRAME);
  const out = new AudioBuffer({ length: Math.max(AAC_FRAME, wanted), sampleRate: buffer.sampleRate, numberOfChannels: buffer.numberOfChannels });
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) out.copyToChannel(buffer.getChannelData(ch).subarray(0, wanted), ch);
  return out;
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
  if (job.audio) await ensureAacEncoder();

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: job.target });
  let encoderConfig: VideoEncoderConfig | undefined;
  const video = new CanvasSource(renderer.canvas, {
    codec: 'avc',
    quality: QUALITY_HIGH,
    keyFrameInterval: 2,
    hardwareAcceleration: 'no-preference',
    onEncoderConfig: (cfg) => (encoderConfig = cfg),
  });
  output.addVideoTrack(video, { frameRate });
  let audio: AudioBufferSource | undefined;
  if (job.audio) {
    audio = new AudioBufferSource({ codec: 'aac', bitrate: 192_000 });
    output.addAudioTrack(audio);
  }

  const started = performance.now();
  try {
    await output.start();
    if (audio && job.audio) await audio.add(trimAudio(job.audio, duration));
    for (let n = 0; n < frames; n++) {
      throwIfCancelled();
      const t = n / frameRate; // the exact frame time, never the wall clock
      await renderer.render(sim.stateAt(t));
      // The frame is captured in the same task it was drawn in.
      await video.add(t, 1 / frameRate);
      if (job.frameDelayMs) await sleep(job.frameDelayMs);
      const elapsedMs = performance.now() - started;
      const done = n + 1;
      job.onProgress?.({ frame: done, frames, fraction: done / frames, elapsedMs, remainingMs: done >= 3 ? (elapsedMs / done) * (frames - done) : undefined });
    }
    throwIfCancelled();
    await output.finalize();
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => undefined);
    throw job.signal?.aborted ? new ExportCancelledError() : err;
  }
  return { frames, durationSeconds: frames / frameRate, hasAudio: !!audio, encoderConfig };
}

/**
 * Measures how fast this device exports: renders and encodes a short clip at
 * the renderer's current size into memory and returns milliseconds per frame
 * per million pixels.
 */
export async function measureExportSpeed(renderer: KynepixRenderer, sim: WorldSimulator, width: number, height: number, frames = 15): Promise<{ msPerMegapixelFrame: number }> {
  const { NullTarget } = await import('mediabunny');
  const output = new Output({ format: new Mp4OutputFormat(), target: new NullTarget() });
  const video = new CanvasSource(renderer.canvas, { codec: 'avc', quality: QUALITY_HIGH, hardwareAcceleration: 'no-preference' });
  output.addVideoTrack(video, { frameRate: 30 });
  await output.start();
  const step = sim.plan.duration / frames;
  // The first frame includes encoder start-up; leave it out of the timing.
  await renderer.render(sim.stateAt(0));
  await video.add(0, 1 / 30);
  const t0 = performance.now();
  for (let n = 1; n <= frames; n++) {
    await renderer.render(sim.stateAt(n * step));
    await video.add(n / 30, 1 / 30);
  }
  await output.finalize();
  const msPerFrame = (performance.now() - t0) / frames;
  return { msPerMegapixelFrame: msPerFrame / ((width * height) / 1e6) };
}
