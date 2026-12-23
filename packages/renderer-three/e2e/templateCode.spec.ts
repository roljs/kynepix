// Templates whose own code draws the moves (specs/template-runtime), on real frames, without a graphics card.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

type Options = Parameters<typeof window.harness.init>[0];
const example = new URL('../../template-sdk/examples/ink-bloom/', import.meta.url);
const ink = { template: JSON.parse(readFileSync(new URL('template.json', example), 'utf8')) as Record<string, unknown>, code: readFileSync(new URL('code/template.js', example), 'utf8') };
const base: Options = { pkg: ink, photos: 6, length: 40, seed: 7, width: 320, height: 180, forceWebGL: true };

/** A template that draws with the given code; its scene is "test.probe/probe". */
const probe = (code: string) => ({ template: { ...ink.template, id: 'probe', layout: { kind: 'scene', scene: 'test.probe/probe', params: {} }, settings: [] }, code });

test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => window.harness?.ready === true);
  await page.evaluate(() => {
    const view = document.getElementById('view') as HTMLCanvasElement;
    const frames = new Map<string, Uint8ClampedArray>();
    Object.assign(window, {
      snap: async (name: string, t: number) => {
        await window.harness.renderAt(t);
        const c = new OffscreenCanvas(view.width, view.height).getContext('2d')!;
        c.drawImage(view, 0, 0);
        frames.set(name, c.getImageData(0, 0, view.width, view.height).data);
      },
      gap: (a: string, b: string) => {
        const [x, y] = [frames.get(a)!, frames.get(b)!];
        let sum = 0;
        for (let i = 0; i < x.length; i++) sum += Math.abs(x[i]! - y[i]!);
        return sum / x.length;
      },
      centre: (name: string) => {
        const f = frames.get(name)!;
        const i = (90 * 320 + 160) * 4;
        return [f[i], f[i + 1], f[i + 2]];
      },
    });
  });
});

declare global {
  interface Window {
    snap(name: string, t: number): Promise<void>;
    gap(a: string, b: string): number;
    centre(name: string): number[];
  }
}

const init = (page: Page, options: Options = {}) => page.evaluate((o) => window.harness.init(o), { ...base, ...options });

// Scenario: Behaviours from code; Promises kept by the app (the photos at rest belong to the app)
test('draws the moves with its own code, starting and ending as the photos at rest', async ({ page }) => {
  expect((await init(page)).ok).toBe(true);
  const r = await page.evaluate(async () => {
    const out = [];
    for (const m of window.harness.plan()!.moves.slice(0, 2)) {
      await window.snap('restA', m.start - 0.001);
      await window.snap('startA', m.start + 0.001);
      await window.snap('middle', (m.start + m.end) / 2);
      await window.snap('endB', m.end - 0.001);
      await window.snap('restB', m.end + 0.001);
      out.push({ start: window.gap('restA', 'startA'), end: window.gap('endB', 'restB'), fromA: window.gap('middle', 'restA'), fromB: window.gap('middle', 'restB') });
    }
    return { out, failures: window.harness.failures() };
  });
  expect(r.failures).toEqual([]);
  for (const m of r.out) {
    expect(m.start).toBeLessThan(0.5);
    expect(m.end).toBeLessThan(0.5);
    expect(m.fromA).toBeGreaterThan(5);
    expect(m.fromB).toBeGreaterThan(5);
  }
});

// Scenario: Always correct (every example of the AI kit draws its moves)
const examples = new URL('../../template-sdk/examples/', import.meta.url);
for (const name of readdirSync(examples).filter((d) => readdirSync(new URL(`${d}/`, examples)).includes('code')))
  test(`the example ${name} draws its moves with edges at rest`, async ({ page }) => {
    const dir = new URL(`${name}/`, examples);
    const pkg = { template: JSON.parse(readFileSync(new URL('template.json', dir), 'utf8')) as unknown, code: readFileSync(new URL('code/template.js', dir), 'utf8') };
    expect((await init(page, { pkg })).ok).toBe(true);
    const r = await page.evaluate(async () => {
      const m = window.harness.plan()!.moves[0]!;
      await window.snap('rest', m.start - 0.001);
      await window.snap('start', m.start + 0.001);
      for (let t = m.start + 0.02; t < m.end; t += 0.1) await window.harness.renderAt(t);
      await window.snap('middle', (m.start + m.end) / 2);
      await window.snap('end', m.end - 0.001);
      await window.snap('after', m.end + 0.001);
      return { start: window.gap('rest', 'start'), end: window.gap('end', 'after'), moved: window.gap('middle', 'rest'), failures: window.harness.failures() };
    });
    expect(r.failures).toEqual([]);
    expect(r.start).toBeLessThan(0.5);
    expect(r.end).toBeLessThan(0.5);
    expect(r.moved).toBeGreaterThan(5);
  });

// Scenario: Same video every time
test('draws the same frame every time, whether played through or jumped to', async ({ page }) => {
  await init(page);
  const r = await page.evaluate(async () => {
    const m = window.harness.plan()!.moves[1]!;
    const t = m.start + (m.end - m.start) * 0.6;
    for (let x = m.start + 0.01; x < t; x += 1 / 30) await window.harness.renderAt(x);
    await window.snap('played', t);
    await window.snap('elsewhere', window.harness.plan()!.moves[0]!.start + 1);
    await window.snap('jumped', t);
    await window.snap('again', t);
    return { jump: window.gap('played', 'jumped'), again: window.gap('jumped', 'again') };
  });
  expect(r.again).toBe(0);
  expect(r.jump).toBeLessThan(0.5);
});

// Scenario: Sandbox
test('the code cannot reach the network, storage or the app', async ({ page }) => {
  const code = `
export default function register(kit) {
  const reached = [];
  const tryIt = async (name, f) => { try { await f(); reached.push(name); } catch {} };
  kit.scene('probe', {
    async setup(ctx) {
      await tryIt('fetch', () => fetch('https://example.com/'));
      await tryIt('fetch app', () => fetch(location.origin === 'null' ? 'http://localhost:5174/' : location.origin));
      await tryIt('websocket', () => new Promise((ok, no) => { const w = new WebSocket('ws://localhost:5174/'); w.onopen = ok; w.onerror = no; }));
      await tryIt('indexedDB', () => new Promise((ok, no) => { const r = indexedDB.open('x'); r.onsuccess = ok; r.onerror = no; }));
      await tryIt('importScripts', () => importScripts('http://localhost:5174/main.ts'));
      await tryIt('eval', () => eval('1'));
      await tryIt('parent', () => { if (typeof parent !== 'undefined' || typeof document !== 'undefined') return; throw 0; });
      this.color = reached.length ? 0xff0000 : 0x00ff00;
    },
    render(ctx) {
      ctx.renderer.setClearColor(this.color, 1);
      ctx.renderer.clear();
    },
  });
}`;
  await init(page, { pkg: probe(code) });
  const r = await page.evaluate(async () => {
    const m = window.harness.plan()!.moves[0]!;
    await window.snap('middle', (m.start + m.end) / 2);
    return { centre: window.centre('middle'), failures: window.harness.failures() };
  });
  expect(r.failures).toEqual([]);
  expect(r.centre).toEqual([0, 255, 0]);
});

// Scenario: Behaviours from code, as the preview plays in real time: what is on screen, not a frame drawn on request
test('while the preview plays, the screen shows the template\'s picture during a move', async ({ page }) => {
  const green = `export default (kit) => kit.scene('probe', { render(ctx) { ctx.renderer.setClearColor(0x00ff00, 1); ctx.renderer.clear(); } });`;
  expect((await init(page, { pkg: probe(green) })).ok).toBe(true);
  const m = await page.evaluate(() => window.harness.plan()!.moves[0]!);
  await page.evaluate((t) => window.harness.preview.seek(t), m.start - 0.2);
  // The clock runs five times slower, so that a slow machine can take its screenshot before the move is over.
  // The screen still refreshes at its own pace, which is what this test is about.
  await page.evaluate(() => {
    const now = performance.now.bind(performance);
    const from = now();
    performance.now = () => from + (now() - from) / 5;
  });
  await page.evaluate(() => window.harness.preview.play());
  // The middle of the move, where the template's picture covers the frame.
  const middle = [m.start + 0.3 * (m.end - m.start), m.start + 0.7 * (m.end - m.start)];
  await expect.poll(() => page.evaluate(() => window.harness.preview.status().time), { timeout: 60_000, intervals: [20] }).toBeGreaterThan(middle[0]!);
  const shot = await page.locator('#view').screenshot();
  const time = await page.evaluate(() => window.harness.preview.status().time);
  await page.evaluate(() => window.harness.preview.pause());
  expect(time).toBeLessThan(middle[1]!);
  const centre = await page.evaluate(async (png) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    c.drawImage(image, 0, 0);
    return [...c.getImageData(image.width >> 1, image.height >> 1, 1, 1).data.slice(0, 3)];
  }, shot.toString('base64'));
  expect(centre).toEqual([0, 255, 0]);
  expect(await page.evaluate(() => window.harness.failures())).toEqual([]);
});

// Scenario: Settings changed while the preview draws
for (const [name, params] of [
  ['another value', (i: number) => ({ step: i })],
  ['the same value again', () => ({ step: 0 })],
] as const)
  test(`changing a setting while a frame is being made keeps the transitions: ${name}`, async ({ page }) => {
    // Slow to start and to draw, so that changes come at every stage of both.
    const code = `
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default (kit) => kit.scene('probe', {
  async setup() { await wait(120); },
  async enter() { await wait(60); },
  render(ctx) { ctx.renderer.setClearColor(0x00ff00, 1); ctx.renderer.clear(); },
});`;
    await init(page, { pkg: probe(code), frameLimitMs: 1500 });
    const values = Array.from({ length: 24 }, (_, i) => params(i));
    const r = await page.evaluate(async (values) => {
      const moves = window.harness.plan()!.moves;
      const middle = (i: number) => (moves[i % 3]!.start + moves[i % 3]!.end) / 2;
      const left: Promise<void>[] = [];
      for (const [i, v] of values.entries()) {
        left.push(window.harness.preview.seek(middle(i)));
        await new Promise((ok) => setTimeout(ok, i * 25));
        window.harness.changeParams(v);
      }
      await window.harness.preview.seek(middle(1));
      // Past the time a frame may take: nothing left behind may fail by then.
      await new Promise((ok) => setTimeout(ok, 2000));
      const settled = await Promise.race([Promise.all(left).then(() => true), new Promise((ok) => setTimeout(ok, 500, false))]);
      await window.snap('middle', middle(2));
      return { settled, centre: window.centre('middle'), failures: window.harness.failures(), frames: document.querySelectorAll('iframe').length };
    }, values);
    expect(r).toEqual({ settled: true, centre: [0, 255, 0], failures: [], frames: 1 });
  });

// Scenario: Settings changed after a failure
test('a template whose code stopped is tried again when a setting changes', async ({ page }) => {
  // Fails once per start, when told to; the same settings then have to start it afresh.
  const code = `
export default (kit) => kit.scene('probe', {
  render(ctx, frame) {
    if (frame.move.index === 0) throw new Error('broken on purpose');
    ctx.renderer.setClearColor(0x00ff00, 1); ctx.renderer.clear();
  },
});`;
  await init(page, { pkg: probe(code) });
  const r = await page.evaluate(async () => {
    const [a, b] = window.harness.plan()!.moves;
    await window.harness.preview.seek((a!.start + a!.end) / 2);
    window.harness.changeParams({});
    await window.snap('middle', (b!.start + b!.end) / 2);
    return { centre: window.centre('middle'), failures: window.harness.failures().length };
  });
  expect(r).toEqual({ centre: [0, 255, 0], failures: 1 });
});

// Scenario: Behaviours from code (the package's own files)
test('the code reads its own assets, and nothing else', async ({ page }) => {
  const code = `
export default (kit) => kit.scene('probe', {
  async setup(ctx) {
    const text = new TextDecoder().decode(ctx.asset('assets/data.txt'));
    const picture = await ctx.texture('assets/dot.png');
    this.color = text === 'hello' && picture.image.width === 1 && ctx.asset('assets/none') === undefined ? 0x00ff00 : 0xff0000;
  },
  render(ctx) { ctx.renderer.setClearColor(this.color, 1); ctx.renderer.clear(); },
});`;
  // A 1 x 1 PNG.
  const dot = [...Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')];
  await init(page, { pkg: { ...probe(code), files: { 'assets/data.txt': [...Buffer.from('hello')], 'assets/dot.png': dot } } });
  const r = await page.evaluate(async () => {
    const m = window.harness.plan()!.moves[0]!;
    await window.snap('middle', (m.start + m.end) / 2);
    return { centre: window.centre('middle'), failures: window.harness.failures() };
  });
  expect(r.failures).toEqual([]);
  expect(r.centre).toEqual([0, 255, 0]);
});

/** A glTF model: a square 4 units wide with a green picture, that an animation moves aside in its second second. */
function squareModel(kind: 'glb' | 'gltf', change: Record<string, unknown> = {}): Record<string, number[]> {
  // A 1 x 1 green PNG.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M/wHwAEAQH/cetH5QAAAABJRU5ErkJggg==', 'base64');
  const floats = (...n: number[]) => Buffer.from(new Float32Array(n).buffer);
  const parts = [floats(-2, -2, 0, 2, -2, 0, 2, 2, 0, -2, 2, 0), floats(0, 1, 1, 1, 1, 0, 0, 0), Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3]).buffer), floats(0, 1, 2), floats(0, 0, 0, 0, 0, 0, 50, 0, 0), png];
  let at = 0;
  const views = parts.map((p) => {
    const view = { buffer: 0, byteOffset: at, byteLength: p.length };
    at += Math.ceil(p.length / 4) * 4;
    return view;
  });
  const bin = Buffer.alloc(at);
  parts.forEach((p, i) => p.copy(bin, views[i]!.byteOffset));
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'square' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, extensions: { KHR_materials_unlit: {} } }],
    textures: [{ source: 0 }],
    images: [kind === 'glb' ? { bufferView: 5, mimeType: 'image/png' } : { uri: 'pictures/green.png' }],
    animations: [{ channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }], samplers: [{ input: 3, output: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-2, -2, 0], max: [2, 2, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
      { bufferView: 3, componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [2] },
      { bufferView: 4, componentType: 5126, count: 3, type: 'VEC3' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: at, ...(kind === 'gltf' ? { uri: 'square.bin' } : {}) }],
    extensionsUsed: ['KHR_materials_unlit'],
    ...change,
  };
  const text = JSON.stringify(json);
  if (kind === 'gltf') return { 'assets/models/square.gltf': [...Buffer.from(text)], 'assets/models/square.bin': [...bin], 'assets/models/pictures/green.png': [...png] };
  const padded = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4));
  const word = (...n: number[]) => Buffer.from(new Uint32Array(n).buffer);
  return { 'assets/models/square.glb': [...Buffer.concat([word(0x46546c67, 2, 28 + padded.length + bin.length, padded.length, 0x4e4f534a), padded, word(bin.length, 0x004e4942), bin])] };
}

const modelCode = (path: string) => `
export default (kit) => kit.scene('probe', {
  async setup(ctx) {
    const { THREE } = kit;
    const model = await ctx.model('${path}');
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xff0000);
    this.scene.add(model.scene);
    this.mixer = new THREE.AnimationMixer(model.scene);
    this.mixer.clipAction(model.animations[0]).play();
    if (!model.scene.getObjectByName('square').material.isNodeMaterial) throw new Error('not a node material');
  },
  // The first half of the move shows the start of the animation, the second half its end.
  render(ctx, frame) { this.mixer.setTime(frame.u < 0.5 ? 0.5 : 1.99); ctx.renderer.render(this.scene, ctx.camera); },
});`;

// Scenario: A model with its pictures and movement
for (const kind of ['glb', 'gltf'] as const)
  test(`a .${kind} model of the package is drawn with its picture, and moves with its animation`, async ({ page }) => {
    await init(page, { pkg: { ...probe(modelCode(`assets/models/square.${kind}`)), files: squareModel(kind) } });
    const r = await page.evaluate(async () => {
      const m = window.harness.plan()!.moves[0]!;
      await window.snap('before', m.start + 0.4 * (m.end - m.start));
      await window.snap('after', m.start + 0.6 * (m.end - m.start));
      return { before: window.centre('before'), after: window.centre('after'), failures: window.harness.failures() };
    });
    expect(r.failures).toEqual([]);
    expect(r.before).toEqual([0, 255, 0]);
    expect(r.after).toEqual([255, 0, 0]);
  });

// Scenario: A model that cannot be read
for (const [name, files, reason] of [
  ['compressed', squareModel('glb', { extensionsUsed: ['KHR_draco_mesh_compression'] }), 'uses Draco compression'],
  ['without its picture', Object.fromEntries(Object.entries(squareModel('gltf')).filter(([p]) => !p.endsWith('.png'))), 'needs "assets/models/pictures/green.png", which is not in the package'],
  ['of another kind', { 'assets/models/square.glb': [...Buffer.from('not a model')] }, 'is not a glTF 2.0 file'],
] as const)
  test(`a model ${name} is refused with the reason`, async ({ page }) => {
    const kept: Record<string, number[]> = { ...files } as never;
    await init(page, { pkg: { ...probe(modelCode(`assets/models/square.${'assets/models/square.gltf' in kept ? 'gltf' : 'glb'}`)), files: kept } });
    const failures = await page.evaluate(async () => {
      const m = window.harness.plan()!.moves[0]!;
      await window.snap('middle', (m.start + m.end) / 2);
      return window.harness.failures();
    });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(reason);
  });

// Scenario: Failures stay contained
for (const [name, code, limit] of [
  ['a frame that never ends', `export default (kit) => kit.scene('probe', { render() { for (;;) {} } });`, 1500],
  ['code that does not run', `export default (kit) => { kit.scene('probe', { render() {} }); };\nthis is not javascript`, 8000],
  ['code that throws', `export default (kit) => kit.scene('probe', { render() { throw new Error('broken on purpose'); } });`, 8000],
  ['a scene that is not there', `export default (kit) => kit.scene('other', { render() {} });`, 8000],
] as const)
  test(`${name} ends the template's part, and the video goes on with the photos`, async ({ page }) => {
    await init(page, { pkg: probe(code), frameLimitMs: limit });
    const r = await page.evaluate(async () => {
      const [a, b] = window.harness.plan()!.moves;
      await window.snap('first', (a!.start + a!.end) / 2);
      // Later frames are drawn at once, with the photo at rest.
      const started = performance.now();
      await window.snap('later', b!.start + 0.3 * (b!.end - b!.start));
      await window.snap('rest', b!.start - 0.01);
      return { failures: window.harness.failures(), ms: performance.now() - started, same: window.gap('later', 'rest') };
    });
    expect(r.failures).toHaveLength(1);
    expect(r.ms).toBeLessThan(1000);
    expect(r.same).toBeLessThan(0.5);
  });
