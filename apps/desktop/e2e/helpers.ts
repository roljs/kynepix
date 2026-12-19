// Shared setup for the desktop end-to-end tests: a throwaway data folder,
// scripted file dialogs and generated media.
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const appDir = path.resolve(import.meta.dirname, '..');
export const FIXTURES = path.join(appDir, 'test/fixtures/photos');
export const fixture = (name: string) => path.join(FIXTURES, name);
export const TWELVE = Array.from({ length: 12 }, (_, i) => fixture(`photo-${String(i + 1).padStart(2, '0')}.jpg`));

export interface Env {
  root: string;
  userData: string;
  dialogs: string;
  files: string;
}

export function makeEnv(): Env {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kynepix-e2e-'));
  const env = { root, userData: path.join(root, 'userData'), dialogs: path.join(root, 'dialogs'), files: path.join(root, 'files') };
  for (const d of [env.userData, env.dialogs, env.files]) mkdirSync(d, { recursive: true });
  return env;
}

export interface Launched {
  app: ElectronApplication;
  page: Page;
}

export async function launch(env: Env, extra: Record<string, string> = {}): Promise<Launched> {
  const app = await electron.launch({
    args: [appDir, '--no-sandbox'],
    env: { ...process.env, KYNEPIX_USER_DATA: env.userData, KYNEPIX_TEST_DIALOGS: env.dialogs, KYNEPIX_SOFTWARE_GL: '1', ...extra } as Record<string, string>,
  });
  const page = await app.firstWindow();
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`[renderer] ${m.text()}`);
  });
  await page.getByRole('heading', { name: 'Kynepix' }).waitFor();
  return { app, page };
}

/** Scripts the answer of the next file dialog of a kind. */
export function answer(env: Env, kind: 'photos' | 'folder' | 'music' | 'save', value: unknown) {
  writeFileSync(path.join(env.dialogs, `${kind}.json`), JSON.stringify(value));
}

export function asked(env: Env): string[] {
  const f = path.join(env.dialogs, 'asked.log');
  return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n') : [];
}

/** Copies fixture photos into a folder, `count` of them, cycling through the 12 numbered ones. */
export function photoFolder(dir: string, count: number, extras: string[] = []): string[] {
  mkdirSync(dir, { recursive: true });
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const p = path.join(dir, `img-${String(i + 1).padStart(3, '0')}.jpg`);
    copyFileSync(TWELVE[i % 12]!, p);
    out.push(p);
  }
  for (const e of extras) writeFileSync(path.join(dir, e), 'not a photo');
  return out;
}

/** A 16-bit stereo 48 kHz WAV click track: a click every 0.5 s (120 BPM). */
export function clickTrack(file: string, seconds: number): string {
  const rate = 48000;
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const k = i % (rate / 2);
    const s = k < 1200 ? Math.exp(-k / 200) * Math.sin((2 * Math.PI * 1000 * k) / rate) * 0.7 : 0.02 * Math.sin((2 * Math.PI * 110 * i) / rate);
    const v = Math.round(s * 32767);
    buf.writeInt16LE(v, 44 + i * 4);
    buf.writeInt16LE(v, 46 + i * 4);
  }
  writeFileSync(file, buf);
  return file;
}

export function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

export function hasFfprobe(): boolean {
  try {
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function ffprobe(file: string): { width: number; height: number; frames: number; fps: string; streams: string[] } {
  const out = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate,nb_read_frames', '-of', 'json', file], { encoding: 'utf8' }),
  ) as { streams: Array<Record<string, string | number>> };
  const v = out.streams.find((s) => s.codec_type === 'video')!;
  return { width: Number(v.width), height: Number(v.height), frames: Number(v.nb_read_frames), fps: String(v.avg_frame_rate), streams: out.streams.map((s) => `${s.codec_type}:${s.codec_name}`) };
}

export const listDir = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

/** Creates a project and adds photos through the scripted file picker. */
export async function newProjectWithPhotos(page: Page, env: Env, photos: string[]) {
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('tab', { name: /Photos/ }).click();
  answer(env, 'photos', photos);
  await page.getByRole('button', { name: 'Add photos…' }).click();
  await page.getByTestId('import-report').waitFor();
}
