// Which export presets this device can encode, and how long they take
// (specs/video-export: Presets limited by device capability).
import { FRAME_RATES, outputSize, RESOLUTIONS, type AspectRatio, type FrameRate, type Resolution } from '@kynepix/core';

export interface EncodeQuery {
  width: number;
  height: number;
  frameRate: number;
}

/** Asks whether the device can encode H.264 at a size and rate (Mediabunny's canEncodeVideo in the app). */
export type CanEncode = (q: EncodeQuery) => Promise<boolean>;

export type PresetStatus =
  | { resolution: Resolution; frameRate: FrameRate; width: number; height: number; available: true; estimateSeconds?: number; slow: boolean }
  | { resolution: Resolution; frameRate: FrameRate; width: number; height: number; available: false; reason: string };

/** Time per exported frame measured at one frame size. */
export interface SpeedSample {
  megapixels: number;
  msPerFrame: number;
}

/**
 * Measured export speed: samples at two or more frame sizes, smallest first.
 * Time does not simply scale with pixels: every frame has a fixed cost, and
 * drawing hides the cost of encoding, which runs alongside it, at small sizes.
 */
export type ExportSpeed = readonly [SpeedSample, SpeedSample, ...SpeedSample[]];

/** Time per frame at a size, on the line through the two nearest samples. */
export function msPerFrameAt(speed: ExportSpeed, megapixels: number): number {
  let i = 1;
  while (i < speed.length - 1 && megapixels > speed[i]!.megapixels) i++;
  const a = speed[i - 1]!;
  const b = speed[i]!;
  const slope = Math.max(0, (b.msPerFrame - a.msPerFrame) / (b.megapixels - a.megapixels));
  return Math.max(0, b.msPerFrame + slope * (megapixels - b.megapixels));
}

export function estimateExportSeconds(speed: ExportSpeed, width: number, height: number, frameRate: number, durationSeconds: number): number {
  const frames = Math.round(durationSeconds * frameRate);
  return (msPerFrameAt(speed, (width * height) / 1e6) * frames) / 1000;
}

/**
 * Checks every resolution and frame rate for an aspect ratio. A preset is
 * slow when exporting it is estimated to take longer than the video lasts.
 */
export async function probePresets(
  aspect: AspectRatio,
  canEncode: CanEncode,
  options: { durationSeconds?: number; speed?: ExportSpeed } = {},
): Promise<PresetStatus[]> {
  const out: PresetStatus[] = [];
  for (const resolution of RESOLUTIONS) {
    const { width, height } = outputSize(resolution, aspect);
    for (const frameRate of FRAME_RATES) {
      const ok = await canEncode({ width, height, frameRate }).catch(() => false);
      if (!ok) {
        out.push({ resolution, frameRate, width, height, available: false, reason: `This device's video encoder can't make ${resolution} video at ${frameRate} fps.` });
        continue;
      }
      const { durationSeconds, speed } = options;
      const estimateSeconds = speed && durationSeconds ? estimateExportSeconds(speed, width, height, frameRate, durationSeconds) : undefined;
      out.push({
        resolution,
        frameRate,
        width,
        height,
        available: true,
        estimateSeconds,
        slow: estimateSeconds !== undefined && durationSeconds !== undefined && estimateSeconds > durationSeconds,
      });
    }
  }
  return out;
}

/** "about 3 minutes" style text for an estimated time. */
export function describeDuration(seconds: number): string {
  if (seconds < 60) return `about ${Math.max(1, Math.round(seconds))} seconds`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `about ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round((seconds / 3600) * 10) / 10;
  return `about ${hours} hours`;
}
