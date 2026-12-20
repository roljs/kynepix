/** Average side of a photo in layouts that give every photo the same area. */
export const SIDE = Math.sqrt(5);

/** Size of a photo at the common area; very wide or tall ones are kept within reach of their neighbours. */
export function tileSize(photo: { width: number; height: number }): { width: number; height: number } {
  const a = photo.width / photo.height;
  const width = SIDE * Math.sqrt(a);
  const height = SIDE / Math.sqrt(a);
  const fit = Math.min(1, (SIDE * 1.4) / Math.max(width, height));
  return { width: width * fit, height: height * fit };
}
