// On-device music analysis (specs/music-sync, design Decision 9).
//
// Input: mono PCM samples (the app decodes and downmixes the file).
// Output: tempo, beat times, a reliability flag and an energy curve.
//
//   onset strength   spectral flux of log-magnitude spectra, 100 frames/s
//   tempo            autocorrelation of the onset curve, weighted toward ~120 BPM
//   beats            dynamic-programming beat tracking (Ellis 2007), then each
//                    beat refined to the nearest transient at 1 ms resolution
//   reliability      how periodic the onset curve is and how strongly beats
//                    land on onsets
//   levels           loudness of six ranges from bass to treble, each normalised to 0..1
//   energy           RMS loudness in dB, smoothed, normalised to 0..1
import type { MusicTiming, SoundLevels } from '../plan/types';

export interface MusicAnalysis extends MusicTiming {
  /** Estimated tempo in beats per minute (0 when no reliable beat). */
  tempo: number;
  /** 0..1: how confident the analysis is that the track has a steady beat. */
  confidence: number;
  /** Version of the analysis algorithm, so cached results can be invalidated. */
  version: number;
}

export const ANALYSIS_VERSION = 3;

const TARGET_RATE = 11025;
const FRAME_RATE = 100; // onset frames per second
const WINDOW = 512;
const ENERGY_RATE = 10;
/** Edges of the ranges sound levels are measured in, in Hz. */
const RANGES = [40, 120, 250, 500, 1000, 2200, 5500];
/** Onset frames for each value of a range's loudness: 12.5 values a second. */
const LEVEL_FRAMES = 8;
const MIN_BPM = 50;
const MAX_BPM = 210;
const RELIABLE_CONFIDENCE = 0.35;

/** Averages blocks of samples down to roughly TARGET_RATE (a simple low-pass and decimation). */
function downsample(samples: Float32Array, sampleRate: number): { data: Float32Array; rate: number } {
  const factor = Math.max(1, Math.floor(sampleRate / TARGET_RATE));
  if (factor === 1) return { data: samples, rate: sampleRate };
  const out = new Float32Array(Math.floor(samples.length / factor));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let k = 0; k < factor; k++) s += samples[i * factor + k]!;
    out[i] = s / factor;
  }
  return { data: out, rate: sampleRate / factor };
}

/** In-place iterative radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/** Spectral-flux onset strength at FRAME_RATE frames per second; frame i is centred on time i / FRAME_RATE. */
function onsetStrength(data: Float32Array, rate: number): { onset: Float64Array; levels: SoundLevels } {
  const hop = rate / FRAME_RATE;
  const frames = Math.floor(data.length / hop);
  const hann = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
  const bins = WINDOW / 2;
  let prev = new Float64Array(bins);
  const onset = new Float64Array(frames);
  const re = new Float64Array(WINDOW);
  const im = new Float64Array(WINDOW);
  const edges = RANGES.map((hz) => Math.min(bins, Math.max(1, Math.round((hz * WINDOW) / rate))));
  const loudness = Array.from({ length: RANGES.length - 1 }, () => new Float64Array(Math.ceil(frames / LEVEL_FRAMES)));
  for (let f = 0; f < frames; f++) {
    const centre = Math.round(f * hop);
    for (let i = 0; i < WINDOW; i++) {
      const s = centre - WINDOW / 2 + i;
      re[i] = s >= 0 && s < data.length ? data[s]! * hann[i]! : 0;
      im[i] = 0;
    }
    fft(re, im);
    const cur = new Float64Array(bins);
    let flux = 0;
    for (let b = 1; b < bins; b++) {
      cur[b] = Math.log1p(1000 * Math.hypot(re[b]!, im[b]!));
      const d = cur[b]! - prev[b]!;
      if (d > 0) flux += d;
    }
    loudness.forEach((range, r) => {
      let power = 0;
      for (let b = edges[r]!; b < Math.max(edges[r]! + 1, edges[r + 1]!); b++) power += re[b]! ** 2 + im[b]! ** 2;
      const k = Math.floor(f / LEVEL_FRAMES);
      range[k] = Math.max(range[k]!, power);
    });
    onset[f] = f === 0 ? 0 : flux;
    prev = cur;
  }
  // Remove the slowly varying part (local mean) so only onsets remain, then normalise.
  const out = new Float64Array(frames);
  const half = 25;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < Math.min(frames, half); i++) {
    sum += onset[i]!;
    count++;
  }
  for (let i = 0; i < frames; i++) {
    if (i + half < frames) {
      sum += onset[i + half]!;
      count++;
    }
    if (i - half - 1 >= 0) {
      sum -= onset[i - half - 1]!;
      count--;
    }
    out[i] = Math.max(0, onset[i]! - sum / count);
  }
  const sd = Math.sqrt(out.reduce((s, x) => s + x * x, 0) / Math.max(1, frames)) || 1;
  for (let i = 0; i < frames; i++) out[i] = out[i]! / sd;
  return { onset: out, levels: { rate: FRAME_RATE / LEVEL_FRAMES, ranges: loudness.map(normaliseLoudness) } };
}

/** Loudness from 0 (as quiet as this range usually gets) to 1 (its peaks). */
function normaliseLoudness(power: Float64Array): number[] {
  const db = Array.from(power, (p) => 10 * Math.log10(p + 1e-6));
  const sorted = [...db].sort((a, b) => a - b);
  const hi = sorted[Math.floor(0.97 * (sorted.length - 1))] ?? 0;
  const lo = Math.max(hi - 40, Math.min(hi - 12, sorted[Math.floor(0.15 * (sorted.length - 1))] ?? 0));
  // A range that is silent throughout has no peaks.
  return db.map((x) => (hi < -40 ? 0 : Math.round(Math.min(1, Math.max(0, (x - lo) / (hi - lo))) * 100) / 100));
}

/** Tempo period (in onset frames) and how periodic the onset curve is (0..1). */
function estimatePeriod(onset: Float64Array): { period: number; periodicity: number } {
  const n = onset.length;
  const mean = onset.reduce((s, x) => s + x, 0) / n;
  const x = Float64Array.from(onset, (v) => v - mean);
  const minLag = Math.floor((60 / MAX_BPM) * FRAME_RATE);
  const maxLag = Math.min(n - 1, Math.ceil((60 / MIN_BPM) * FRAME_RATE));
  let zero = 0;
  for (let i = 0; i < n; i++) zero += x[i]! * x[i]!;
  if (zero === 0 || maxLag <= minLag) return { period: 0, periodicity: 0 };
  const acf = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1 && lag < n; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i]! * x[i + lag]!;
    acf[lag] = s / zero;
  }
  let best = minLag;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * FRAME_RATE) / lag;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    const score = acf[lag]! * prior;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  // Parabolic interpolation around the peak for a sub-frame period.
  const a = acf[best - 1]!;
  const b = acf[best]!;
  const c = acf[best + 1]!;
  const denom = a - 2 * b + c;
  const offset = denom !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
  return { period: best + offset, periodicity: Math.max(0, b) };
}

/** Dynamic-programming beat tracker: frame indices of beats. */
function trackBeats(onset: Float64Array, period: number): number[] {
  const n = onset.length;
  const tightness = 400;
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const lo = Math.round(period / 2);
  const hi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    let best = 0;
    let arg = -1;
    for (let tau = t - hi; tau <= t - lo; tau++) {
      if (tau < 0) continue;
      const penalty = tightness * Math.log((t - tau) / period) ** 2;
      const s = score[tau]! - penalty;
      if (arg < 0 || s > best) {
        best = s;
        arg = tau;
      }
    }
    score[t] = onset[t]! + (arg >= 0 ? best : 0);
    back[t] = arg;
  }
  // Start the backtrace at the best-scoring frame within the last period.
  let t = n - 1;
  for (let i = Math.max(0, n - Math.round(period)); i < n; i++) if (score[i]! > score[t]!) t = i;
  const beats: number[] = [];
  while (t >= 0) {
    beats.push(t);
    t = back[t]!;
  }
  return beats.reverse();
}

/** Moves each beat to the strongest transient within +/- 30 ms, at about 1 ms resolution. */
function refineBeats(beatsSec: number[], data: Float32Array, rate: number): number[] {
  const block = Math.max(1, Math.round(rate / 1000));
  const blockSec = block / rate; // exact duration of one envelope block
  const env = new Float64Array(Math.floor(data.length / block));
  for (let i = 0; i < env.length; i++) {
    let m = 0;
    for (let k = 0; k < block; k++) m = Math.max(m, Math.abs(data[i * block + k]!));
    env[i] = m;
  }
  const reach = Math.round(0.03 / blockSec);
  return beatsSec.map((b) => {
    const centre = Math.round(b / blockSec);
    let best = centre;
    let bestRise = -Infinity;
    for (let i = centre - reach; i <= centre + reach; i++) {
      if (i < 1 || i >= env.length) continue;
      const rise = env[i]! - env[i - 1]!;
      if (rise > bestRise) {
        bestRise = rise;
        best = i;
      }
    }
    return Math.max(0, (best - 0.5) * blockSec);
  });
}

/** Drops beats at the start and end that land on no real onset (the tracker extends the grid to the edges). */
function trimWeakEdges(frames: number[], onset: Float64Array): number[] {
  const strength = (f: number) => Math.max(onset[f - 1] ?? 0, onset[f]!, onset[f + 1] ?? 0);
  const sorted = frames.map(strength).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  let a = 0;
  let b = frames.length;
  while (a < b && strength(frames[a]!) < 0.25 * median) a++;
  while (b > a && strength(frames[b - 1]!) < 0.25 * median) b--;
  return frames.slice(a, b);
}

/** Loudness over time, normalised so the track's quiet parts are near 0 and loud parts near 1. */
function energyCurve(samples: Float32Array, sampleRate: number): number[] {
  const win = Math.round(sampleRate / ENERGY_RATE);
  const n = Math.ceil(samples.length / win);
  const db = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let c = 0;
    for (let k = i * win; k < Math.min(samples.length, (i + 1) * win); k++) {
      s += samples[k]! * samples[k]!;
      c++;
    }
    db[i] = 10 * Math.log10(s / Math.max(1, c) + 1e-10);
  }
  // Smooth over about one second.
  const smooth = new Float64Array(n);
  const half = ENERGY_RATE / 2;
  for (let i = 0; i < n; i++) {
    let s = 0;
    let c = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(n - 1, i + half); k++) {
      s += db[k]!;
      c++;
    }
    smooth[i] = s / c;
  }
  const sorted = Array.from(smooth).sort((a, b) => a - b);
  const lo = sorted[Math.floor(0.05 * (n - 1))]!;
  const hi = sorted[Math.floor(0.95 * (n - 1))]!;
  const range = Math.max(6, hi - lo); // tracks with little dynamic range stay near the middle
  const mid = (lo + hi) / 2;
  return Array.from(smooth, (v) => Math.round(Math.min(1, Math.max(0, 0.5 + (v - mid) / range)) * 1000) / 1000);
}

/** Analyses a mono track. Deterministic: the same samples always give the same result. */
export function analyzeMusic(samples: Float32Array, sampleRate: number): MusicAnalysis {
  const duration = samples.length / sampleRate;
  const energy = energyCurve(samples, sampleRate);
  const { data, rate } = downsample(samples, sampleRate);
  const { onset, levels } = onsetStrength(data, rate);
  const { period, periodicity } = estimatePeriod(onset);

  let beats: number[] = [];
  let accents: number[] = [];
  let confidence = 0;
  if (period > 0 && onset.length > period * 4) {
    const frames = trimWeakEdges(trackBeats(onset, period), onset);
    beats = refineBeats(
      frames.map((f) => f / FRAME_RATE),
      data,
      rate,
    );
    const strengths = frames.map((f) => Math.max(onset[f - 1] ?? 0, onset[f]!, onset[f + 1] ?? 0));
    const strong = [...strengths].sort((a, b) => a - b)[Math.floor(0.95 * (strengths.length - 1))] || 1;
    accents = strengths.map((s) => Math.round(Math.min(1, s / strong) * 1000) / 1000);
    const onBeat = frames.reduce((s, f) => s + Math.max(onset[f - 1] ?? 0, onset[f]!, onset[f + 1] ?? 0), 0) / Math.max(1, frames.length);
    const overall = onset.reduce((s, x) => s + x, 0) / onset.length || 1;
    const emphasis = Math.min(1, Math.max(0, (onBeat / overall - 1.5) / 3));
    confidence = Math.round(Math.min(1, Math.sqrt(periodicity * emphasis) * 1.6) * 1000) / 1000;
  }
  const beatReliable = confidence >= RELIABLE_CONFIDENCE;
  return {
    version: ANALYSIS_VERSION,
    duration,
    tempo: beatReliable ? Math.round(((60 * FRAME_RATE) / period) * 10) / 10 : 0,
    beats: beatReliable ? beats.map((b) => Math.round(b * 1e4) / 1e4) : [],
    accents: beatReliable ? accents : [],
    beatReliable,
    confidence,
    energy,
    energyRate: ENERGY_RATE,
    levels,
  };
}
