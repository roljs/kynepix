import type { PhotoInfo } from '../../src/plan/types';

/** n photos with a realistic mix of landscape (3:2, 4:3, 16:9), portrait (2:3) and square shapes. */
export function photos(n: number): PhotoInfo[] {
  const shapes: Array<[number, number]> = [
    [6000, 4000],
    [4000, 6000],
    [4032, 3024],
    [3840, 2160],
    [3000, 3000],
    [3024, 4032],
  ];
  return Array.from({ length: n }, (_, i) => {
    const [width, height] = shapes[i % shapes.length]!;
    return { id: `p${String(i + 1).padStart(3, '0')}`, width, height, takenAt: Date.UTC(2024, 0, 1) + ((i * 7919) % n) * 3_600_000 };
  });
}
