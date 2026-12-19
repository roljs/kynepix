// Fitting photos to slots (specs/photo-import: Fitting photos to slots).
// A photo fills a slot by uniform scaling, cropped equally around its centre;
// it is never stretched.

export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The visible part of a photo (in normalised photo coordinates) when it fills
 * a slot of `slotAspect` (width / height). The crop has the slot's aspect in
 * pixels, so the photo is scaled the same way in both directions.
 */
export function centreCrop(photoWidth: number, photoHeight: number, slotAspect: number): Crop {
  const photoAspect = photoWidth / photoHeight;
  if (!(photoAspect > 0) || !(slotAspect > 0)) throw new RangeError('aspect ratios must be positive');
  if (photoAspect > slotAspect) {
    // Photo is wider than the slot: crop its left and right edges equally.
    const width = slotAspect / photoAspect;
    return { x: (1 - width) / 2, y: 0, width, height: 1 };
  }
  const height = photoAspect / slotAspect;
  return { x: 0, y: (1 - height) / 2, width: 1, height };
}
