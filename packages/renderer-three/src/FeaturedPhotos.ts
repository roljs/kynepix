// Sharp featured photos (specs/video-export: Photo detail and colour in the
// export). The collage uses photos at a capped working size so all of them fit
// on the GPU. While a photo is featured, from the start of the flight towards
// it until the end of the flight away from it, it is drawn from an image made
// for it: the original, scaled to exactly the size it has on screen.
import type { ScenePlan } from '@kynepix/core';
import type { KynepixRenderer, PhotoImage } from './KynepixRenderer';

export interface FeaturedWindow {
  photoId: string;
  start: number;
  end: number;
}

/**
 * Longest side, in pixels, that a photo's whole image has on screen while the
 * photo is held, in a frame `frameHeight` pixels high. At this size one photo
 * pixel lands on one video pixel.
 */
export function heldPhotoSide(plan: ScenePlan, photoId: string, frameHeight: number): number {
  const photo = plan.photos.find((p) => p.photoId === photoId)!;
  const visit = plan.visits.find((v) => v.photoId === photoId)!;
  const pixelsPerUnit = frameHeight / (2 * visit.distance * Math.tan((plan.camera.verticalFovDeg * Math.PI) / 360));
  return Math.round(Math.max(photo.width / photo.crop.width, photo.height / photo.crop.height) * pixelsPerUnit);
}

/** When each visit's photo needs full resolution, in visit order. */
export function featuredWindows(plan: Pick<ScenePlan, 'duration' | 'visits' | 'moves'>): FeaturedWindow[] {
  return plan.visits.map((v, i) => ({ photoId: v.photoId, start: plan.moves[i - 1]?.start ?? 0, end: plan.moves[i]?.end ?? plan.duration }));
}

type Closable = PhotoImage & { close?: () => void };

/**
 * Swaps sharp images in and out as an export advances. Swaps happen
 * at fixed plan times, whatever the decoding speed, so exports are repeatable.
 */
export class FeaturedPhotos {
  private readonly windows: FeaturedWindow[];
  /** Sharp images being decoded or in use, by photo. */
  private readonly loads = new Map<string, Promise<Closable | undefined>>();
  private readonly improving = new Map<string, Promise<Closable | undefined>>();
  private disposed = false;
  private readonly shown = new Set<string>();

  constructor(
    plan: ScenePlan,
    private readonly renderer: Pick<KynepixRenderer, 'setPhotoImage'>,
    /** The working-size images, put back when a photo is no longer featured. */
    private readonly working: ReadonlyMap<string, PhotoImage>,
    /** Makes a photo's sharp image; undefined when the working image cannot be improved. */
    private readonly load: (photoId: string) => Promise<Closable | undefined>,
    /** For the preview, which does not wait: an even sharper image that takes longer to make, and what to do once it is in place. */
    private readonly later?: { load: (photoId: string) => Promise<Closable | undefined>; onReady: () => void },
  ) {
    this.windows = featuredWindows(plan);
  }

  private request(photoId: string): Promise<Closable | undefined> {
    let p = this.loads.get(photoId);
    if (!p) {
      // A photo that cannot be read again keeps its working-size image.
      p = this.load(photoId).catch(() => undefined);
      this.loads.set(photoId, p);
    }
    return p;
  }

  /** Puts the sharper image in place once it is made, if the photo is still shown. */
  private improve(photoId: string) {
    if (!this.later) return;
    // Not for photos that are only passed by as the timeline is dragged.
    const wanted = async () => {
      await new Promise((r) => setTimeout(r, 120));
      return this.improving.has(photoId) ? this.later!.load(photoId) : undefined;
    };
    const load = this.improving.get(photoId) ?? wanted().catch(() => undefined);
    this.improving.set(photoId, load);
    if (!this.shown.has(photoId)) return;
    void load.then((image) => {
      if (!image || this.disposed || this.improving.get(photoId) !== load || !this.shown.has(photoId)) return;
      this.renderer.setPhotoImage(photoId, image);
      this.later!.onReady();
    });
  }

  private release(photoId: string) {
    void this.loads.get(photoId)?.then((image) => image?.close?.());
    this.loads.delete(photoId);
    void this.improving.get(photoId)?.then((image) => image?.close?.());
    this.improving.delete(photoId);
  }

  /** Makes the renderer ready to draw time `t`. */
  async prepare(t: number): Promise<void> {
    if (this.disposed) return;
    const active = this.windows.filter((w) => t >= w.start && t <= w.end).map((w) => w.photoId);
    const next = this.windows.find((w) => w.start > t)?.photoId; // decoded ahead, so the export rarely waits
    for (const id of this.shown) {
      if (active.includes(id)) continue;
      const image = this.working.get(id);
      if (image) this.renderer.setPhotoImage(id, image);
      this.shown.delete(id);
    }
    for (const id of [...this.loads.keys()]) if (!active.includes(id) && id !== next) this.release(id);
    for (const id of active) {
      if (this.shown.has(id)) continue;
      const load = this.request(id);
      const image = await load;
      if (this.disposed) return;
      if (this.loads.get(id) !== load) continue; // released meanwhile by a jump to another time
      if (image) this.renderer.setPhotoImage(id, image);
      this.shown.add(id);
      this.improve(id);
    }
    if (next) {
      void this.request(next);
      if (!this.improving.has(next)) this.improve(next);
    }
  }

  /** Makes the sharp images again: the picture has another size now. */
  renew() {
    for (const id of this.shown) {
      const image = this.working.get(id);
      if (image) this.renderer.setPhotoImage(id, image);
    }
    this.shown.clear();
    for (const id of [...this.loads.keys()]) this.release(id);
  }

  dispose() {
    this.disposed = true;
    for (const id of [...this.loads.keys()]) this.release(id);
    this.shown.clear();
  }
}
