// What the sound does to the photo shown full screen (specs/music-sync: Photos
// react to the sound). A layer drawn over the photo, showing the photo itself:
// with no reaction it looks exactly like what is under it.
import { MAX_RIPPLES, type HeldReaction, type HeldStyle, type PlacedPhoto, type Rgb } from '@kynepix/core';
import { abs, clamp, cos, dFdx, dFdy, exp, float, floor, fract, fwidth, length, max, min, mix, sin, smoothstep, texture as textureNode, uniform, uv, vec2, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

// Three.js has no usable types for composed shader nodes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Styles that change the picture. In the others the camera moves instead. */
const DRAWN = new Set<HeldStyle>(['pop', 'wave', 'burst', 'levels']);
export const isDrawn = (style: HeldStyle) => DRAWN.has(style);

/** Most level bars side by side. */
const BARS = 64;

export class HeldEffect {
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
  private readonly materials = new Map<HeldStyle, THREE.MeshBasicNodeMaterial>();
  private readonly map: N;
  private readonly crop = uniform(new THREE.Vector4(0, 0, 1, 1)) as N;
  /** The photo's width and height, over half its diagonal. */
  private readonly size = uniform(new THREE.Vector2(1, 1)) as N;
  private readonly shown = uniform(0) as N;
  private readonly amount = uniform(0) as N;
  private readonly push = uniform(0) as N;
  private readonly rings = Array.from({ length: MAX_RIPPLES }, () => uniform(new THREE.Vector2(0, 0))) as N[];
  private readonly count = uniform(1) as N;
  private readonly tint = uniform(new THREE.Color()) as N;
  private readonly heights = new Float32Array(BARS);
  private readonly bars = new THREE.DataTexture(this.heights, BARS, 1, THREE.RedFormat, THREE.FloatType);

  constructor(blank: THREE.Texture) {
    this.map = textureNode(blank, uv());
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
  }

  /** shown: how far everything around the photo has faded, and with it how much of this layer shows. */
  show(reaction: HeldReaction, photo: PlacedPhoto, map: THREE.Texture, colors: readonly Rgb[], shown: number) {
    const half = Math.hypot(photo.width, photo.height) / 2;
    this.map.value = map;
    this.crop.value.set(photo.crop.x, photo.crop.y, photo.crop.width, photo.crop.height);
    this.size.value.set(photo.width / half, photo.height / half);
    this.shown.value = shown;
    this.amount.value = reaction.amount;
    this.push.value = reaction.push;
    this.rings.forEach((r, i) => r.value.set(reaction.ripples[i]?.radius ?? 0, reaction.ripples[i]?.height ?? 0));
    if (reaction.style === 'levels') {
      this.count.value = reaction.bars.length;
      this.heights.set(reaction.bars);
      this.bars.needsUpdate = true;
      this.tint.value.setRGB(...lively(colors), THREE.SRGBColorSpace);
    }
    let material = this.materials.get(reaction.style);
    if (!material) this.materials.set(reaction.style, (material = this.make(reaction.style)));
    this.mesh.material = material;
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
  }

  private make(style: HeldStyle): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
    material.colorNode = style === 'pop' ? this.swell() : style === 'wave' ? this.ripples() : style === 'burst' ? this.tiles() : this.levels();
    material.opacityNode = this.shown;
    return material;
  }

  /** Where a point of the photo (0..1, up) is in its texture. Past an edge the photo is mirrored, so none shows. */
  private at(p: N): N {
    const q = (abs((abs(p) as N).oneMinus()) as N).oneMinus();
    return vec2(this.crop.x.add(q.x.mul(this.crop.z)), this.crop.y.add(q.y.oneMinus().mul(this.crop.w)));
  }

  private photo(p: N): N {
    return this.map.sample(this.at(p)).rgb;
  }

  /** The photo out of focus, `levels` halvings less sharp. */
  private soft(p: N, levels: number): N {
    return this.map.sample(this.at(p)).bias(levels).rgb;
  }

  /** The middle of the photo swells towards the viewer, as if the sound pressed on it from behind. */
  private swell(): N {
    const p = uv() as N;
    const from = p.sub(0.5);
    const d = length(from.mul(this.size));
    const k = min(this.push.mul(this.amount), 1.5);
    const dome = exp(d.div(0.55).pow(2).negate());
    const q = from.mul(float(1).sub(k.mul(dome.mul(0.42).add(0.04)))).add(0.5);
    // Light falls on the side of the swelling that faces it.
    const slope = from.mul(this.size).mul(dome).mul(k);
    return this.photo(q).mul(float(1).add(slope.y.sub(slope.x.mul(0.5)).mul(0.9)));
  }

  /** Rings run from the middle to the edges, as on water: they bend the photo and catch the light. */
  private ripples(): N {
    const p = uv() as N;
    const from = p.sub(0.5).mul(this.size);
    const d = max(length(from), 1e-4);
    let bend: N = float(0);
    let light: N = float(0);
    for (const ring of this.rings) {
      const x = d.sub(ring.x);
      // Longer waves behind the front, none far ahead of it.
      const packet = exp(x.div(0.12).pow(2).negate()).mul(ring.y);
      bend = bend.add(sin(x.mul(30)).mul(packet));
      light = light.add(cos(x.mul(30)).mul(packet));
    }
    const strength = min(this.amount, 2);
    const way = from.div(d);
    const q = p.sub(way.mul(bend).mul(strength).mul(0.058).div(this.size));
    // Brighter on the side of a wave that faces the light, from the upper left.
    const facing = way.y.mul(0.6).sub(way.x.mul(0.45)).mul(light).mul(0.5).add(light.mul(0.16));
    // The light on the crests has the photo's own colour.
    const crest = max(light, 0).pow(2).mul(strength);
    return this.photo(q).mul(float(1).add(facing.mul(strength).mul(1.7))).add(this.soft(p, 5).mul(1.4).add(0.035).mul(crest));
  }

  /** The photo breaks into tiles that jump apart and fall back into place. */
  private tiles(): N {
    const p = uv() as N;
    const k = min(this.push.mul(this.amount), 1.6);
    const grid = floor(this.size.mul(5.2).add(0.5)) as N;
    const cell = floor(p.mul(grid)) as N;
    const random = (a: number, b: number) => fract(sin(cell.x.mul(a).add(cell.y.mul(b)).add(1.7)).mul(43758.5));
    const middle = cell.add(0.5).div(grid);
    const own = random(12.99, 78.23).mul(0.6).add(0.4);
    const shrink = k.mul(own).mul(0.36);
    // Outwards, as far as the gap lets it.
    const out = middle.sub(0.5).mul(2);
    const shift = out.add(vec2(random(39.3, 11.1), random(73.1, 52.2)).sub(0.5).mul(0.6)).clamp(-1, 1).mul(shrink).mul(0.5);
    const turn = random(26.6, 17.9).sub(0.5).mul(k).mul(0.45);
    const local = (fract(p.mul(grid)).sub(0.5) as N).sub(shift);
    const turned = vec2(local.x.mul(cos(turn)).sub(local.y.mul(sin(turn))), local.x.mul(sin(turn)).add(local.y.mul(cos(turn)))).div(float(1).sub(shrink));
    const q = middle.add(turned.div(grid));
    const edge = float(0.5).sub(max(abs(turned.x), abs(turned.y)));
    const soft = max(fwidth(local.x.add(local.y)), 1e-4);
    // At rest there are no gaps at all.
    const inside = mix(float(1), smoothstep(0, soft, edge), smoothstep(0, 0.02, k));
    const uvs = this.at(p);
    const piece = this.map.sample(this.at(q)).grad(dFdx(uvs), dFdy(uvs)).rgb;
    const lift = float(1).add(own.sub(0.6).mul(k).mul(0.35));
    const shade = smoothstep(0, 0.16, edge.add(0.16)).mul(0.5).add(0.5);
    return mix(this.soft(p, 5).mul(0.22).mul(shade), piece.mul(lift), inside);
  }

  /** Bars of frosted glass stand along the foot of the photo: the photo itself shows through them, in its own colours. */
  private levels(): N {
    const p = uv() as N;
    const on = smoothstep(0, 0.6, this.amount);
    const aspect = this.size.x.div(this.size.y);
    const across = p.x.sub(0.07).div(0.86).mul(this.count);
    const i = clamp(floor(across), 0, this.count.sub(1));
    const level = textureNode(this.bars, vec2(i.add(0.5).div(BARS), 0.5)).r as N;
    const pitch = aspect.mul(0.86).div(this.count);
    const half = pitch.mul(0.31);
    const foot = float(0.085);
    const tall = min(level.mul(this.amount).mul(0.3), 0.55).add(half.mul(2));
    // Distance to a bar with round ends, in photo heights.
    const x = across.sub(i).sub(0.5).mul(pitch);
    const y = p.y.sub(foot).sub(clamp(p.y.sub(foot), half, tall.sub(half)));
    const d = length(vec2(x, y)).sub(half);
    const aa = max(fwidth(p.y).mul(0.9), 1e-5);
    const bar = smoothstep(aa, aa.negate(), d).mul(on);
    // The same bars, upside down and faint, as on a wet floor.
    const below = foot.sub(p.y).sub(0.006);
    const mirrored = smoothstep(aa, aa.negate(), abs(x).sub(half)).mul(smoothstep(0, 0.004, below)).mul(smoothstep(tall.mul(0.35), 0, below)).mul(0.28).mul(on);

    const up = clamp(p.y.sub(foot).div(tall), 0, 1);
    const glass = this.soft(p, 5).mul(0.5).add(mix(this.tint, vec3(1), up.mul(0.75).add(0.1)).mul(0.62));
    // The photo darkens towards its foot, so that the bars stand out on a bright one too.
    const dusk = smoothstep(0.62, 0, p.y).mul(0.6).mul(on);
    const glow = exp(max(d, 0).mul(-26)).mul(level).mul(0.3).mul(on);
    const ground = this.photo(p).mul(float(1).sub(dusk)).add(this.tint.mul(glow));
    const rim = smoothstep(half.mul(-0.5), 0, d).mul(0.22);
    return mix(mix(ground, this.tint.mul(0.6).add(0.2), mirrored), glass.add(rim), bar.mul(0.86));
  }

  dispose() {
    this.mesh.geometry.dispose();
    for (const m of this.materials.values()) m.dispose();
    this.bars.dispose();
  }
}

/** The liveliest of a photo's main colours, made light enough to glow. */
function lively(colors: readonly Rgb[]): Rgb {
  const vivid = (c: Rgb) => Math.max(...c) - Math.min(...c);
  const best = colors.reduce<Rgb>((a, b) => (vivid(b) > vivid(a) ? b : a), colors[0] ?? [0.7, 0.8, 1]);
  const top = Math.max(...best, 0.01);
  const k = Math.max(1, 0.92 / top);
  return best.map((x) => Math.min(1, x * k * 0.9 + 0.1)) as unknown as Rgb;
}
