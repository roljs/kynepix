# Kynepix

Kynepix turns your photos into videos. Your photos are laid out in a 3D world, and a camera flies between them while the world bends, ripples and tilts. If you add music, it sets the pace: the camera moves on the beat, cuts quickly in loud passages and lingers in quiet ones. Everything runs on your computer: no account, no cloud, and your photos never leave the device.

The first version is a Windows desktop app (macOS next, phones later), with eight templates: **Collage Plane**, **Kinetic Mosaic**, **Assembly Point**, **Mobile**, **Endless Stairs**, **Infinite Zoom**, **Flock** and **Shapeshifter**.

## Using the app

1. **New project.** Projects are saved automatically on this computer.
2. **Photos.** Add 5 to 100 photos (JPEG, PNG or HEIC) one by one or a whole folder. Your original files are never changed. Show them shuffled, by date taken or by date modified (photos that don't say when they were taken use their modified date), and pin a photo to come first or last.
3. **Template, pace and music.** Select a template to see it play with placeholder pictures, and change its settings: the shape of the collage, how high the camera flies, how strongly things move, and so on. Add, if you like, an MP3, M4A/AAC or WAV track: the video then lasts as long as the song, and the music decides how long each photo is shown and when the camera moves. Without music, you set how long each photo stays full screen (1 to 10 s), and the video is as long as your photos need, or the length you choose (15 s to 10 min).
4. **Preview & Export.** Play the preview, re-roll the whole video or a single camera move (with undo), then choose the aspect ratio (16:9, 9:16, 1:1), resolution (720p to 4K) and frame rate (24 to 60 fps) and export an MP4. Presets this computer cannot encode are shown as unavailable; slow ones show an estimated export time.

If you move your photos, the project lists the missing files and finds them again when you point it at their new folder.

## Developing

You need Node.js 22 and pnpm 10 (`corepack enable` gives you the pinned pnpm).

```bash
pnpm install
```

```bash
pnpm build
```

Run the desktop app (after `pnpm build`):

```bash
pnpm --filter @kynepix/desktop start
```

Checks, as CI runs them on Windows and Linux:

```bash
pnpm lint
```

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm test:e2e
```

`pnpm test` runs the unit tests (core, renderer, desktop main process). `pnpm test:e2e` runs the Playwright tests: the renderer harness in Chromium and the desktop app in Electron. On Linux without a display, prefix it with `xvfb-run -a`. The end-to-end tests check exported files with `ffprobe`/`ffmpeg` when they are installed.

Build the Windows installer (on Windows, after `pnpm build`); it is written to `apps/desktop/release/`:

```bash
pnpm --filter @kynepix/desktop dist
```

CI also builds the installer, installs it silently, launches the installed app and keeps the installer as a build artifact.

### Layout

| Path | What it is |
| --- | --- |
| `packages/core` | Engine-neutral TypeScript core: template format and validation, seeded randomness, scene planning, camera and surface simulation, music analysis, project model. No graphics, DOM or Node APIs (enforced by lint). |
| `packages/renderer-three` | Draws the core's world state with Three.js (WebGPU, falling back to WebGL2), the real-time preview player, and frame-exact MP4 export (WebCodecs through Mediabunny). |
| `packages/templates` | Built-in templates as JSON data, and the generated template JSON Schema. See `docs/template-format.md`. |
| `apps/desktop` | The Electron app: main process (files, projects, export writing), preload bridge, React UI. |
| `spikes/export-spike` | The export benchmark that chose the encoder path (`docs/decisions/export-encoder.md`). |

## Specs first

This project uses [OpenSpec](https://github.com/Fission-AI/OpenSpec) for spec-driven development: behaviour is agreed in specs under `openspec/` before code is written, and tests name the spec scenarios they check.

- `openspec/specs/`: the current source-of-truth specifications
- `openspec/changes/`: proposed changes (proposal, design, spec deltas, tasks)

```bash
npm i -g @fission-ai/openspec
```

```bash
openspec list
```

```bash
openspec validate --all
```
