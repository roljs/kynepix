// The Kynepix logo, a crescent with a circle in its hollow, built from circles only.
// The title bar draws it from here, and apps/web/icons.mjs makes the app icons from it.
// It is symmetric about the diagonal from top left to bottom right.

/** The square the logo is drawn in, for an SVG's viewBox. */
export const LOGO_BOX = '5 5 90 90';

const OUTER = { x: 50, y: 50, r: 43 };
const HOLLOW = { x: 60.5, y: 60.5, r: 31.5 };
const CIRCLE = { x: 62, y: 62, r: 13 };

// From deep water to the crest and its spray.
const COLOURS = ['#1d5f6e', '#2a8c8c', '#4fc3a8', '#9be8c8', '#e4fff4', '#c9bcff', '#ff9a7b'].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

function colour(tone: number): string {
  const k = Math.min(0.9999, Math.max(0, tone)) * (COLOURS.length - 1);
  const i = Math.floor(k);
  return `#${COLOURS[i]!.map((v, c) => Math.round(v + (COLOURS[i + 1]![c]! - v) * (k - i)).toString(16).padStart(2, '0')).join('')}`;
}

const inside = (x: number, y: number, c: { x: number; y: number; r: number }) => Math.hypot(x - c.x, y - c.y) < c.r;

/** The place's colour, from 0 to 1, or null outside the logo. */
function toneAt(x: number, y: number): number | null {
  if (inside(x, y, CIRCLE)) return 0.8 + (0.18 * (x - y + 2 * CIRCLE.r)) / (4 * CIRCLE.r);
  if (!inside(x, y, OUTER) || inside(x, y, HOLLOW)) return null;
  const turn = ((Math.atan2(y - OUTER.y, x - OUTER.x) * 180) / Math.PI + 315) % 360;
  return 0.12 + (0.72 * turn) / 360;
}

export interface LogoDot {
  x: number;
  y: number;
  r: number;
  fill: string;
}

/** The logo in fine dots, `across` of them side by side. Dots shrink where an edge cuts them. */
export function logoDots(across: number): LogoDot[] {
  const cell = 90 / across;
  const samples = 5;
  const dots: LogoDot[] = [];
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < across; i++) {
      let hits = 0;
      let tone = 0;
      for (let a = 0; a < samples; a++) {
        for (let b = 0; b < samples; b++) {
          const here = toneAt(5 + (i + (a + 0.5) / samples) * cell, 5 + (j + (b + 0.5) / samples) * cell);
          if (here === null) continue;
          hits++;
          tone += here;
        }
      }
      if (hits < 3) continue;
      dots.push({ x: 5 + (i + 0.5) * cell, y: 5 + (j + 0.5) * cell, r: cell * 0.46 * Math.sqrt(hits / samples ** 2), fill: colour(tone / hits) });
    }
  }
  return dots;
}

/** The logo with solid shapes, for sizes where dots would be smaller than a pixel. */
export const LOGO_SOLID = (() => {
  // Where the two edges of the crescent meet, on either side of the diagonal.
  const apart = Math.hypot(HOLLOW.x - OUTER.x, HOLLOW.y - OUTER.y);
  const along = (apart ** 2 + OUTER.r ** 2 - HOLLOW.r ** 2) / (2 * apart);
  const side = Math.sqrt(OUTER.r ** 2 - along ** 2);
  const near = (OUTER.x + (along - side) / Math.SQRT2).toFixed(2);
  const far = (OUTER.x + (along + side) / Math.SQRT2).toFixed(2);
  return {
    crescent: `M${near} ${far}A${OUTER.r} ${OUTER.r} 0 1 1 ${far} ${near}A${HOLLOW.r} ${HOLLOW.r} 0 1 0 ${near} ${far}Z`,
    circle: CIRCLE,
    /** The colours run along this line, from bottom left to top right. */
    crescentLine: { x1: 20, y1: 80, x2: 85, y2: 22 },
    crescentColours: [0.2, 0.36, 0.5, 0.62, 0.78].map(colour),
    circleColours: [0.8, 0.98].map(colour),
  };
})();
