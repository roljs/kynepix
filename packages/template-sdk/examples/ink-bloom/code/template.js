// Ink Bloom: each photo dissolves into the next through blooming ink.
// A Kynepix template (API 1.0). The app shows the photos at rest; this code
// draws every move from one photo to the next.

/** @param {import('@kynepix/template-sdk').Kit} kit */
export default function register(kit) {
  const { THREE, TSL } = kit;
  const { Fn, uniform, uv, vec2, vec3, vec4, float, texture, mix, smoothstep, select, mx_fractal_noise_float, abs } = TSL;

  kit.scene('bloom', {
    setup(ctx) {
      this.scene = new THREE.Scene();
      this.u = uniform(0);
      this.time = uniform(0);
      this.offset = uniform(new THREE.Vector3());
      const { params } = ctx;
      // Two placeholder textures, replaced at every move.
      this.from = texture(new THREE.Texture());
      this.to = texture(new THREE.Texture());
      this.fromRect = uniform(new THREE.Vector4());
      this.toRect = uniform(new THREE.Vector4());
      this.fromCrop = uniform(new THREE.Vector4());
      this.toCrop = uniform(new THREE.Vector4());
      const background = vec3(ctx.background.r, ctx.background.g, ctx.background.b);

      // A photo as the app shows it at rest: inside its rectangle, the cropped part of the image; outside, the background.
      const photo = (map, rect, crop, p, zoom) =>
        Fn(() => {
          const q = p.div(zoom).sub(rect.xy).div(rect.zw).add(0.5);
          const inside = q.x.greaterThanEqual(0).and(q.x.lessThanEqual(1)).and(q.y.greaterThanEqual(0)).and(q.y.lessThanEqual(1));
          const image = crop.xy.add(vec2(q.x, float(1).sub(q.y)).mul(crop.zw));
          return select(inside, map.sample(image).rgb, background);
        })();

      const material = new THREE.MeshBasicNodeMaterial();
      material.colorNode = Fn(() => {
        const p = uv().sub(0.5).mul(vec2(ctx.aspect * 2, 2));
        const u = this.u;
        // Slowly drifting ink: fractal noise, larger or finer with the setting.
        const n = mx_fractal_noise_float(vec3(p.mul(1.6 / params.size), this.time.mul(params.drift)).add(this.offset), 4, 2, 0.5).mul(0.5).add(0.5);
        const edge = u.mul(1.3).sub(0.15);
        const shown = smoothstep(edge.sub(0.04), edge.add(0.04), n);
        const a = photo(this.from, this.fromRect, this.fromCrop, p, float(1).add(u.mul(0.06)));
        const b = photo(this.to, this.toRect, this.toCrop, p, float(1.06).sub(u.mul(0.06)));
        let color = mix(b, a, shown);
        if (params.glow) {
          const c = new THREE.Color(params.edge);
          const glow = smoothstep(0.06, 0, abs(n.sub(edge))).mul(u.mul(Math.PI).sin()).mul(1.4);
          color = color.add(vec3(c.r, c.g, c.b).mul(glow));
        }
        return vec4(color, 1);
      })();
      this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2 * ctx.aspect, 2), material));
    },

    enter(ctx, move) {
      const set = (node, rect, crop, photo) => {
        node.value = photo.texture;
        rect.value.set(photo.rect.x, photo.rect.y, photo.rect.width, photo.rect.height);
        crop.value.set(photo.crop.x, photo.crop.y, photo.crop.width, photo.crop.height);
      };
      set(this.from, this.fromRect, this.fromCrop, move.from);
      set(this.to, this.toRect, this.toCrop, move.to);
      this.offset.value.set(move.random() * 100, move.random() * 100, 0);
    },

    render(ctx, frame) {
      this.u.value = frame.u;
      this.time.value = frame.t;
      ctx.renderer.render(this.scene, ctx.camera);
    },
  });
}
