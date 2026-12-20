// The colours creatures are painted in (specs/templates/flock: Creatures have
// their own colours). A scheme comes from the template; the main colours of a
// photo can tint it. All mixing happens in OKLab, where equal steps look equal.

/** Red, green and blue as shown on screen (sRGB), 0..1. */
export type Rgb = [number, number, number];
/** Lightness, then the two colour axes. */
type Lab = [number, number, number];

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encoded = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export function toLab(rgb: Rgb): Lab {
  const [r, g, b] = rgb.map(linear) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function fromLab([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb: Rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return rgb.map((c) => encoded(Math.min(1, Math.max(0, c)))) as Rgb;
}

export function parseColor(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
}

/** Colours looked for, for each one kept. */
const GROUPS = 2;

const distance = (p: Lab, q: Lab) => (p[0] - q[0]) ** 2 * 0.5 + (p[1] - q[1]) ** 2 * 2 + (p[2] - q[2]) ** 2 * 2;

/**
 * The main colours of a picture, from the darkest to the lightest: those that
 * cover the most of it, strong colours counting for more than greys. Takes RGBA
 * bytes, best of a copy a few dozen pixels wide. The same pixels always give
 * the same colours.
 */
export function mainColors(rgba: ArrayLike<number>, count: number): Rgb[] {
  const pixels: Lab[] = [];
  for (let i = 0; i + 3 < rgba.length; i += 4) if (rgba[i + 3]! > 127) pixels.push(toLab([rgba[i]! / 255, rgba[i + 1]! / 255, rgba[i + 2]! / 255]));
  if (!pixels.length) return [];
  const mean = (of: Lab[]): Lab => [0, 1, 2].map((k) => of.reduce((s, p) => s + p[k]!, 0) / of.length) as Lab;
  // Start from colours as different as possible, then settle each in the middle of the pixels nearest to it.
  const centres: Lab[] = [];
  const all = mean(pixels);
  const far = pixels.map((p) => distance(p, all));
  const groupsWanted = count * GROUPS;
  while (centres.length < groupsWanted) {
    const next = pixels[far.indexOf(Math.max(...far))]!;
    if (!centres.length) far.fill(Infinity);
    centres.push(next);
    pixels.forEach((p, i) => (far[i] = Math.min(far[i]!, distance(p, next))));
  }
  let weights: number[] = [];
  for (let round = 0; round < 8; round++) {
    const groups: Lab[][] = centres.map(() => []);
    for (const p of pixels) {
      let best = 0;
      for (let c = 1; c < centres.length; c++) if (distance(p, centres[c]!) < distance(p, centres[best]!)) best = c;
      groups[best]!.push(p);
    }
    groups.forEach((g, c) => {
      if (g.length) centres[c] = mean(g);
    });
    weights = groups.map((g, c) => g.length * (0.05 + Math.hypot(centres[c]![1], centres[c]![2])));
  }
  const main = centres.map((c, i) => ({ c, weight: weights[i]! })).sort((p, q) => q.weight - p.weight);
  return main.slice(0, count).map(({ c }) => c).sort((p, q) => p[0] - q[0]).map(fromLab);
}

/** Darkest a colour taken from a photo gets, so that no creature disappears against the background. */
const DARKEST = 0.36;
/** How much of the template's light and dark stays when the photo decides the colours, so that patterns stay readable. */
const CONTRAST = 0.45;

/** A colour scheme tinted by a photo's main colours: 0 leaves it as it is, 1 takes the photo's colours. Dark parts take its dark colours, light parts its light ones. */
export function tintScheme(scheme: readonly Rgb[], main: readonly Rgb[], influence: number): Rgb[] {
  if (!main.length || influence <= 0) return scheme.map((c) => [...c] as Rgb);
  const own = scheme.map(toLab);
  const byLight = own.map((_, i) => i).sort((i, j) => own[i]![0] - own[j]![0]);
  const out: Rgb[] = [];
  byLight.forEach((i, rank) => {
    const o = own[i]!;
    const p = toLab(main[Math.round((rank / Math.max(1, scheme.length - 1)) * (main.length - 1))]!);
    const light = Math.max(Math.min(o[0], DARKEST), p[0] + (o[0] - p[0]) * CONTRAST);
    const k = influence;
    const mix = (n: 0 | 1 | 2, to: number) => o[n] + (to - o[n]) * k;
    // Mixing opposite colours makes grey; keep the mix as colourful as its parts.
    const [a, b] = [mix(1, p[1]), mix(2, p[2])];
    const wanted = Math.hypot(o[1], o[2]) * (1 - k) + Math.hypot(p[1], p[2]) * k;
    const boost = Math.min(2, wanted / Math.max(1e-6, Math.hypot(a, b)));
    out[i] = fromLab([mix(0, light), a * boost, b * boost]);
  });
  return out;
}
