// Export tests (tasks 8.3, 10.1, 10.3, 10.5) against the harness page.
// Files are checked twice: by reading them back with Mediabunny in the page,
// and with ffprobe when it is installed.
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test.describe.configure({ timeout: 300_000 });

function hasFfprobe(): boolean {
  try {
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

interface Probe {
  width: number;
  height: number;
  frames: number;
  fps: string;
  videoCodec: string;
  audioCodec?: string;
}

/** Reads an MP4 with ffprobe, counting every frame. */
function ffprobe(base64: string): Probe | null {
  if (!hasFfprobe()) return null;
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'kynepix-export-')), 'video.mp4');
  writeFileSync(file, Buffer.from(base64, 'base64'));
  const out = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate,nb_read_frames', '-of', 'json', file], {
      encoding: 'utf8',
    }),
  ) as { streams: Array<Record<string, string | number>> };
  const v = out.streams.find((s) => s.codec_type === 'video')!;
  const a = out.streams.find((s) => s.codec_type === 'audio');
  return { width: Number(v.width), height: Number(v.height), frames: Number(v.nb_read_frames), fps: String(v.avg_frame_rate), videoCodec: String(v.codec_name), audioCodec: a ? String(a.codec_name) : undefined };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
});

// Scenarios: 4K landscape, 1080p square, Portrait video
for (const c of [
  { name: '4K landscape', aspect: '16:9', width: 3840, height: 2160, fps: 30 },
  { name: '1080p square', aspect: '1:1', width: 1080, height: 1080, fps: 30 },
  { name: 'Portrait video (1080p 9:16)', aspect: '9:16', width: 1080, height: 1920, fps: 25 },
] as const) {
  test(`exports ${c.name} at ${c.width}x${c.height}`, async ({ page }) => {
    await page.evaluate((a) => window.harness.init({ forceWebGL: true, aspect: a, width: 320, height: 320 }), c.aspect);
    const r = await page.evaluate((o) => window.harness.exportClip({ width: o.width, height: o.height, fps: o.fps, seconds: 0.4 }), c);
    expect([r.width, r.height]).toEqual([c.width, c.height]);
    expect(r.packets).toBe(Math.round(0.4 * c.fps));
    expect(r.videoCodec).toBe('avc');
    const probe = ffprobe(r.base64!);
    if (probe) {
      expect([probe.width, probe.height]).toEqual([c.width, c.height]);
      expect(probe.frames).toBe(Math.round(0.4 * c.fps));
      expect(probe.videoCodec).toBe('h264');
    }
  });
}

// Scenario: 60 fps export
test('a 40 second video at 60 fps has 2400 frames', async ({ page }) => {
  test.setTimeout(900_000); // 2400 frames take several minutes on CPU-only CI machines
  await page.evaluate(() => window.harness.init({ forceWebGL: true, length: 40, width: 192, height: 108 }));
  expect(await page.evaluate(() => window.harness.plan()!.duration)).toBe(40);
  const r = await page.evaluate(() => window.harness.exportClip({ width: 192, height: 108, fps: 60 }));
  expect(r.packets).toBe(2400);
  expect(r.duration).toBeCloseTo(40, 1);
  expect(r.progress.last).toBe(1);
  const probe = ffprobe(r.base64!);
  if (probe) {
    expect(probe.frames).toBe(2400);
    expect(probe.fps).toBe('60/1');
  }
});

// Scenario: Audio in sync
test('the music in the export lines up with the planned camera moves', async ({ page }) => {
  const init = await page.evaluate(() => window.harness.init({ forceWebGL: true, photos: 6, musicSeconds: 22, width: 160, height: 90 }));
  expect(init.ok && init.plan.music.beatSynced).toBe(true);
  const moves = await page.evaluate(() => window.harness.plan()!.moves.filter((m) => m.onBeat).map((m) => m.start));
  expect(moves.length).toBeGreaterThanOrEqual(4);
  const r = await page.evaluate(() => window.harness.exportClip({ width: 160, height: 90, fps: 30, audio: true }));
  expect(r.result.hasAudio).toBe(true);
  expect(r.audioCodec).toBe('aac');
  // The click track has a click every 0.5 s; the export must keep them where they were.
  expect(r.onsets.length, JSON.stringify(r.audioDebug)).toBeGreaterThanOrEqual(30);
  // Some AAC encoders (Windows) fade in the first few milliseconds, which can hide the click at 0:00.
  expect(r.onsets[0]).toBeLessThan(0.51);
  for (const onset of r.onsets) expect(Math.abs(onset - Math.round(onset / 0.5) * 0.5), `click at ${onset}`).toBeLessThan(0.01);
  // Every camera move planned on a beat starts on a click in the file, to within one frame.
  for (const start of moves) expect(Math.min(...r.onsets.map((o) => Math.abs(o - start)))).toBeLessThan(1 / 30);
  // The audio does not make the file longer than the video.
  expect(r.duration).toBeLessThanOrEqual(22 + 1 / 30);
  const probe = ffprobe(r.base64!);
  if (probe) expect(probe.audioCodec).toBe('aac');
});

// Scenarios: Slow device still exact, Preview frame versus exported frame
test('a slow export is still frame-exact and matches the preview', async ({ page }) => {
  await page.evaluate(() => window.harness.init({ forceWebGL: true, photos: 5, length: 20, width: 320, height: 180 }));
  const times = await page.evaluate(() => {
    const p = window.harness.plan()!;
    const m = p.moves[1]!;
    return [p.visits[0]!.holdStart + 0.5, m.start + (m.end - m.start) * 0.5, p.visits[3]!.holdEnd - 0.2];
  });
  const r = await page.evaluate((t) => window.harness.exportClip({ width: 320, height: 180, fps: 30, seconds: 6, frameDelayMs: 25, compareAt: t.filter((x) => x < 6) }), times);
  expect(r.exportMs).toBeGreaterThan(180 * 25); // it really was slow
  expect(r.packets).toBe(180);
  expect(r.duration).toBeCloseTo(6, 1);
  expect(r.frameDiffs.length).toBeGreaterThan(0);
  // H.264 changes pixels a little; a frame from another time differs far more.
  for (const d of r.frameDiffs) expect(d).toBeLessThan(6);
});

// Scenario: Landscape photo in a square slot
test('a landscape photo fills a square slot, cropped equally left and right', async ({ page }) => {
  await page.evaluate(() => window.harness.init({ forceWebGL: true, width: 640, height: 360 }));
  const c = await page.evaluate(() => window.harness.cropCheck());
  expect(c.centre).toBe('green');
  expect(c.redOrBlue).toBe(0);
  expect(c.yellowLeft).toBeGreaterThan(2);
  expect(Math.abs(c.yellowLeft - c.yellowRight)).toBeLessThanOrEqual(2);
});
