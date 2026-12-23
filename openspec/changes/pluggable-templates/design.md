## Context

Today a template is a JSON file that names behaviours from a fixed vocabulary: `layout.kind`, `flight.kind`, motion kinds. Each behaviour is code in two places: the engine-neutral core (planning, simulation) and the Three.js renderer. The app builds a plan once (visits, holds, moves, music, slides) and then asks the simulator for the state of the world at any time, which the renderer draws. Preview and export draw the same frames because everything depends only on the plan and the time.

The desktop app runs in a sandboxed Electron window; the web app is a static site that keeps everything on the device. Neither has a server.

Goals: anyone can make a template, by hand or by asking an AI, share it as one file, and add new behaviours with code. Templates run on desktop and web without a new build. A template cannot harm the user, their files or their privacy, and cannot break what a Kynepix video promises.

## Decisions

### 1. A template is a package: definition, code and assets in one file
A `.kxt` file is a ZIP archive:

| Entry | What it is |
|---|---|
| `manifest.json` | id, name, version, author, licence, description, minimum app version, template API version, what the code needs (WebGPU, WebGL2), a content hash |
| `template.json` | the template as today: settings, timing, quality tiers, and behaviours by kind |
| `code/template.js` | optional: one ES module, already bundled, that registers behaviours |
| `assets/…` | optional: images, models, fonts, sounds, data, read through the API |
| `sounds.json` | optional: sounds and when they play (see Decision 9) |
| `preview.webp` / `preview.mp4` | picture and short loop shown in the template picker |
| `LICENSE`, `README.md` | optional |

A ZIP is one file people can mail or post, opens with any tool, and lets assets stay binary. Limits: 50 MB, 2,000 entries, no paths outside the archive, nothing executable other than the one module.

*Alternatives:* a single JSON with base64 assets (larger, slow to parse, no streaming); a folder (not one file).

### 2. Behaviours plug into the existing vocabulary
A template's code does not replace the app; it registers behaviours that its `template.json` names, the way built-in kinds are named now. Kinds from a package are namespaced, such as `alice.aurora/layout`. A package can register:

| Behaviour | Runs | Gives |
|---|---|---|
| `layout` | once, when planning | where each photo lives |
| `flight` | once per move, when planning | the camera path, and any data the move needs |
| `world` | at any time t | the state of the world: where photos and objects are |
| `scene` | in the renderer | the 3D objects, materials and passes it draws; it is told the state for each frame |
| `transition` | during a move | a scene used only between two photos, as Point Cloud uses |
| `reaction` | during holds | how the held photo reacts to the sound |
| `sound` | once, when planning | sounds of its own and when they play |

The app keeps everything that is not template-specific: visit order, holds and moves, music pacing, slides, fades, safe areas, exports. A data-only template (no code) still works exactly as today. A package may mix its own behaviours with built-in ones.

*Alternative:* the template owns the whole video and returns frames. That is the most freedom, but every template would have to redo timing, music and slides, and the app could not promise anything about the result.

### 3. Code runs in a sandboxed worker, and so does every built-in template
The renderer and the simulator move into a **render worker** that draws on an `OffscreenCanvas` with WebGPU or WebGL2. The worker is started from a sandboxed frame without an origin, under a content security policy that allows no network (`connect-src 'none'`), and in Electron from a session whose every request is refused. Inside it, a template can use the API, its own assets and the photos it is given, nothing else: no files, no projects, no network, no storage, no app bridge, no DOM.

Built-in templates run there too, through the same API. One path to test, and the built-ins prove that the API is enough. The worker hands finished frames to the window (for the preview) or to the encoder (for the export) as `VideoFrame`s; nothing else comes out.

What a template can see is the photos of the project that uses it. Sending them anywhere is impossible because the sandbox has no way out but frames. The import dialog says so in plain words.

*Alternatives:* code in the page (one bug or bad template reaches projects and files); WebAssembly only (safe, but no GPU access and hard to write); a node graph like TouchDesigner's (safe and shareable, but a large editor to build first, and less powerful; it could later become a template written with this API).

### 4. The app guarantees the promises; templates cannot break them
- **Holds belong to the app.** While a photo is held, the app draws it itself, full screen and exact, with the reactions. A template draws only moves and what fades around a hold. The first and last frame of each move are checked against the held photo.
- **Determinism.** A template gets a seeded random generator and time from the app. `Math.random`, `Date` and `performance.now` are replaced in the sandbox. Steps of a simulation are fixed, as Point Cloud does, so preview, jumps and export agree.
- **Check on import.** The app plans and draws the template with sample photos at several sizes and settings: plans are valid, moves begin and end on the photo, frames are never dark, jumps give the same frame, it is fast enough for the preview on this device. A template that fails is not installed, with the reason.
- **Watchdog.** A frame that takes too long, an error, or running out of memory stops the worker. The preview shows a message and offers another template; the app and the project are unaffected. An export stops with an error rather than producing a broken video.

### 5. A versioned API, small and typed
Templates declare the API they were written for, such as `"api": "1.2"`. The app supports every minor version of its major version, and the last major version through an adapter. The API gives:

- the plan, the photo sizes and the template's settings, already resolved;
- the seeded random generator, easing, noise, and the core's maths helpers;
- Three.js and TSL, provided by the app (templates do not bundle their own, so versions always match and packages stay small);
- the photos as textures, its own assets, and the music's analysis (beats, loudness);
- `quality` (high, medium, low) and whether the device draws without a graphics card.

The kit (`@kynepix/template-sdk`) has the types, a template to start from, and a command: `kxt dev | check | pack`. `check` runs the same checks as import, headless.

### 6. Settings stay data, with a few more kinds
The app draws all settings, so templates look and behave like the rest of the studio and need no UI code. Kinds today: choice and slider. New: on and off, colour, and a group that folds. A setting still names the field it changes; with code, the template also receives the resolved settings.

### 7. Built-in, imported and in development
- **Built-in** templates are packages bundled with the app. They can be exported, then shared or changed and imported as a new template with another id.
- **Imported** templates are stored by the app: on the desktop in its data folder, on the web in the browser's private storage. A newer version of the same id replaces the old one after asking; projects keep working.
- **Development mode** (desktop): the app loads a folder and reloads it on every save, showing errors next to the preview.

### 8. Projects and missing templates
A project already records `templateId` and `templateVersion`. It also records the package's hash. When a project's template is missing, the project still opens, its photos and settings intact, and says which template it needs and who made it. When the version differs, the project uses the installed one and says so.

### 9. Sound of its own
A template may bring sounds: a whoosh as photos fly, a chime as one lands, a bed of ambience. Sounds are assets; the template's `sound` behaviour says, when the video is planned, which sound plays when and how loud, and may follow the plan's beats. The app mixes them with the music, the same way in the preview and the export, so the code never touches audio at run time. Sounds stay under the song's level and follow its fades. The studio has a switch and a volume for the template's sounds, off by default when there is music. A template that is all sound and no new pictures is allowed.

### 10. An AI kit at one address
Anyone can ask a capable AI model to "make me a Kynepix template that …, using https://kynepix.web.app/kit/". That address is enough.

**What is there.** `https://kynepix.web.app/kit/` serves one Markdown document, `index.md`, also at `/kit/llms.txt` and linked from `/llms.txt`, following the llms.txt convention. It is self-contained, so a model that can read one page has everything:

1. What Kynepix does, and what a template is and is not allowed to do.
2. The `.kxt` format and the text form (below), with limits.
3. The whole template API as TypeScript declarations, generated from the kit's own types.
4. The definition's JSON Schema, and every built-in behaviour and setting kind.
5. Rules that the check enforces (holds, determinism, no network, frame time), each with the reason, so a model does not fight them.
6. Three complete examples: data only, a scene with code, and a transition with particles and sound. Each one is a working text-form template that can be pasted into the app.
7. A checklist to go through before answering, and the answer's format.

It stays under about 60,000 words, so it fits in a model's context with room to work. Older versions remain at `/kit/v1/` and so on; `/kit/` is always the latest.

**Text form.** A model in a chat can write text but often not a ZIP file. The app therefore also imports a `.kxt.md` file, or the same text pasted into the import dialog: a Markdown file whose fenced blocks are the package's entries (`manifest.json`, `template.json`, `code/template.js`, and small assets as base64 or drawn by code). Importing it makes a normal `.kxt`. Models that can run code may build the ZIP directly; the kit explains both.

**Kept correct.** The kit is built from the template kit's types, schema and examples on every build of the web app, so it cannot drift from what the app accepts. CI imports every example in the document and runs the import checks on it. Asking AI models in CI to build templates from the address alone is left out for now: it costs money per run and needs provider keys. It can be added later without changing the kit.

**Public and plain.** The kit is static files served by the same hosting as the web app: no account, no cookies, plain text with `Content-Type: text/markdown`, open to any reader (`Access-Control-Allow-Origin: *`), and allowed for crawlers. It contains nothing about users.

*Alternatives:* a documentation website with many pages (models often read only the first page they are given); a JSON-only definition for models (cannot express new behaviours); an AI built into the app (needs accounts, keys and a server, and ties templates to one provider).

### 11. Phones
Phones import templates with code. When the check finds a template too slow for the device, the import dialog says so, and the preview starts at a lower quality.

### 12. A shared project carries its template
Whenever a project is saved as a file to be opened elsewhere, the file includes its template's `.kxt`, built-in or imported. Opening such a project installs the template through the same import dialog and checks; if a template with the same id is already installed, the newer one is kept and the project says which it uses. Exporting projects as files does not exist yet (moving projects between devices was out of scope so far); this decision fixes how it will treat templates, and the project file itself is designed in its own change.

### 13. As built (first version)
The spike and the implementation changed some of the decisions above. Where they differ, this section is what the app does.

- **Package.** `manifest.json` has `format` (`kxt/1`), id, name, version, description, author, licence, `app`, `api` (`1.0`) and `code`; there is no `sounds.json`, since sounds are rules in `template.json` (below). Paths are limited to the files of Decision 1, entries are read with limits before they are unpacked, and `.kxt` files are written the same byte for byte from the same package.
- **Only code runs in the sandbox.** The app's own templates keep drawing in the page with the existing renderer, so nothing they do changed or slowed down. A template with code names a `scene` layout (`author.package/name`); the core plans it like a template that shows one photo at a time, and during each move the code draws the frame, which the app lays over its own.
- **The sandbox.** A frame with `sandbox="allow-scripts"` and its own security policy (`default-src 'none'`, `connect-src 'none'`, `worker-src blob:`) starts a classic worker from a blob: module workers do not start in a frame without an origin. The frame's one script is inline, allowed by its hash in the app's policy, because Electron refuses `file://` scripts from such a frame. Inside, `fetch`, `WebSocket`, `importScripts`, `eval` and storage all fail. WebGPU is not available there, so the worker draws with Three.js's WebGPURenderer on WebGL 2; frames come back as transferred `ImageBitmap`s.
- **The template's module** is rewritten into a classic script (its one `export default` becomes an assignment), so it has no imports; Three.js and TSL come from the app's runtime bundle, which is loaded only when a template with code is used.
- **Determinism.** `Math.random` is seeded and `Date.now` and `performance.now` follow the frame's time; `update` runs in fixed steps of 1/60 s, and jumping back replays the move from its start.
- **Edges.** Rather than checking each move's first and last frame on import (Decision 4), the app blends the first and last 5% of every move with the photos at rest, so a move always begins and ends on its photo, whatever the code draws.
- **Checks on import** are the ones that need no drawing: manifest, schema with every setting's values, a plan, the code's form, the files it names. Drawing checks (dark frames, speed on this device) are left for later; the watchdog (30 s to start, 8 s a frame, any error) stops a template that fails while it runs, the preview says so and goes on with the photos, and an export stops.
- **Phones** import templates with code after a warning, and draw them at low quality, without measuring the device first.
- **Sounds** are rules in `template.json` (`on`: video start, move start or end, hold start, beat; offset, gain, every), turned into a list of sounds when the video is planned. The preview plays them with Web Audio, the export mixes them into the soundtrack below 0.8 of full scale, inside the music's fades.
- **Settings** gain `switch`, `color` and `group`; `group` shows settings together under a heading, without folding.
- **Assets.** The code reads its package's `assets/` as bytes (`ctx.asset`) or pictures as textures (`ctx.texture`).
- **Models** (API 1.1, a new minor version since it only adds). `ctx.model` reads glTF 2.0 with Three.js's own loader, whose requests for buffers and pictures are replaced by reads from the package, since the sandbox has no network. Draco, Meshopt and KTX2 need WebAssembly, which the sandbox's policy does not allow, so models that use them are refused with that reason. Materials become node materials. Packages of the app's own templates still say API 1.0, since they need nothing newer.
- **The kit command** `kxt` has `pack`, `check`, `text` and `unpack`. `kxt dev` is the desktop app's development mode, which watches a folder.
- **The AI kit** is `packages/template-sdk/kit/guide.md` with the API's types, the schema and the three examples (data only; a shader; a simulation with a sound) put in by `scripts/kit.mjs` when the web app is built. It is about 5,600 words.
- **Not in this change:** Point Cloud and the other built-ins as packages with code (they can be saved as data-only packages, with their kinds); layouts, flights and reactions from code; the API adapter for an earlier major version (there is none yet); and projects saved as files, which will carry their template as Decision 12 says, in the change that adds them.

## Risks / Trade-offs

- **Moving the renderer into a worker** is the largest piece of work, and Safari's support for WebGPU in workers is recent. Mitigation: a spike first; WebGL2 in workers works in every supported browser.
- **The template sees the photos.** It cannot send them anywhere, but it can draw them in any way, including in ways the user did not expect. Mitigation: the preview before export, and the import dialog says who made the template.
- **A misbehaving template can use a lot of GPU** and make the computer slow while the preview runs. Mitigation: the watchdog, and quality tiers.
- **Three.js versions.** Templates use the app's Three.js. A major Three.js update could break templates; the API's major version changes with it, and the adapter keeps the old one working for a while.
- **Templates written by AI** may look poor even when they pass every check. Mitigation: the preview before export; the kit's examples set a standard; the checks reject broken ones.
- **Text form and size.** Large assets do not fit in a pasted text. Mitigation: the text form is for small templates; larger ones need the ZIP, built by a model that runs code or by the kit's command.
- **Authenticity.** Without signatures anyone can claim to be anyone. Signing can come later without changing the format (a `signature` entry).

## Migration Plan

1. Spike: renderer and one built-in template in a sandboxed worker, on desktop and web, with export.
2. Behaviour registry in the core and renderer; built-in kinds registered through it.
3. Package format, import and export of data-only templates (all built-ins except those with their own code can be exported this way).
4. Code in packages; port one built-in template with code (Point Cloud) to the API, then the others.
5. Checks on import, watchdog, development mode, kit.
6. Sound of templates.
7. AI kit: generated document, text form, publishing with the web app, CI checks.

Each step ships on its own and keeps every existing project working.

## Open Questions

None at the moment.
