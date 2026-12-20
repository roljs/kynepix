// "mobile" layout (specs/templates/mobile): photos hang from balanced arms,
// after Alexander Calder. Each mobile is a cascade: an arm holds a photo at
// one end and the next arm at the other. Every photo has its own height, so no
// photo can hang in front of another one on the same mobile.
import type { Rng } from '../../random/pcg';
import type { Template } from '../../template/schema';
import { FLAT } from '../shape';
import type { Box, Mobile, PhotoInfo, PlacedPhoto } from '../types';
import type { Layout } from './layout';
import { SIDE, tileSize } from './size';

type MobileSpec = Extract<Template['layout'], { kind: 'mobile' }>;

const STRING = 0.55;

export function layoutMobile(spec: MobileSpec, photos: PhotoInfo[], videoAspect: number, rng: Rng): Layout {
  const order = rng.shuffle(photos);
  const count = Math.ceil(order.length / spec.photosPerMobile);
  // Share the photos evenly between the mobiles.
  const groups = Array.from({ length: count }, (_, g) => order.slice(Math.round((g * order.length) / count), Math.round(((g + 1) * order.length) / count)));

  // Each mobile around x = 0 with its top at y = 0.
  const built = groups.map((group) => {
    const tiles: { photo: PhotoInfo; x: number; y: number; width: number; height: number }[] = [];
    const arms: { pivotX: number; pivotY: number; toPhoto: number; toNext: number; first: number; second?: number }[] = [];
    let px = 0;
    let py = -STRING;
    let sign = rng.next() < 0.5 ? 1 : -1;
    const hang = (photo: PhotoInfo, x: number, y: number) => {
      const s = tileSize(photo);
      tiles.push({ photo, x, y: y - STRING - s.height / 2, ...s });
      return y - STRING - s.height;
    };
    for (let k = 0; k < group.length; k++) {
      const long = SIDE * rng.range(0.75, 1.05);
      const short = SIDE * rng.range(0.3, 0.45);
      const arm = { pivotX: px, pivotY: py, toPhoto: sign * long, toNext: -sign * short, first: tiles.length, second: undefined as number | undefined };
      const bottom = hang(group[k]!, px + arm.toPhoto, py);
      arms.push(arm);
      if (k === group.length - 2) {
        // The last arm holds two photos; the second hangs clear below the first.
        arm.second = tiles.length;
        const s = tileSize(group[k + 1]!);
        tiles.push({ photo: group[k + 1]!, x: px + arm.toNext, y: bottom - 0.3 - s.height / 2, ...s });
        break;
      }
      px += arm.toNext;
      py = bottom - 0.25;
      sign = -sign;
    }
    const left = Math.min(...tiles.map((t) => t.x - t.width / 2));
    const right = Math.max(...tiles.map((t) => t.x + t.width / 2));
    const height = -Math.min(...tiles.map((t) => t.y - t.height / 2));
    return { tiles, arms, left, right, height };
  });

  // Mobiles side by side, in rows that make the whole about as wide as the video.
  const gap = SIDE * 0.12;
  const averageWidth = built.reduce((s, m) => s + m.right - m.left + gap, 0) / count;
  const averageHeight = built.reduce((s, m) => s + m.height + gap, 0) / count;
  const perRow = Math.max(1, Math.round(Math.sqrt((count * videoAspect * averageHeight) / averageWidth)));
  const placed: PlacedPhoto[] = [];
  const mobiles: Mobile[] = [];
  let y = 0;
  let width = 0;
  for (let i = 0; i < count; i += perRow) {
    const row = built.slice(i, i + perRow);
    const rowWidth = row.reduce((s, m) => s + m.right - m.left + gap, -gap);
    width = Math.max(width, rowWidth);
    let x = -rowWidth / 2;
    for (const m of row) {
      const dx = x - m.left;
      const z = rng.range(0, spec.depth) * SIDE;
      const base = placed.length;
      const depths = m.tiles.map(() => z);
      for (const [k, t] of m.tiles.entries()) {
        placed.push({
          photoId: t.photo.id,
          center: [t.x + dx, t.y + y, depths[k]!],
          right: [1, 0, 0],
          up: [0, 1, 0],
          sheet: [t.x + dx, t.y + y],
          lift: depths[k]!,
          bend: [0, 0],
          width: t.width,
          height: t.height,
          crop: { x: 0, y: 0, width: 1, height: 1 },
        });
      }
      mobiles.push({
        top: [dx, y + SIDE * 0.4 + gap, z],
        arms: m.arms.map((a) => ({
          tile: base + a.first,
          pivot: [a.pivotX + dx, a.pivotY + y, z],
          toPhoto: a.toPhoto,
          toNext: a.toNext,
          ...(a.second === undefined ? {} : { otherTile: base + a.second }),
        })),
      });
      x += m.right - m.left + gap;
    }
    y -= Math.max(...row.map((m) => m.height)) + SIDE * 0.4 + gap;
  }
  // Centre everything on the origin.
  const cy = -y / 2;
  for (const p of placed) {
    p.center[1] += cy;
    p.sheet[1] += cy;
  }
  for (const m of mobiles) {
    m.top[1] += cy;
    for (const a of m.arms) a.pivot[1] += cy;
  }
  // A wall behind, for the mobiles' shadows to fall on.
  const wall: Box = { center: [0, 0, -SIDE * 0.75 - 0.1], right: [1, 0, 0], up: [0, 1, 0], size: [width + 60, -y + 60, 0.2], shade: 0.3 };
  return { boxes: [wall], world: { kind: 'sheet', width, height: -y, shape: FLAT, maxLift: Math.max(...placed.map((p) => p.lift)) }, photos: placed, mobiles };
}
