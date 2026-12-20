// Soundtrack fades (specs/music-sync: Soundtrack fades). The preview, the
// export and the beats the picture answers to all use this one curve.

/** Seconds the soundtrack takes to fade in and to fade out. */
export interface MusicFade {
  in: number;
  out: number;
}

export const MAX_FADE_SECONDS = 10;

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** Volume at time t of a soundtrack `duration` seconds long, 0..1. Fades that do not both fit are shortened in proportion. */
export function musicGain(fade: MusicFade | undefined, duration: number, t: number): number {
  if (!fade) return 1;
  const fit = Math.min(1, duration / Math.max(1e-9, fade.in + fade.out));
  const [a, b] = [fade.in * fit, fade.out * fit];
  return (a > 0 ? ease(t / a) : 1) * (b > 0 ? ease((duration - t) / b) : 1);
}
