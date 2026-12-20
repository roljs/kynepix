import { describe, expect, it, vi } from 'vitest';
import type { WorldSimulator } from '@kynepix/core';
import type { KynepixRenderer } from './KynepixRenderer';
import { PreviewPlayer } from './PreviewPlayer';

describe('preview player', () => {
  it('ends with the music even when the track plays slightly shorter than the plan', async () => {
    const frames: Array<() => void> = [];
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const audio = { currentTime: 0, ended: false, play: async () => undefined, pause: () => undefined };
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
