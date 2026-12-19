# Design

## Context

The repository is empty apart from OpenSpec. See proposal.md for motivation and scope, and the specs in this change for the required behavior.

Constraints that shape the approach:

- **Windows first**, Mac second (built and tested on GitHub-hosted macOS runners until a real Mac is available), then web and phones in a later change. The desktop should use the GPU to the full; phones may be degraded.
- **Everything runs on the device.** No servers, no accounts, no network needed.
- **The preview must match the export**, and the same project must re-export the same video.
- **Engine-neutral core.** Everything up to the scene plan, and the simulation itself, must run with no rendering engine, so it can be tested headless and survive a future move to a native engine.

## Goals / Non-Goals

**Goals:**
- A layered architecture where templates, planning, music analysis and simulation are plain TypeScript with no DOM or GPU dependency.
- A thin renderer adapter that only draws the world state the core computes.
- Frame-exact, faster- or slower-than-real-time export with hardware video encoding on Windows.
- Automated tests for every spec scenario that does not need a human eye, runnable in CI.

**Non-Goals:**
- Rigid-body physics (needed first by the Mobile template; see Decision 4).
- Mac, web and phone packaging, and the low quality tiers they need (beyond declaring the scaling settings in the template format).
- Code signing and auto-update.

## Decisions

### 1. Monorepo with an engine-neutral core

```
kynepix/
  packages/
    core/            pure TypeScript; no DOM, no GPU, no Three.js
      template/        schema, validation, catalog loading
      plan/            seeded planner: layout, visit order, camera, motion, timing
      sim/             deterministic simulation: world state at time t
      music/           decoding-agnostic analysis: beats, tempo, energy
      project/         project model, serialization, migrations
    renderer-three/  adapter: world state -> Three.js scene; preview + frame capture
    templates/       built-in template JSON files (collage-plane.json)
  apps/
    desktop/         Electron shell: UI, file access, export, storage
```

The boundary is enforced by lint rules: `core` may not import from the other packages, the DOM or any engine. pnpm workspaces, TypeScript in strict mode, Vite for the UI, Vitest for unit tests, Playwright for UI and rendering tests.

*Alternatives:* a single package (simpler, but the engine-neutral rule would rest on discipline alone); Rust core compiled to WASM (portable to a native engine without porting, but a second language and toolchain for a personal project, with no proven need yet).

### 2. Data flow: plan once, then sample the simulation at any time

```
 template.json --+
 photos (meta) --+--> PLANNER --> scene plan (JSON) --> SIMULATOR --> world state(t)
 seed ----------+     (core)        layout,              (core)        camera pose,
 music analysis +                   keyframes,          fixed step     tile transforms,
                                    motion events       + snapshots    plane vertices
                                                                            |
                                         +----------------------------------+
                                         v                                  v
                                  PREVIEW (renderer)                 EXPORT (renderer)
                                  wall-clock t, drops frames         t = frame / fps, exact
```

The renderer never decides anything; it asks the simulator for the world state at time `t` and draws it. Preview and export therefore share every decision, which is how *Preview matches export* is met. Preview quality settings (resolution scale, effects) change only how the state is drawn.

### 3. Seeded randomness with independent streams

One project seed feeds a small, fast seeded PRNG (PCG32). Independent sub-streams are derived by hashing the seed with a label: `layout`, `order`, `move/<n>`, `motion/<n>`. Re-rolling a single move stores an override seed for `move/<n>` and `motion/<n>` only, so nothing else in the plan changes (*Re-roll a single camera move*). Re-rolling the video replaces the project seed and clears overrides; the previous seed and overrides are kept on an undo stack. `Math.random` is banned in `core` by lint rule.

### 4. Physics: deterministic simulation in the core, fixed time step

- **Deformable surfaces** (Collage Plane's tilt, bend, ripple and warp) use a damped elastic membrane: the plane is a grid of particles, each held by a spring to its rest height and coupled to its neighbours, driven by forces from the plan's motion events. This is cloth-like behavior, which a rigid-body engine like Rapier does not provide. It is a few hundred lines of plain TypeScript, which keeps it in the engine-neutral core.
- **Coarse physics grid:** the simulation uses about 48 cells along the collage's long side, whatever the output resolution. The renderer interpolates it across its own finer mesh (the template's quality tier), so physics cost does not grow with 4K output.
- **Fixed time step** of 1/240 s, independent of preview or export frame rate.
- **Each move simulates from rest** *(revised during implementation)*. The spec requires the plane to be calm at the start of every hold, so the surface's state during a move never depends on earlier moves. Forces act during the first 70% of a move and the surface is faded exactly flat by its end. The state at time `t` is therefore reached by simulating at most one move, about 500 steps, from its start. Playback reuses the running simulation; a seek backwards restarts the move. This replaces the originally planned 2-second snapshot cache: it is simpler, it bounds the cost of every seek, and it gives the same state whether you play or seek (*Deterministic physics*).
- **Rigid bodies (Rapier)** are not used by Collage Plane, so integrating Rapier is deferred to the Mobile template change. The simulator's interface (`stateAt(t)`, snapshot/restore) is designed so a Rapier-backed solver fits behind it; Rapier's deterministic build and its snapshot serialization map directly onto it.
- **Camera motion** is computed in the core too: a curved path (cubic spline through pull-back and approach points) sampled with an easing profile, plus a critically damped spring for the overshoot-and-settle on arrival.

*Alternative considered:* simulate the plane with Rapier using many small rigid tiles joined by springs. Rejected: heavier, less smooth than a particle grid, and a poor fit for continuous ripples.

### 5. Template format: JSON with a schema generated from TypeScript

Templates are JSON validated against a schema defined once in TypeScript with Zod; a JSON Schema file is generated from it for editor autocompletion. Any numeric or enum field may be a fixed value, a `{ "min", "max" }` range or a `{ "choices": [...] }` list, resolved by the planner from the seed. The format names behaviors (`"layout": { "kind": "packed-plane" }`, `"motion": { "kind": "ripple" }`), never engine objects. Each `kind` is implemented once in the core, and later templates mostly combine existing kinds with new parameters. `formatVersion` uses semver; the loader accepts the same major version and migrates older supported versions.

### 6. Collage packing

The collage uses a justified-rows layout (as in photo gallery apps): photos are split into rows whose heights are adjusted so each row fills the collage width exactly, with tile aspect ratios kept within the 25 percent crop bound from the spec. The seed shuffles which photos go in which row, and the number of rows is chosen so the overall rectangle approaches the video's aspect ratio. Visit order is a seeded shuffle with a rejection step that limits adjacent-tile visits.

### 7. Rendering adapter (Three.js)

Three.js `WebGPURenderer`, which falls back to WebGL2 automatically; no usable WebGL2 leads to the "cannot render" message. The plane is a subdivided mesh whose vertices come from the simulator each frame. Photos are uploaded as textures with mipmaps.

**GPU memory:** 100 full-size photos would not fit on many GPUs. Each photo is decoded once to a capped working size (longest edge 2048 px) for the collage. When a photo is about to be featured at a high export resolution, a full-resolution texture is loaded for it and released afterwards.

### 8. Photo decoding

- JPEG and PNG: decoded by Chromium (`createImageBitmap`) with EXIF orientation applied.
- HEIC: Chromium cannot decode it, so HEIC files are decoded in a worker with libheif compiled to WebAssembly.
- EXIF metadata (orientation, capture date for templates that order by date): `exifr`.
- Decoding happens in the Electron renderer and worker threads only; files are read through Electron's main process with no copies made.

### 9. Music analysis

Audio is decoded to PCM by Chromium's Web Audio `decodeAudioData` (Electron ships the MP3/AAC codecs). Analysis then runs in the core on raw PCM, so it is engine- and platform-neutral:

- onset strength by spectral flux;
- tempo by autocorrelation of the onset signal;
- beat positions by dynamic-programming beat tracking;
- energy as smoothed RMS.

A confidence score below a threshold marks the track as having no reliable beat (*Weak or missing beat*). Results are cached in the project keyed by a hash of the audio file. Tests use synthetic click tracks with known beat times.

*Alternative:* Essentia.js offers ready-made beat tracking, but its AGPL license and size are poor fits; the algorithms needed are well known and testable.

### 10. Export pipeline (decided by an early spike)

The export renders frame `n` at `t = n / fps` into an offscreen canvas at the output resolution, then encodes. Two candidate encoders:

| | A. WebCodecs (preferred) | B. Bundled FFmpeg (fallback) |
|---|---|---|
| Where | Electron renderer | Electron main process, frames piped in |
| Hardware encoding | Chromium uses the Windows Media Foundation encoders (NVIDIA, Intel, AMD) | NVENC / QSV / AMF |
| Muxing | MP4 muxer library (Mediabunny) | FFmpeg |
| Reuse on web/phones later | yes | desktop only |
| Cost | small | large binary, licensing review (LGPL build) |

The spike (tasks section 1) measures 1080p30 and 4K60 throughput and confirms AAC audio encoding through WebCodecs on Windows. If AAC encoding is unavailable, audio is encoded by FFmpeg while video stays on WebCodecs.

**Preset availability** is probed with `VideoEncoder.isConfigSupported` for each resolution and frame rate at startup. Slow-but-possible presets get an estimate from a short timed benchmark.

**No partial files:** export writes to a temporary file in the destination folder and renames it on success; cancel and failure delete it.

### 11. Projects on disk

Each project is a folder under the app's data directory holding `project.json` (versioned schema), the cached music analysis and a thumbnail. Photos and music are referenced by absolute path plus a fingerprint (size, modified time, hash of the first 64 KB) used to find moved files when relinking a folder. Saves are debounced (about 1 second) and atomic (write temporary file, then rename).

### 12. UI

React, inside Electron, with four screens: Projects, Photos, Template & Music, and Preview & Export. The UI talks to `core` directly and to the file system through a narrow, typed preload bridge (context isolation on, Node integration off).

### 13. Testing strategy

- **core:** Vitest unit tests for each spec scenario: plan determinism (serialized plan comparison), visit rules, duration rules, re-roll isolation, beat alignment within one frame, packing bounds, seek-versus-play state equality.
- **Golden plans:** a fixed set of photo metadata, seeds and click tracks with committed expected plans; any change to a plan is a visible diff.
- **Rendering:** Playwright screenshot tests of chosen frames with WebGL2 in headless Chromium, compared within a tolerance.
- **Export:** an integration test exports a short video and checks resolution, frame count, duration and the presence of audio with `ffprobe`.
- **CI:** GitHub Actions on Windows (main target) and Ubuntu (headless core and rendering tests); a macOS job is added in the platform change.

## Risks / Trade-offs

- [WebCodecs AAC encoding or 4K60 throughput falls short on Windows] → The spike is the first task; FFmpeg is a ready fallback for audio, video or both.
- [GPU memory with 100 photos at 4K] → Capped working textures plus on-demand full-resolution textures for the featured photo (Decision 7); a 100-photo 4K export is part of the performance checks.
- [Simulation too slow when seeking far into long videos] → Each move simulates from rest, so a seek costs at most one move of simulation on a coarse grid, wherever it lands.
- [Plans change when code changes, breaking reproducible re-export across app versions] → The spec only promises it for the same app version; golden plans make unintended changes visible; the project stores the app and template versions it was planned with.
- [Physics feel is subjective] → Motion parameters live in the template JSON so they can be tuned without code changes; a debug panel shows the parameters for the current move.
- [HEIC decoding through WebAssembly is slow for many photos] → Decode once in workers at import, in parallel, and cache the working-size image.
- [Electron app size (~100+ MB)] → Accepted for a personal desktop app in exchange for a consistent Chromium on Windows and Mac.
- [Unsigned Windows installer triggers SmartScreen warnings] → Accepted for personal use; code signing can be added later.

## Migration Plan

Not applicable: this is the first change. Distribution is an unsigned Windows installer (NSIS via electron-builder) attached to GitHub Releases.

## Open Questions

- App icon and visual identity: deferrable; does not affect the specs or the architecture.
- Exact preset estimate wording and the benchmark length: tune during implementation.
