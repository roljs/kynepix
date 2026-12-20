// Sounds of a template (specs/template-runtime: Sounds of a template): played
// at the times the plan gives, below the music and inside its fades, the same
// in the preview and in the exported video.
import type { SoundEvent } from '@kynepix/core';

export interface TemplateSounds {
  /** When each sound plays, from the plan. */
  events: readonly SoundEvent[];
  /** The decoded sounds, by their file in the template's package. */
  sounds: ReadonlyMap<string, AudioBuffer>;
  /** The user's volume for the template's sounds, 0..1. */
  volume: number;
  /** How far the video has faded in or out at time t, 0..1. */
  fade?: (t: number) => number;
}

/** Template sounds never play louder than this share of full scale, so the music stays on top. */
export const SOUND_CEILING = 0.8;

const gainOf = (s: TemplateSounds, e: SoundEvent) => Math.min(SOUND_CEILING, e.gain * s.volume) * (s.fade?.(e.t) ?? 1);

/** Adds the sounds that fall in a buffer starting at `start` seconds, in place. */
export function mixSounds(out: AudioBuffer, start: number, sounds: TemplateSounds): AudioBuffer {
  if (sounds.volume <= 0) return out;
  const rate = out.sampleRate;
  const end = start + out.length / rate;
  for (const e of sounds.events) {
    const sound = sounds.sounds.get(e.file);
    if (!sound || e.t >= end || e.t + sound.duration <= start) continue;
    const gain = gainOf(sounds, e);
    if (gain <= 0) continue;
    const step = sound.sampleRate / rate;
    for (let ch = 0; ch < out.numberOfChannels; ch++) {
      const d = out.getChannelData(ch);
      const src = sound.getChannelData(Math.min(ch, sound.numberOfChannels - 1));
      const first = Math.max(0, Math.ceil((e.t - start) * rate));
      for (let i = first; i < d.length; i++) {
        // Rounded, so that a sound on a sample's time starts on that sample.
        const x = Math.round(((start - e.t) * rate + i) * step * 1e6) / 1e6;
        const k = Math.floor(x);
        if (k >= src.length) break;
        const next = k + 1 < src.length ? src[k + 1]! : src[k]!;
        d[i]! += (src[k]! + (next - src[k]!) * (x - k)) * gain;
      }
    }
  }
  return out;
}

/** Seconds ahead that the preview schedules sounds. */
const LOOKAHEAD = 0.3;

/** Plays a template's sounds along with the preview. */
export class SoundPlayer {
  private readonly playing = new Set<AudioBufferSourceNode>();
  /** Video time up to which sounds are scheduled. */
  private until = -Infinity;

  constructor(
    private readonly context: AudioContext,
    private sounds: TemplateSounds,
  ) {}

  set(sounds: TemplateSounds) {
    this.sounds = sounds;
    this.stop();
  }

  /** Called on every frame of the preview while it plays, with the video's time now. */
  update(t: number) {
    if (this.context.state === 'suspended') void this.context.resume();
    // A jump: start again from here, without the sounds of before.
    if (t < this.until - LOOKAHEAD - 0.2 || t > this.until + 1) this.stop();
    const from = Math.max(this.until, t);
    const to = t + LOOKAHEAD;
    for (const e of this.sounds.events) {
      if (e.t < from || e.t >= to) continue;
      const buffer = this.sounds.sounds.get(e.file);
      const gain = gainOf(this.sounds, e);
      if (!buffer || gain <= 0) continue;
      const source = new AudioBufferSourceNode(this.context, { buffer });
      const level = new GainNode(this.context, { gain });
      source.connect(level).connect(this.context.destination);
      source.onended = () => this.playing.delete(source);
      source.start(this.context.currentTime + Math.max(0, e.t - t));
      this.playing.add(source);
    }
    this.until = to;
  }

  /** Stops every sound, for a pause or a jump. */
  stop() {
    for (const s of this.playing) s.stop();
    this.playing.clear();
    this.until = -Infinity;
  }
}
