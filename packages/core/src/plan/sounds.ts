// Sounds of a template (specs/template-runtime: Sounds of a template): the
// moments its rules name, worked out once when the video is planned, so the
// preview and the export play them at the same times.
import type { SoundRule } from '../template/schema';
import type { MusicTiming, Move, SoundEvent, Visit } from './types';

/** No more than this many sounds in a video, however many moments there are. */
const MAX_EVENTS = 2000;

export function soundEvents(rules: SoundRule[], visits: Visit[], moves: Move[], music: MusicTiming | undefined, duration: number): SoundEvent[] {
  const out: SoundEvent[] = [];
  for (const rule of rules) {
    const moments =
      rule.on === 'video-start' ? [0]
      : rule.on === 'move-start' ? moves.map((m) => m.start)
      : rule.on === 'move-end' ? moves.map((m) => m.end)
      : rule.on === 'hold-start' ? visits.map((v) => v.holdStart)
      : music?.beatReliable ? music.beats
      : [];
    moments.forEach((at, i) => {
      const t = at + rule.offset;
      if (i % rule.every === 0 && t >= 0 && t < duration) out.push({ t: Math.round(t * 1e6) / 1e6, file: rule.file, gain: rule.gain });
    });
  }
  return out.sort((a, b) => a.t - b.t || a.file.localeCompare(b.file)).slice(0, MAX_EVENTS);
}
