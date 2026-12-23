# Kynepix

Kynepix turns your photos into videos. Your photos are laid out in a 3D world, and a camera flies between them while the world bends, ripples and tilts. If you add music, it can set the pace, with quick cuts in loud passages and longer looks in quiet ones, and make your photos move with the sound. Everything runs on your own device: no account, no cloud, and your photos never leave the device.

It runs as a desktop app on Windows and Mac, and as a web app in the browser, also on phones. It has nine templates: **Collage Plane**, **Kinetic Mosaic**, **Assembly Point**, **Mobile**, **Endless Stairs**, **Infinite Zoom**, **Flock**, **Shapeshifter** and **Point Cloud**. More can be added from `.kxt` files, which anyone can write, by hand or by asking an AI model to follow <https://kynepix.web.app/kit/>; a template may bring code that draws its moves, which runs in a sandbox with no way to reach your files or the internet.

## Using the app

1. **New project.** Projects are saved automatically on this computer.
2. **Photos.** Add 5 to 200 photos (JPEG, PNG or HEIC) one by one or a whole folder. Your original files are never changed. Show them shuffled, by date taken or by date modified (photos that don't say when they were taken use their modified date), and pin a photo to come first or last.
3. **Template, pace and music.** Select a template to see it play with placeholder pictures, and change its settings: the shape of the collage, how high the camera flies, how strongly things move, and so on. Add, if you like, an MP3, M4A/AAC or WAV track: the video then lasts as long as the song, and the music decides how long each photo is shown and when the camera sets off. Choose **My own timing** if you would rather set that yourself: the song then stops with the video, or repeats until the video ends. With your own timing, and without music, you set how long each photo stays full screen (1 to 10 s), and the video is as long as your photos need, or the length you choose (15 s to 10 min).
4. **Preview & Export.** Play the preview, re-roll the whole video or a single camera move (with undo), then choose the aspect ratio (16:9, 9:16, 1:1), resolution (720p to 4K) and frame rate (24 to 60 fps) and export an MP4. Presets this computer cannot encode are shown as unavailable; slow ones show an estimated export time.

You can also add a **title slide** and an **outro slide**: text on a coloured background, shown as the first and last photo. Choose the font, colours and sizes, and drag the texts into place.

With music, set how long it fades in and out, and choose **how photos react to the sound** while they are shown full screen: they zoom in, swell, ripple from the middle to the edges, dance, break into tiles, or carry sound levels in their own colours. A slider sets how strongly, from not at all to twice as much. The flights between photos stay smooth. Turn off **React to the sound** if photos should stay still. (On an iPhone or iPad the preview does not play the fades; the exported video has them.)

In the **web app** the steps are the same. The browser keeps a copy of your photos, music and projects in its own storage on the device, so you can come back to them, also without a connection. Clearing the browser's data for the site removes them. Videos are saved to a file you choose, downloaded, or shared from a phone. On a phone, use the browser's "Add to Home Screen" to open Kynepix like any other app, and keep it on screen while it exports.

With the desktop app, if you move your photos, the project lists the missing files and finds them again when you point it at their new folder.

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

Run the web app at http://localhost:5175 (after `pnpm build`):

```bash
pnpm --filter @kynepix/web preview
```

`apps/web/dist` holds the web app as static files. Any web server can host them, in any folder, as long as the address starts with `https://`; nothing runs on the server.

It is online at https://kynepix.web.app (Firebase Hosting, project `kynepix`). To publish a new version, with the Firebase CLI signed in:

```bash
pnpm build
cd apps/web && firebase deploy --only hosting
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

`pnpm test` runs the unit tests (core, renderer, desktop main process). `pnpm test:e2e` runs the Playwright tests: the renderer harness in Chromium, the desktop app in Electron and the built web app in Chromium, also as a phone. On Linux without a display, prefix it with `xvfb-run -a`. The end-to-end tests check exported files with `ffprobe`/`ffmpeg` when they are installed.

Build the Windows installer (on Windows, after `pnpm build`); it is written to `apps/desktop/release/`:

```bash
pnpm --filter @kynepix/desktop dist
```

On a Mac, the same command makes disk images for Apple and Intel processors. They are not signed with a developer certificate, so the first time macOS asks you to allow the app under System Settings, Privacy & Security.

CI also builds the installer, installs it silently, launches the installed app and keeps the installer as a build artifact.

### Layout

| Path | What it is |
| --- | --- |
| `packages/core` | Engine-neutral TypeScript core: template format and validation, seeded randomness, scene planning, camera and surface simulation, music analysis, project model. No graphics, DOM or Node APIs (enforced by lint). |
| `packages/renderer-three` | Draws the core's world state with Three.js (WebGPU, falling back to WebGL2), the real-time preview player, and frame-exact MP4 export (WebCodecs through Mediabunny). |
| `packages/templates` | Built-in templates as JSON data, and the generated template JSON Schema. See `docs/template-format.md`. |
| `packages/template-sdk` | For template authors: the template API's types, the `kxt` command (`pack`, `check`, `text`, `unpack`), examples, and the AI kit that the web app publishes at `/kit/`. |
| `packages/studio` | The interface both apps share, in React. It reaches files, projects and the export destination only through the bridge in `src/bridge.ts`. |
| `apps/desktop` | The Electron app: main process (files, projects, export writing) and the bridge to it. |
| `apps/web` | The web app: the same bridge on browser storage, and the service worker for offline use. |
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
