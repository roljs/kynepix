import { describe, expect, it, vi } from 'vitest';
import type { WorldSimulator } from '@kynepix/core';
import type { KynepixRenderer } from './KynepixRenderer';
import { PreviewPlayer } from './PreviewPlayer';

describe('preview player', () => {
  it('ends with the music even when the track plays slightly shorter than the plan', async () => {
    const frames: Array<() => void> = [];
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const audio = { currentTime: 0, duration: 10, ended: false, play: async () => undefined, pause: () => undefined };
    const onEnded = vi.fn();
    const player = new PreviewPlayer({ render: async () => undefined } as unknown as KynepixRenderer, { plan: { duration: 10.000001 }, stateAt: () => ({}) } as unknown as WorldSimulator, {
      audio: audio as unknown as HTMLMediaElement,
      onEnded,
    });
    await player.play();
    audio.currentTime = 10;
    audio.ended = true;
    frames.pop()!();
    expect(onEnded).toHaveBeenCalledOnce();
    expect(player.isPlaying).toBe(false);
    vi.unstubAllGlobals();
  });

  it('starts the music again when it ends before the video, and ends it with the video', async () => {
    const frames: Array<() => void> = [];
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    let now = 0;
    const audio = { currentTime: 0, duration: 4, ended: false, paused: true, loop: false, play: async () => void (audio.paused = false), pause: () => void (audio.paused = true) };
    const onEnded = vi.fn();
    const player = new PreviewPlayer({ render: async () => undefined } as unknown as KynepixRenderer, { plan: { duration: 10 }, stateAt: () => ({}) } as unknown as WorldSimulator, {
      audio: audio as unknown as HTMLMediaElement,
      onEnded,
      now: () => now,
    });
    /** The clock shows `clock` seconds and the music is `at` seconds into the song. */
    const heard = (clock: number, at: number) => {
      [now, audio.currentTime] = [clock * 1000, at];
      frames.pop()!();
      return player.time;
    };
    await player.play();
    expect(heard(3.2, 3)).toBe(3); // the music keeps the time, also when it starts late
    expect(audio.loop).toBe(true);
    expect(heard(4.6, 0.4)).toBeCloseTo(4.4);
    expect(heard(8.1, 3.9)).toBeCloseTo(7.9);
    expect(audio.loop).toBe(true);
    expect(heard(8.8, 0.6)).toBeCloseTo(8.6);
    expect(audio.loop).toBe(false); // the last time
    await player.seek(5.5);
    expect(audio.currentTime).toBeCloseTo(1.5);
    expect([player.time, audio.loop]).toEqual([5.5, true]);
    // Not drawn for a long time, as in a hidden window.
    [now, audio.currentTime] = [now + 4000, 1.5];
    expect(player.time).toBeCloseTo(9.5);
    expect(heard(13.5, 2.2)).toBe(10);
    expect(onEnded).toHaveBeenCalledOnce();
    expect(audio.paused).toBe(true);
    vi.unstubAllGlobals();
  });

  it('ends on the last frame, also when drawing is slow', async () => {
    const frames: Array<() => void> = [];
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    let now = 0;
    const shown: number[] = [];
    const player = new PreviewPlayer(
      { render: () => new Promise<void>((r) => setTimeout(r, 5)) } as unknown as KynepixRenderer,
      { plan: { duration: 10 }, stateAt: () => ({}) } as unknown as WorldSimulator,
      { now: () => now, onFrame: (t) => shown.push(t) },
    );
    await player.play();
    now = 8500;
    frames.pop()!();
    now = 10_100; // over, while the frame for 8.5 s is still being drawn
    frames.pop()!();
    expect(player.isPlaying).toBe(false);
    await vi.waitFor(() => expect(shown).toEqual([8.5, 10]));
    vi.unstubAllGlobals();
  });

  it('draws one frame at a time while the timeline is dragged, ending on the last position', async () => {
    const drawn: number[] = [];
    let busy = false;
    const player = new PreviewPlayer(
      {
        render: async (s: { t: number }) => {
          expect(busy).toBe(false);
          busy = true;
          await new Promise((r) => setTimeout(r, 5));
          busy = false;
          drawn.push(s.t);
        },
      } as unknown as KynepixRenderer,
      { plan: { duration: 10 }, stateAt: (t: number) => ({ t }) } as unknown as WorldSimulator,
    );
    await Promise.all([1, 2, 3, 4].map((t) => player.seek(t)));
    expect(drawn).toEqual([1, 4]);
  });
});
