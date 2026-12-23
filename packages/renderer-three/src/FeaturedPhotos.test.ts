import { describe, expect, it, vi } from 'vitest';
import type { ScenePlan } from '@kynepix/core';
import { FeaturedPhotos, featuredWindows } from './FeaturedPhotos';
import type { PhotoImage } from './KynepixRenderer';

const plan = {
  duration: 10,
  visits: [
    { photoId: 'a', holdStart: 0, holdEnd: 2 },
    { photoId: 'b', holdStart: 3, holdEnd: 5 },
    { photoId: 'a', holdStart: 6, holdEnd: 10 },
  ],
  moves: [
    { index: 0, start: 2, end: 3 },
    { index: 1, start: 5, end: 6 },
  ],
} as unknown as ScenePlan;

type FakeImage = PhotoImage & { name: string; closed: boolean };

const img = (name: string) => {
  const image = { name, closed: false, close: () => void (image.closed = true) };
  return image as unknown as FakeImage;
};

function setup(load?: (id: string) => Promise<PhotoImage | undefined>) {
  const log: string[] = [];
  const made: FakeImage[] = [];
  const working = new Map(['a', 'b'].map((id) => [id, img(`${id}-small`)]));
  const featured = new FeaturedPhotos(
    plan,
    { setPhotoImage: (id, image) => void log.push(`${id}=${(image as unknown as { name: string }).name}`) },
    working,
    load ??
      (async (id) => {
        const i = img(`${id}-full`);
        made.push(i);
        return i;
      }),
  );
  return { featured, log, made };
}

describe('full-resolution photos for export', () => {
  it('features a photo from the flight towards it to the end of the flight away', () => {
    expect(featuredWindows(plan)).toEqual([
      { photoId: 'a', start: 0, end: 3 },
      { photoId: 'b', start: 2, end: 6 },
      { photoId: 'a', start: 5, end: 10 },
    ]);
  });

  it('swaps originals in while featured and puts the working size back after', async () => {
    const { featured, log, made } = setup();
    for (const t of [0, 1, 2, 2.5, 3.5, 5, 6.5, 10]) await featured.prepare(t);
    expect(log).toEqual(['a=a-full', 'b=b-full', 'a=a-small', 'a=a-full', 'b=b-small']);
    featured.dispose();
    await Promise.resolve().then(() => undefined);
    expect(made.every((i) => i.closed)).toBe(true);
  });

  it('keeps the working size when a photo cannot be read again', async () => {
    const { featured, log } = setup(async () => {
      throw new Error('gone');
    });
    await featured.prepare(0);
    expect(log).toEqual([]);
  });

  // Scenario: Photo of a large project
  it('in the preview, shows a photo at once and a sharper one when it is made', async () => {
    const log: string[] = [];
    const onReady = vi.fn();
    const asked: string[] = [];
    const featured = new FeaturedPhotos(
      plan,
      { setPhotoImage: (id, image) => void log.push(`${id}=${(image as unknown as { name: string }).name}`) },
      new Map(['a', 'b'].map((id) => [id, img(`${id}-small`)])),
      async () => undefined,
      {
        load: async (id) => {
          asked.push(id);
          return img(`${id}-sharp`);
        },
        onReady,
      },
    );
    await featured.prepare(1);
    expect(log).toEqual([]);
    await vi.waitFor(() => expect(log).toEqual(['a=a-sharp']));
    expect(onReady).toHaveBeenCalledOnce();
    expect(asked).toEqual(['a', 'b']); // the next one is made ahead
    // Passed by quickly: not made.
    await featured.prepare(9);
    await featured.prepare(4);
    await vi.waitFor(() => expect(log).toContain('b=b-sharp'));
    expect(log.filter((x) => x === 'a=a-sharp')).toHaveLength(1);
    featured.dispose();
  });
});
