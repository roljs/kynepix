// Title and outro slides as pictures (specs/title-slides).
import { outputSize, SLIDE_IDS, type AspectRatio, type Project, type Slide, type SlideFont, type SlideKind, type SlideText } from '@kynepix/core';

export const FONTS: Record<SlideFont, { family: string; label: string; /** Weight of titles. */ bold: 400 | 700; fallback: string }> = {
  inter: { family: 'Slide Inter', label: 'Modern', bold: 700, fallback: 'sans-serif' },
  playfair: { family: 'Slide Playfair Display', label: 'Elegant', bold: 700, fallback: 'serif' },
  cinzel: { family: 'Slide Cinzel', label: 'Cinema', bold: 700, fallback: 'serif' },
  bebas: { family: 'Slide Bebas Neue', label: 'Poster', bold: 400, fallback: 'sans-serif' },
  fredoka: { family: 'Slide Fredoka', label: 'Playful', bold: 700, fallback: 'sans-serif' },
  caveat: { family: 'Slide Caveat', label: 'Handwritten', bold: 700, fallback: 'cursive' },
  pacifico: { family: 'Slide Pacifico', label: 'Retro script', bold: 400, fallback: 'cursive' },
  courier: { family: 'Slide Courier Prime', label: 'Typewriter', bold: 700, fallback: 'monospace' },
};

export const SLIDE_KINDS = ['opening', 'closing'] as const;
export const SLIDE_PARTS = ['title', 'subtitle'] as const;
export type SlidePart = (typeof SLIDE_PARTS)[number];

/** Free space kept along the frame's edges, as a share of its short side. */
const MARGIN = 0.04;
const LINE = 1.18;

const fontOf = (slide: Slide, part: SlidePart, px: number) => {
  const f = FONTS[slide.font];
  return `${part === 'title' ? f.bold : 400} ${px}px "${f.family}", ${f.fallback}`;
};

/** Where a text ended up, in pixels. */
export interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Context = CanvasRenderingContext2D;

/** Breaks a text into lines no wider than `width`; undefined if a word does not fit. */
function wrap(g: Context, text: string, width: number): string[] | undefined {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      if (g.measureText(word).width > width) return undefined;
      const longer = line ? `${line} ${word}` : word;
      if (g.measureText(longer).width <= width) line = longer;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

function drawText(g: Context, slide: Slide, part: SlidePart, w: number, h: number): TextBox {
  const t: SlideText = slide[part];
  const short = Math.min(w, h);
  const margin = MARGIN * short;
  const [room, high] = [w - 2 * margin, h - 2 * margin];
  if (!t.text.trim()) return { x: t.x * w, y: t.y * h, width: 0, height: 0 };
  // Smaller, if it does not fit at its own size.
  let px = t.size * short;
  let lines: string[] | undefined;
  for (; ; px *= 0.94) {
    g.font = fontOf(slide, part, px);
    lines = wrap(g, t.text.trim(), room);
    if (px < 4 || (lines && lines.length * px * LINE <= high)) break;
  }
  lines ??= [t.text];
  const width = Math.max(...lines.map((l) => g.measureText(l).width));
  const height = lines.length * px * LINE;
  const keep = (at: number, size: number, frame: number) => Math.min(frame - margin - size / 2, Math.max(margin + size / 2, at));
  const x = keep(t.x * w, width, w);
  const y = keep(t.y * h, height, h);
  g.fillStyle = slide.color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, x, y - height / 2 + (i + 0.5) * px * LINE));
  return { x: x - width / 2, y: y - height / 2, width, height };
}

/** Draws a slide, with its fonts if they are loaded. Returns where its texts are. */
export function drawSlide(canvas: HTMLCanvasElement, slide: Slide, width: number, height: number): Record<SlidePart, TextBox> {
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = slide.background;
  g.fillRect(0, 0, width, height);
  return { title: drawText(g, slide, 'title', width, height), subtitle: drawText(g, slide, 'subtitle', width, height) };
}

/** A slide's background alone. */
export function plainSlide(background: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const g = canvas.getContext('2d')!;
  g.fillStyle = background;
  g.fillRect(0, 0, 8, 8);
  return canvas;
}

/** Loads the fonts a slide needs. They are the app's own files. */
export async function loadFonts(slide: Slide): Promise<void> {
  await Promise.all(SLIDE_PARTS.map((part) => document.fonts.load(fontOf(slide, part, 40), slide[part].text || 'A'))).catch(() => undefined);
}

/** A slide as a picture of this size. */
export async function slidePicture(slide: Slide, width: number, height: number): Promise<HTMLCanvasElement> {
  await loadFonts(slide);
  const canvas = document.createElement('canvas');
  drawSlide(canvas, slide, width, height);
  return canvas;
}

/** The slides that are in the video, by id, in the video's shape. */
export async function slidePictures(slides: Project['slides'], aspect: AspectRatio, only: readonly SlideKind[] = SLIDE_KINDS): Promise<Map<string, HTMLCanvasElement>> {
  const { width, height } = outputSize('1080p', aspect);
  const out = new Map<string, HTMLCanvasElement>();
  for (const kind of only) {
    const slide = slides?.[kind];
    if (slide?.on) out.set(SLIDE_IDS[kind], await slidePicture(slide, width, height));
  }
  return out;
}
