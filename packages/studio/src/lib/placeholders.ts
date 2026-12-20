// Placeholder pictures for template previews (specs/template-definition:
// Animated template preview). Drawn, not bundled: simple numbered landscapes.
import { applySettings, generatePlan, paramMidpoint, type AspectRatio, type ScenePlan, type SettingValues, type Template } from '@kynepix/core';
import type { PhotoImage } from '@kynepix/renderer-three';
import { QUALITY } from './bridge';

const SHAPES = [
  [960, 640],
  [640, 960],
  [960, 720],
  [960, 540],
  [800, 800],
] as const;

/** Sky top, sky bottom, far hills, near hills. */
const PALETTES = [
  ['#27406b', '#f0a987', '#7d5a78', '#33304f'],
  ['#1f5c6b', '#bfe3d0', '#4f8f86', '#1f4a4d'],
  ['#4a3a78', '#e7b7cf', '#8663a1', '#352a58'],
  ['#35648f', '#e9dcb8', '#7c9a78', '#2f4f47'],
  ['#7a3b4c', '#f3c98b', '#b0644f', '#4a2636'],
  ['#234a5e', '#9fd0de', '#5b86a0', '#22384c'],
] as const;

const COUNT = 16;
/** Seconds on each placeholder. */
const HOLD = 1.2;

function draw(i: number): HTMLCanvasElement {
  const [w, h] = SHAPES[i % SHAPES.length]!;
  const [top, bottom, far, near] = PALETTES[(i * 5 + Math.floor(i / 6)) % PALETTES.length]!;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, h * 0.75);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255, 246, 226, 0.9)';
  g.beginPath();
  g.arc(w * (0.25 + ((i * 0.37) % 0.5)), h * 0.36, Math.min(w, h) * 0.08, 0, Math.PI * 2);
  g.fill();
  const hills = (colour: string, base: number, height: number, waves: number, phase: number) => {
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, h * (base - height * (0.5 + 0.5 * Math.sin((x / w) * Math.PI * waves + phase))));
    g.lineTo(w, h);
    g.fill();
  };
  hills(far, 0.72, 0.2, 3, i);
  hills(near, 0.9, 0.16, 2, i * 2 + 1);
  return c;
}

let cached: { images: Map<string, PhotoImage>; photos: Array<{ id: string; width: number; height: number }> } | undefined;

function placeholders() {
  if (cached) return cached;
  const images = new Map<string, PhotoImage>();
  const photos = Array.from({ length: COUNT }, (_, i) => {
    const image = draw(i);
    const id = `placeholder-${i + 1}`;
    images.set(id, image);
    return { id, width: image.width, height: image.height };
  });
  return (cached = { images, photos });
}

/** A short video of a template with placeholder pictures. Quick holds, so its moves show soon. */
export function templateDemo(template: Template, aspect: AspectRatio, settings?: SettingValues): { plan: ScenePlan; images: ReadonlyMap<string, PhotoImage> } | undefined {
  const { images, photos } = placeholders();
  const { min, max } = template.photoCount;
  const n = Math.max(min, Math.min(max, COUNT));
  if (n > COUNT) return undefined;
  // Long enough for templates, and settings, with slow flights.
  const length = Math.max(n * 3, Math.ceil(n * HOLD + n * paramMidpoint(applySettings(template, settings).timing.move)));
  const r = generatePlan(template, { photos: photos.slice(0, n), seed: 12, aspect, holdSeconds: HOLD, length, quality: QUALITY }, settings);
  return r.ok ? { plan: r.plan, images } : undefined;
}
