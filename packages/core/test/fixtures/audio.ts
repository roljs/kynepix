// Synthetic audio for music-analysis tests. Deterministic (seeded noise).
import { stream } from '../../src/random/pcg';

export const RATE = 44100;

/** A click every beat from `offset`, a 1 kHz burst decaying over ~15 ms, over a quiet noise bed. */
export function clickTrack(bpm: number, seconds: number, opts: { offset?: number; gain?: (t: number) => number } = {}) {
  const offset = opts.offset ?? 0.25;
  const gain = opts.gain ?? (() => 0.8);
  const out = new Float32Array(Math.round(seconds * RATE));
  const rng = stream(bpm, 'noise');
  for (let i = 0; i < out.length; i++) out[i] = (rng.next() - 0.5) * 0.02;
  const truth: number[] = [];
  for (let t = offset; t < seconds - 0.05; t += 60 / bpm) {
    truth.push(t);
    const start = Math.round(t * RATE);
    for (let k = 0; k < 0.03 * RATE && start + k < out.length; k++) {
      out[start + k]! += gain(t) * Math.exp(-k / (0.004 * RATE)) * Math.sin((2 * Math.PI * 1000 * k) / RATE);
    }
  }
  return { samples: out, truth };
}

/** A beatless ambient pad: slowly swelling chord tones and soft noise, no transients. */
export function ambientPad(seconds: number) {
  const out = new Float32Array(Math.round(seconds * RATE));
  const rng = stream(7, 'pad');
  const freqs = [220, 277.18, 329.63, 440];
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    let s = 0;
    freqs.forEach((f, k) => (s += Math.sin(2 * Math.PI * f * t) * (0.5 + 0.5 * Math.sin(2 * Math.PI * (0.05 + 0.03 * k) * t))));
    out[i] = 0.12 * s + (rng.next() - 0.5) * 0.01;
  }
  return out;
}

export function whiteNoise(seconds: number) {
  const rng = stream(3, 'white');
  return Float32Array.from({ length: Math.round(seconds * RATE) }, () => (rng.next() - 0.5) * 0.5);
}
