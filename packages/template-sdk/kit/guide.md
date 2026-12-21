# Kynepix template kit, version {{VERSION}}

This document is everything needed to write a template for Kynepix. It is written for AI models as much as for people: read all of it before you write anything. It is the same document at `{{URL}}`.

Kynepix makes videos from photos. The user adds photos and, if they like, music. A **template** decides how the video looks: where the photos are, and how the video moves from one photo to the next. The app shows each photo full screen for a while (a **hold**), then a **move** takes the video to the next photo. Templates come as single `.kxt` files that anyone can share and import.

There are two kinds of template:

- **Data only.** A `template.json` that uses one of the app's built-in layouts and tunes it. Small, safe, and enough for many ideas.
- **With code.** A `template.json` whose layout is `scene`, plus JavaScript that draws every move with Three.js. Anything you can draw in a frame is possible: particles, shaders, 3D, simulations.

When someone asks you for a Kynepix template, answer with **one complete template in text form** (section 5), and nothing they have to fix by hand.

## 1. The package

A `.kxt` file is a ZIP archive with these files, and no others:

| Path | Required | What it is |
|---|---|---|
| `manifest.json` | yes | Who made it, which version, what it needs (below). |
| `template.json` | yes | The template itself (section 2). |
| `code/template.js` | with code | One JavaScript module, everything in one file (section 3). |
| `assets/…` | no | Sounds, pictures, 3D models and other files the template uses, such as `assets/whoosh.wav` or `assets/tree.glb`. |
| `preview.webp`, `preview.png`, `preview.jpg`, `preview.mp4` | no | A picture or a short clip shown with the template. |
| `README.md`, `LICENSE` | no | For people. |

Limits: 50 MB in all, 2000 files, 4 MB of code. Paths use `/`, letters, digits, `.`, `_` and `-` only.

### manifest.json

```json
{
  "format": "kxt/1",
  "id": "ink-bloom",
  "name": "Ink Bloom",
  "version": "1.0.0",
  "description": "Each photo dissolves into the next through blooming ink.",
  "author": { "name": "Your name", "url": "https://example.com" },
  "license": "MIT",
  "api": "1.0",
  "code": true
}
```

- `format`: always `"kxt/1"`.
- `id`: kebab-case (`a-z`, `0-9` and single `-`). It must equal `template.json`'s `id`, and must not be the id of a built-in template ({{BUILTINS}}).
- `version`: `x.y.z`, equal to `template.json`'s `version`. A file with the same id and a new version replaces the old one.
- `description`: up to 400 characters; `name` up to 60.
- `author.url`, `license`: optional. `app`: optional lowest Kynepix version, `x.y.z`.
- `api`: the template API the code is written for. This kit describes `"1.1"`; use `"1.0"` if the code does not call `ctx.model`, so that older apps can run it too.
- `code`: `true` exactly when there is `code/template.js`.

## 2. template.json

A template is JSON that the app checks against a schema (section 7.2 has all of it). Every template has these parts:

```json
{
  "formatVersion": "1.5.0",
  "id": "my-template",
  "version": "1.0.0",
  "name": "My Template",
  "description": "One or two sentences on how it looks.",
  "photoCount": { "min": 5, "max": 200 },
  "layout": { "kind": "scene", "scene": "author.my-template/main", "params": {} },
  "choreography": { "kind": "shuffled-tour", "order": "shuffle", "maxAdjacentFraction": 0.5, "holdFill": 1,
                    "flight": { "pullBack": 1, "arcHeight": 0, "overshoot": 0, "roll": 0 } },
  "motion": { "palette": [{ "kind": "none", "weight": 1, "strength": 0 }], "energyResponse": { "min": 1, "max": 1 }, "stiffness": 1, "damping": 1 },
  "timing": { "minHold": 1.5, "hold": { "min": 2, "max": 3 }, "move": { "min": 1.6, "max": 2.6 }, "suggestedLength": 60 },
  "quality": { "high": { "surfaceResolution": 8, "shadows": false }, "medium": { "surfaceResolution": 8, "shadows": false }, "low": { "surfaceResolution": 8, "shadows": false } },
  "settings": [],
  "sounds": []
}
```

- `formatVersion`: `"1.5.0"`.
- `photoCount`: `min` at least 5, `max` at most 200.
- `layout`: where the photos are (below).
- `choreography`: the order of the photos. `order` is `shuffle`, `date-taken`, `date-modified` or `sequence`. With a `scene` layout, keep `flight` as above: your code draws the moves.
- `motion`: how a built-in surface moves under the photos. With a `scene` layout keep it as above.
- `timing`, in seconds: `minHold` is the shortest a photo stays; `hold` the time when there is time to spare; `move` how long a move takes; `suggestedLength` the video length without music (15 to 600). The user may set the hold; the music may set the pace; your code is told each move's duration.
- `quality`: for built-in layouts; with `scene`, keep it as above.

Many numbers may be a fixed value, a range `{ "min": 2, "max": 3 }` or a list `{ "choices": [2, 3, 5] }`: the app picks from it with the video's seed.

### Layouts

`scene` is for templates with code:

```json
"layout": { "kind": "scene", "scene": "yourname.my-template/main", "params": { "speed": 1, "tint": "#ffaa00", "glow": true } }
```

- `scene`: `<namespace>/<name>`, each part kebab-case, the namespace with one dot, such as `alice.aurora/drift`. Your code registers `<name>` (`drift`). Use your name and the template's id as the namespace.
- `params`: numbers, strings (up to 200 characters) and booleans that your code reads as `ctx.params`. Settings change them.

One photo is on screen at a time: during holds the app shows it, centred and as large as the frame allows. During each move your code draws every frame.

The built-in layouts, for templates without code (see the schema for their fields, and the example *Paper Cuts*):

| kind | What it is |
|---|---|
| `packed-plane` | All photos on one sheet that bends, waves and folds; the camera flies across it. |
| `mobile` | Photos hang from a sculpture of arms that turns in the air. |
| `stairs` | A staircase of photos the camera climbs. |
| `nested` | Each photo is inside the one before: an endless zoom. |
| `flock` | Photos fly as a flock of creatures that gather into each photo. |
| `stage` | One photo at a time, turning into the next in pieces: `flip`, `swirl`, `burst` or `ribbon`. |
| `cloud` | One photo at a time, coming apart into particles that drift into the next. |

### Settings

Settings are the controls the user sees. Each one writes values into the template, by a dotted `path`, before the video is planned. For a `scene`, the path is usually `layout.params.<name>`.

```json
"settings": [
  { "kind": "slider", "id": "speed", "label": "Speed", "ends": ["Slow", "Fast"], "min": 0.2, "max": 3, "step": 0.1, "default": 1, "path": "layout.params.speed", "group": "Motion" },
  { "kind": "switch", "id": "glow", "label": "Glow", "default": true, "path": "layout.params.glow", "group": "Look" },
  { "kind": "color", "id": "tint", "label": "Tint", "default": "#ffaa00", "path": "layout.params.tint", "group": "Look" },
  { "kind": "choice", "id": "shape", "label": "Shape", "default": "round",
    "options": [ { "value": "round", "label": "Round", "set": { "layout.params.shape": "round" } },
                 { "value": "square", "label": "Square", "set": { "layout.params.shape": "square" } } ] }
]
```

- `id`: kebab-case, different for each setting. `label`: up to 40 characters.
- `slider`: `default` between `min` and `max`; `ends` name the two ends.
- `switch`: `default` true or false. `color`: `default` like `#1a2b3c` (lower-case hex).
- `choice`: two or more options; each sets one or more paths. `default` is one of the values.
- `group` (optional, up to 30 characters): settings with the same group are shown together under that name.
- Every value a setting can take must still make a valid template. The app checks each option and both ends of each slider.

### Sounds

A template may have sounds of its own: files in `assets/`, and rules for when they play. The app plays them in the preview and mixes them into the exported video, below the music and inside its fades. The user can turn them off; with music they start off.

```json
"sounds": [
  { "file": "assets/whoosh.wav", "on": "move-start", "offset": 0, "gain": 0.6, "every": 1 }
]
```

- `on`: `video-start`, `move-start`, `move-end`, `hold-start` or `beat` (beats of the music, when the app found them).
- `offset`: seconds after the moment (−3 to 3). `gain`: 0 to 1. `every`: only every n-th moment.
- Use WAV, MP3, M4A or OGG; keep each short. In the text form, a sound is a `base64` block.

## 3. Code

`code/template.js` is one JavaScript module. Its **default export** is a function that receives the kit and registers scenes:

```js
/** @param {import('@kynepix/template-sdk').Kit} kit */
export default function register(kit) {
  const { THREE, TSL } = kit;
  kit.scene('main', {
    setup(ctx) { /* once: make the scene, materials, meshes */ },
    enter(ctx, move) { /* a move begins: its photos are move.from and move.to */ },
    update(ctx, frame) { /* optional: one fixed step of a simulation */ },
    render(ctx, frame) { /* draw this frame with ctx.renderer */ },
  });
}
```

### Rules of the module

1. Exactly one `export default`, and no other exports. Put it at the top level, and never refer to it by its own name elsewhere.
2. **No `import` statements.** Everything is in this one file. Three.js is `kit.THREE` (the WebGPU build, `three/webgpu`) and its shader language is `kit.TSL` (`three/tsl`).
3. It runs in a sandbox: a worker in a frame with no origin. There is no `document`, `window`, DOM, network (`fetch`, `WebSocket`, `importScripts` all fail), storage, `eval` or `new Function`. Do not try to reach anything outside.
4. Plain modern JavaScript (ES2022). No TypeScript, no JSX.

### The life of a scene

- `setup(ctx)` once, before the first move. May be `async`.
- For each move: `enter(ctx, move)` before its first frame. Then, for each frame the app wants at time `t` into the move: `update(ctx, frame)` once for every step of 1/60 s up to `t`, in order (also for frames that are skipped), then `render(ctx, frame)`. When the app jumps back, it calls `enter` again and replays the steps.
- `leave(ctx, move)` when a move is done, `dispose(ctx)` at the end; both optional.
- `this` in these methods is your definition object: keep state on it.

### What a scene is told

`ctx` (all moves): `renderer` (a `THREE.WebGPURenderer` the size of the video), `camera`, `width`, `height`, `aspect`, `quality` (`high`, `medium`, `low`), `params` (after the user's settings), `background` (a `THREE.Color`), `random()` (seeded), `seed`, `backend` (`webgpu` or `webgl2`), `asset(path)` (a file of the package in `assets/`, as an `ArrayBuffer`) `texture(path)` (a picture of the package as a texture; load it in `setup`) and `model(path)` (a 3D model, below).

`move`: `from` and `to` photos, `duration` in seconds, `seed`, `random()`. Each photo has `texture` (a `THREE.Texture`, sRGB), its pixel `width` and `height`, `rect` and `crop` (below).

`frame`: `t` seconds into the move, `u` from 0 to 1 through it, `dt` (1/60), `music: { level, beat }` (0 to 1, or 0 without music).

### Where things are

`ctx.camera` looks down the −z axis at the plane z = 0, and sees it **2 units high** and **2 × aspect units wide**, centred on 0. With this camera:

- A photo at rest is the rectangle `rect` on the plane z = 0: centre `(rect.x, rect.y)`, size `rect.width` × `rect.height`.
- The part of the image shown is `crop` (`x`, `y`, `width`, `height` from 0 to 1, from the top left). To show the photo exactly as the app does, map a point of the rectangle to image coordinates `crop.x + qx * crop.width`, `crop.y + (1 − qy) * crop.height`, where `qx`, `qy` go from 0 to 1 across the rectangle (left to right, bottom to top).
- Textures are not flipped: texture coordinate v = 0 is the top row of the image.
- Outside the rectangle the frame is `ctx.background`.

### The promises your code keeps

1. **Edges.** At `u = 0` the frame must look exactly like `move.from` at rest, and at `u = 1` like `move.to` at rest. The app blends the first and last 5% of a move with the photos at rest, so small differences do not show, but a picture that is far off at the edges looks like a jump. Ease everything in and out.
2. **The same video every time.** A frame depends only on the move, `t` and the settings. Use `ctx.random`, `move.random` or `kit.seeded(seed)` for randomness (`Math.random` is seeded too). Use `frame.t` for time: never TSL's `time` or `deltaTime` nodes, never clocks. Keep simulations in `update`, and leave `render` free of changes to state.
3. **Speed.** A frame should take under 30 ms at 1080p on an ordinary laptop. Draw less at lower `ctx.quality`. A frame that takes more than 8 s ends the template's code: the video then goes on with the photos alone.
4. **Failure stays yours.** An error ends only your code; the user is told. Test every setting's ends.

### Drawing with Three.js and TSL

The renderer is `WebGPURenderer`. In the sandbox it usually draws with WebGL 2, so:

- Use **node materials**: `MeshBasicNodeMaterial`, `MeshStandardNodeMaterial`, `MeshPhysicalNodeMaterial`, `PointsNodeMaterial`, `SpriteNodeMaterial`, `LineBasicNodeMaterial`. Shaders are TSL nodes set on `material.colorNode`, `positionNode`, `opacityNode`, `emissiveNode`. Classic `ShaderMaterial` and GLSL strings do not work.
- Compute shaders (`Fn(...)().compute(n)`, `renderer.compute`) need WebGPU: check `ctx.backend` and have another way, such as simulating on the CPU in `update` and drawing with `InstancedMesh`.
- Common TSL: `Fn`, `uniform`, `uv`, `vec2`, `vec3`, `vec4`, `float`, `int`, `texture(t).sample(uv)`, `mix`, `smoothstep`, `step`, `clamp`, `select(cond, a, b)`, `sin`, `cos`, `abs`, `pow`, `length`, `distance`, `dot`, `normalize`, `fract`, `floor`, `mx_noise_float`, `mx_fractal_noise_float`, `mx_worley_noise_float`, `positionLocal`, `positionWorld`, `normalWorld`, `instanceIndex`, `instancedBufferAttribute`, `attribute`, `frontFacing`, `screenUV`. Node methods chain: `a.mul(b).add(c)`, `x.greaterThan(0.5)`, `.and()`, `.or()`.
- Change a uniform's `.value` in `render` or `enter`; set a texture node's `.value` to a photo's texture.
- Render targets: `new THREE.RenderTarget(w, h)`, `ctx.renderer.setRenderTarget(rt)`, then back to `null`. Read one in TSL with `texture(rt.texture)`.
- Draw with `ctx.renderer.render(scene, camera)`; any camera works, but `ctx.camera` shows the photos at rest.
- Keep objects between frames; make them in `setup` or `enter`, not in `render`.

### 3D models

There are three ways to get a 3D object. Build it from Three.js geometries in code (best for simple or repeated shapes, and the only way that fits the text form). Read numbers of your own from a file with `ctx.asset` into a `BufferGeometry`. Or, with `"api": "1.1"`, load a glTF 2.0 model:

```js
async setup(ctx) {
  const { scene, animations } = await ctx.model('assets/tree.glb');
  scene.scale.setScalar(0.5);
  this.scene.add(scene);
  this.mixer = new THREE.AnimationMixer(scene);
  if (animations[0]) this.mixer.clipAction(animations[0]).play();
},
render(ctx, frame) {
  this.mixer.setTime(frame.t); // never mixer.update with a clock
  ctx.renderer.render(this.scene, ctx.camera);
},
```

- One `.glb` with its textures inside is simplest. A `.gltf` finds its buffers and pictures by their paths beside it in `assets/`. Pictures are PNG, JPEG or WebP.
- Export **without** Draco, Meshopt or KTX2 compression: their decoders cannot run in the sandbox, and the template stops with an error that says so.
- Materials arrive as node materials, so you can set `colorNode` and the like. Metal and glass need something to reflect: set `scene.environment`, for example with `new THREE.PMREMGenerator(ctx.renderer).fromScene(…)` in `setup`.
- Keep models light: under about 300,000 triangles in view and textures of 2048 pixels or less. Repeat an object with `InstancedMesh`.
- Only include models you may share, and name their authors in `README.md`.

## 4. How a move should feel

- Start from the photo exactly as it is, end on the next exactly as it is.
- A move lasts 1 to 6 seconds. Most of the change should be in the middle; ease the ends.
- Both photos are worth seeing: show the first at the start and the second at the end, whatever happens between.
- Settings should change something that people see. Give sliders ends that make sense, and defaults that look good.

## 5. The text form

A model in a chat often cannot make a ZIP file. The text form is the same package as Markdown: each file is a fenced code block whose info string ends with `file=<path>`. Text between blocks is ignored. Binary files, such as sounds, are blocks whose language is `base64`.

````text
```json file=manifest.json
{ … }
```

```json file=template.json
{ … }
```

```js file=code/template.js
export default function register(kit) { … }
```

```base64 file=assets/tick.wav
UklGRi…
```
````

- Use a longer fence (four backticks) if a file contains three backticks.
- Save it as `<id>.kxt.md`, or paste it into Kynepix: **Template → Add a template → Or paste a template’s text**. The `kxt` command turns it into a `.kxt` file: `kxt pack`, `kxt text`, `kxt check`, `kxt unpack`.
- Answer with every file in full: never leave out parts or write "…".

## 6. Checklist

Before you answer, check each of these:

1. `manifest.json` and `template.json` agree on `id` and `version`; the `id` is new and kebab-case.
2. `formatVersion` is `"1.5.0"`, `api` is `"1.1"` if the code calls `ctx.model` and `"1.0"` otherwise, `photoCount.min` is at least 5.
3. With code: `"code": true`, `layout.kind` is `"scene"`, and the name after the slash in `layout.scene` is registered with `kit.scene`.
4. The code has exactly one `export default`, no `import`, no other exports, and no use of `document`, `window`, `fetch` or timers.
5. Every `params` value a setting writes exists in `layout.params` with the same type.
6. Every setting's default lies within it; every option or end makes a valid template.
7. Every sound's `file` is in the package, under `assets/`.
8. Frames at `u = 0` and `u = 1` look exactly like the photos at rest (`rect`, `crop`, background).
9. Nothing depends on the clock or unseeded randomness; simulations step in `update`.
10. Node materials and TSL only; WebGL 2 works.
11. Every file is complete, in the text form of section 5.

## 7. Reference

### 7.1 The API, as TypeScript types

```ts
{{API_TYPES}}
```

### 7.2 The JSON Schema of template.json

```json
{{SCHEMA}}
```

## 8. Examples

Each example is a complete template in the text form. Copy what you need.

{{EXAMPLES}}
