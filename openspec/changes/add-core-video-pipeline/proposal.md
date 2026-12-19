# Proposal

## Why

Kynepix turns a set of personal photos into a striking video: the photos are laid out in a 2D/3D world, a camera flies between them while a physics engine moves the world, and the motion can follow a music track. Nothing exists yet. This first change builds the whole pipeline once, end to end, with one template (Collage Plane) on Windows, so the next templates and platforms add to a working core instead of each inventing their own.

## What Changes

- Import 5–100 photos (JPEG, PNG, HEIC) from the file system, respecting EXIF orientation, with center-weighted cropping to fit layout slots.
- Introduce a **template definition format**: a template is a declarative JSON data file describing its layout, camera choreography, world motion (physics), timing and how it scales down to lower quality tiers. Templates are built into the app; there is no user-facing editor.
- Introduce an **engine-neutral scene planner**: from a template, the photos, an optional music analysis and a seed, it produces a *scene plan* (photo placements, visit order, camera keyframes, physics parameters, timing) as plain data, with no rendering-engine dependencies. The same inputs always produce the same plan. Users can re-roll the whole video or a single camera move.
- Introduce **music sync**: an optional local audio file (MP3, AAC, WAV) is analysed on the device for beats and energy. Transitions land on beats and their intensity follows the music's energy. Video length follows the song, or a user-set length when there is no song.
- Introduce **scene rendering and preview**: a renderer adapter turns the scene plan into a 3D scene, runs the physics simulation deterministically and plays a real-time preview.
- Introduce **video export**: render the scene plan frame by frame to an MP4 (H.264 video, AAC audio). The user chooses the output **resolution** and **frame rate** from typical presets (for example 720p, 1080p, 1440p, 4K; 24, 30, 60 fps) and the aspect ratio (16:9, 9:16, 1:1). Presets the device cannot handle are hidden or marked. The exported video matches the preview.
- Introduce **projects** saved on the device (photo references, template, seed, settings, music), so a video can be reopened, adjusted and re-exported. No accounts, no cloud.
- Ship the first built-in template, **Collage Plane**: all photos auto-packed into one connected plane; the camera flies between photos in a seeded shuffled order while the plane tilts, bends and ripples (including the Warp Field style of deformation).
- Deliver this as a Windows desktop app. Mac, the browser version and phone apps follow in a later change.

### Out of scope

- The other four starting templates (Mobile, Assembly Point, Endless Stairs, Infinite Zoom): one later change each.
- Mac, web and phone builds, and the quality tiers that phones need: a later platform change.
- Face-aware cropping: **v2 backlog, high priority**.
- A user template editor, text titles and captions, multiple music tracks, cloud sync, accounts, sharing from inside the app, music streaming services.

## Capabilities

### New Capabilities

- `photo-import`: choosing photos, the supported formats and limits, orientation, and fitting photos into layout slots.
- `template-definition`: the declarative template file format, its validation, and how built-in templates are found and loaded.
- `scene-planning`: the engine-neutral core that turns template + photos + seed (+ music analysis) into a deterministic scene plan, including re-roll.
- `music-sync`: on-device audio analysis (beats, energy) and how video timing follows it.
- `scene-rendering`: turning a scene plan into a rendered 3D scene with deterministic physics, and the real-time preview.
- `video-export`: frame-accurate rendering to MP4 with user-selected resolution, frame rate and aspect ratio presets.
- `project-storage`: saving, reopening and re-exporting projects on the device.
- `templates/collage-plane`: the Collage Plane built-in template.

### Modified Capabilities

None. This is the first change in the project.

## Impact

- New TypeScript codebase: an engine-neutral core package (template format, scene planning, music analysis), a renderer adapter (Three.js with WebGPU and a WebGL2 fallback, Rapier physics), and a desktop shell (Electron, Windows first).
- New dependencies: Three.js, Rapier, Electron, an audio-analysis approach and a video-encoding approach (WebCodecs or FFmpeg, settled by an early spike; see design).
- Establishes the conventions later changes build on: the template format, the scene plan, and the renderer adapter boundary.
