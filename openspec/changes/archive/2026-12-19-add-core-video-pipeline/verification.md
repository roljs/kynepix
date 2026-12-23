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
| 2026-12-19 | Windows 11 Pro 10.0.26300 | Default player | Yes | Yes | Project owner: "It plays fine". 1080p 30 fps, 100 photos, 2:59 MP3 |

Checked by script on 2026-12-19 (Windows 11 Pro 10.0.26300), with the Windows media engine that Media Player uses: the 4K60 export from task 13.1 played at normal speed to its end without stalling, with H.264 video and 48 kHz stereo AAC both reported as fully supported.

### Task 13.1: 100 photos, 4K60, 3 minutes

1. Make a project with 100 photos and a 3-minute music track.
2. Open Task Manager, Performance tab, GPU, and note "Dedicated GPU memory" before starting.
3. Export at 4K, 60 fps. Note the time the app estimated, the real time, and the highest dedicated GPU memory during the export.
4. Check the file plays to the end (as in 10.6).

| Date | CPU / GPU | Estimated | Actual time | Peak GPU memory | Completed without errors |
| --- | --- | --- | --- | --- | --- |
| 2026-12-19 | Core i9-14900K / RTX 4070 SUPER 12 GB | about 1 minute | 2 min 25 s | 9.0 GB in use, 4.8 GB more than before the app started | Yes |

Run by script through the app's own screens: 100 generated 11-12 megapixel JPEGs and a 2:59 MP3 (10,798 frames, 560 MB file). 100 photos do not fit 3 minutes at the template's minimum hold, so the app warned and "Show photos for less time" was chosen. The estimate is from the build with the corrected estimate, made after the timed run; the export code is the same.

For reference, software-only encoding in CI ran 4K60 at about 0.7 frames per second on Windows, so a 3-minute 4K60 video (10,800 frames) would take hours there; a PC with a hardware H.264 encoder should be far faster. The export spike (`spikes/export-spike`, see its README) measures the raw encoder speed of a PC in a few minutes.

## Review against the specs (2026-12-19)

The code was read against every requirement. These gaps were found and fixed, each with a test unless noted:

- Camera moves did not get faster with the music's energy, only the world motion did (music-sync: Intensity follows energy).
- A project with missing or still-loading photos or music could be exported, giving blank tiles or a silent video. Export now waits or says what to fix, and missing files are listed as soon as the project opens (project-storage: Missing source files).
- Leaving the export screen mid-export lost the progress and Cancel button (video-export: Export progress and cancel).
- A partial file could stay behind when the old video could not be replaced, for example while open in a player, or when the app was closed mid-export.
- When the app added `.mp4` to a typed name, an existing file of that name was replaced without asking.
- Export time estimates were far too high: 2.5 hours for an export that took about 2 minutes. Now measured at up to three frame sizes. Checked by hand: 1080p30 estimated 16 s and took 18 s; 4K60 is still optimistic, see task 13.1.
- Featured photos were not loaded at full resolution for large exports (design Decision 7). Checked by eye in the 4K export too.
- With music, the preview might not stop at the end if the track played slightly shorter than its decoded length.
- A project whose music file could no longer be decoded was stuck on "Reading..." (no test).
