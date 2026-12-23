// Tile Flip: a wave of square tiles flips each photo over into the next.
// A Kynepix template (API 1.0). Each tile turns on a spring, simulated in
// update() at fixed steps, so the video is the same at any frame rate.

/** @param {import('@kynepix/template-sdk').Kit} kit */
export default function register(kit) {
  const { THREE, TSL } = kit;
  const { Fn, uniform, uv, vec2, vec3, vec4, texture, select, frontFacing, float } = TSL;

  kit.scene('flip', {
    setup(ctx) {
      const { params } = ctx;
      this.scene = new THREE.Scene();
      this.scene.background = ctx.background;
      this.rows = Math.round(Number(params.tiles));
      this.columns = Math.ceil(this.rows * ctx.aspect);
      const size = 2 / this.rows;
      this.size = size;

      this.from = texture(new THREE.Texture());
      this.to = texture(new THREE.Texture());
      this.fromRect = uniform(new THREE.Vector4());
      this.toRect = uniform(new THREE.Vector4());
      this.fromCrop = uniform(new THREE.Vector4());
      this.toCrop = uniform(new THREE.Vector4());
      const background = vec3(ctx.background.r, ctx.background.g, ctx.background.b);

      // A point of the frame (x, y on the plane z = 0) as the photo shows it at rest.
      const sample = (map, rect, crop, p) => {
        const q = p.sub(rect.xy).div(rect.zw).add(0.5);
        const inside = q.x.greaterThanEqual(0).and(q.x.lessThanEqual(1)).and(q.y.greaterThanEqual(0)).and(q.y.lessThanEqual(1));
        return select(inside, map.sample(crop.xy.add(vec2(q.x, float(1).sub(q.y)).mul(crop.zw))).rgb, background);
      };

      // Every tile is one instance; it knows where it sits at rest from its own attribute.
      const geometry = new THREE.PlaneGeometry(size, size);
      const home = new Float32Array(this.rows * this.columns * 2);
      this.mesh = new THREE.InstancedMesh(geometry, undefined, this.rows * this.columns);
      const m = new THREE.Matrix4();
      let i = 0;
      for (let r = 0; r < this.rows; r++)
        for (let c = 0; c < this.columns; c++, i++) {
          const x = (c - (this.columns - 1) / 2) * size;
          const y = ((this.rows - 1) / 2 - r) * size;
          home.set([x, y], i * 2);
          this.mesh.setMatrixAt(i, m.makeTranslation(x, y, 0));
        }
      geometry.setAttribute('home', new THREE.InstancedBufferAttribute(home, 2));
      const homeNode = TSL.instancedBufferAttribute(geometry.getAttribute('home'));

      const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      material.colorNode = Fn(() => {
        // The front shows the old photo; the back, mirrored by the turn, the new one.
        const local = uv().sub(0.5).mul(size);
        const front = sample(this.from, this.fromRect, this.fromCrop, homeNode.add(local));
        const back = sample(this.to, this.toRect, this.toCrop, homeNode.add(vec2(local.x.negate(), local.y)));
        return vec4(select(frontFacing, front, back), 1);
      })();
      this.mesh.material = material;
      this.scene.add(this.mesh);
      this.angle = new Float32Array(this.rows * this.columns);
      this.speed = new Float32Array(this.rows * this.columns);
      this.matrix = new THREE.Matrix4();
      this.turn = new THREE.Matrix4();
    },

    enter(ctx, move) {
      const set = (node, rect, crop, photo) => {
        node.value = photo.texture;
        rect.value.set(photo.rect.x, photo.rect.y, photo.rect.width, photo.rect.height);
        crop.value.set(photo.crop.x, photo.crop.y, photo.crop.width, photo.crop.height);
      };
      set(this.from, this.fromRect, this.fromCrop, move.from);
      set(this.to, this.toRect, this.toCrop, move.to);
      this.angle.fill(0);
      this.speed.fill(0);
      // When each tile starts to turn: a wave across the frame.
      this.start = new Float32Array(this.angle.length);
      const spread = 0.55;
      for (let r = 0, i = 0; r < this.rows; r++)
        for (let c = 0; c < this.columns; c++, i++) {
          const along = ctx.params.wave === 'centre' ? Math.hypot(c / (this.columns - 1) - 0.5, r / (this.rows - 1) - 0.5) / 0.71 : (c / (this.columns - 1) + r / (this.rows - 1)) / 2;
          this.start[i] = (along * 0.85 + move.random() * 0.15) * spread;
        }
    },

    update(ctx, frame) {
      // A spring towards half a turn once a tile's time has come; it must be settled by the end of the move.
      const stiffness = 90;
      const damping = 2 * Math.sqrt(stiffness) * (1 - Number(ctx.params.bounce) * 0.9);
      for (let i = 0; i < this.angle.length; i++) {
        const target = frame.u >= this.start[i] ? Math.PI : 0;
        this.speed[i] += (stiffness * (target - this.angle[i]) - damping * this.speed[i]) * frame.dt;
        this.angle[i] += this.speed[i] * frame.dt;
      }
    },

    render(ctx, frame) {
      // Near the end every tile lies exactly flat, so the last frame is the next photo at rest.
      const settle = Math.min(1, Math.max(0, (frame.u - 0.9) / 0.1));
      for (let i = 0; i < this.angle.length; i++) {
        const angle = this.angle[i] + (Math.PI - this.angle[i]) * settle;
        const lift = Math.sin(angle) * this.size * 0.6;
        this.matrix.makeTranslation(0, 0, 0).setPosition(this.mesh.geometry.getAttribute('home').getX(i), this.mesh.geometry.getAttribute('home').getY(i), lift);
        this.mesh.setMatrixAt(i, this.matrix.multiply(this.turn.makeRotationY(angle)));
      }
      this.mesh.instanceMatrix.needsUpdate = true;
      ctx.renderer.render(this.scene, ctx.camera);
    },
  });
}
