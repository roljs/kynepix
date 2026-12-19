# Verification notes: add-core-video-pipeline

What was verified automatically, and the two checks that need a real Windows PC.

## Automated (CI on Windows and Linux, every push)

- Unit tests: core (planning, simulation, music analysis, project model, centre crop), renderer (export presets), desktop main process (import rules, file access, relinking, project store, export writer).
- Renderer harness (Chromium): rendering at a time, portrait and square, WebGL2 fallback, no-graphics message, preview seek/restart/frame skipping, export sizes (4K landscape, 1080p square, 1080x1920 portrait), 2400 frames for 40 s at 60 fps, audio in sync with planned moves, slow export still frame-exact and matching the preview, centre crop.
- Desktop app (Electron): every photo-import, project-storage, music and export scenario, including a run with the network off, originals hashed before and after export, and a re-export of a reopened project compared frame by frame (PSNR).
- Windows installer: built, installed silently, installed app launched.

Exported files are checked with `ffprobe` on Linux CI, and by reading them back with Mediabunny everywhere.

## Needs your Windows PC

The CI machines have no GPU and no media player, so these two are manual. Install the app from the `kynepix-windows-installer` artifact of the latest CI run (or build it with `pnpm --filter @kynepix/desktop dist`).

### Task 10.6: Plays in the system player

1. Make a project with about 10 photos and an MP3, and export it at 1080p 30 fps.
2. Open the MP4 from File Explorer in the default player (Media Player).
3. Record below: does it play, with picture and sound, to the end?

| Date | Windows version | Player | Picture | Sound | Notes |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

### Task 13.1: 100 photos, 4K60, 3 minutes

1. Make a project with 100 photos and a 3-minute music track.
2. Open Task Manager, Performance tab, GPU, and note "Dedicated GPU memory" before starting.
3. Export at 4K, 60 fps. Note the time the app estimated, the real time, and the highest dedicated GPU memory during the export.
4. Check the file plays to the end (as in 10.6).

| Date | CPU / GPU | Estimated | Actual time | Peak GPU memory | Completed without errors |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

For reference, software-only encoding in CI ran 4K60 at about 0.7 frames per second on Windows, so a 3-minute 4K60 video (10,800 frames) would take hours there; a PC with a hardware H.264 encoder should be far faster. The export spike (`spikes/export-spike`, see its README) measures the raw encoder speed of a PC in a few minutes.
