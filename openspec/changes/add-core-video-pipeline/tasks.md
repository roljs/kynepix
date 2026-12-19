# Tasks

## 1. Repository scaffolding

- [x] 1.1 Create the pnpm workspace with `packages/core`, `packages/renderer-three`, `packages/templates` and `apps/desktop`, TypeScript strict mode and shared configs; verify `pnpm install` and `pnpm -r build` succeed
- [x] 1.2 Add lint rules forbidding `core` from importing the DOM, Three.js, other packages or `Math.random`; verify a deliberate violating import fails `pnpm lint`
- [x] 1.3 Set up Vitest (core) and Playwright (renderer, desktop); verify one placeholder test in each runs with `pnpm test`
- [x] 1.4 Add GitHub Actions CI running lint, build and tests on `windows-latest` and `ubuntu-latest`; verify a green run on `main`

## 2. Export spike (de-risk before building on it)

- [x] 2.1 Build a throwaway Electron spike that renders a simple animated Three.js scene frame by frame and encodes it with WebCodecs and an MP4 muxer; verify a playable MP4 is produced on Windows (CI artifact)
- [x] 2.2 Measure encode throughput at 1080p30 and 4K60 and confirm AAC encoding through WebCodecs on Windows; record results and the chosen path (WebCodecs, FFmpeg, or mixed) in `docs/decisions/export-encoder.md`, and update design.md Decision 10 if it changes

## 3. Template format and catalog

- [x] 3.1 Define the template schema in `core/template` (all required sections, ranged/choice values, quality scaling, format version) and generate `packages/templates/schema.json`; verify unit tests for the *Missing section rejected* and *Template contains only data* scenarios
- [x] 3.2 Implement validation with field-path errors and major-version checks; verify tests for *Invalid template is hidden* and *Newer major version refused*
- [x] 3.3 Implement catalog loading with photo-count availability; verify tests for *Template list shown* and *Photo count outside template range*
- [x] 3.4 Document the template format in `docs/template-format.md`, with an annotated example; verify the example validates in a test

## 4. Seeded planning foundation

- [x] 4.1 Implement PCG32 and labelled sub-stream derivation; verify tests that the same seed and label give the same sequence and different labels give independent ones
- [x] 4.2 Implement range/choice parameter resolution from sub-streams; verify the *Ranged parameter varies by seed* scenario
- [x] 4.3 Define the scene plan data model and JSON serialization; verify *Plan generated without graphics* runs in Node
- [x] 4.4 Implement duration rules, the minimum-hold check and its warning result; verify *Duration follows the song*, *Duration set by the user* and *Song too short for the photos*
- [x] 4.5 Implement visit ordering with full-pass-before-revisit and pinned first/last photos; verify *Single pass*, *Revisits after a full pass* and *Pinned opening photo*
- [x] 4.6 Implement whole-video re-roll with undo and single-move re-roll overrides; verify *Re-roll and undo* and *One move changes*
- [x] 4.7 Add golden-plan tests (fixed inputs and committed expected plans); verify *Same inputs, same plan*

## 5. Deterministic simulation

- [x] 5.1 Implement the fixed-step (1/240 s) simulator interface with `stateAt(t)`, restarting each move from rest (design Decision 4, revised); verify *Same state after a seek* in a unit test
- [x] 5.2 Implement the position-based-dynamics plane grid with tilt, bend, ripple and warp forces driven by motion events; verify tests that the plane is calm (displacement below a threshold) at the start of every hold
- [x] 5.3 Implement the camera path (spline plus easing) and the critically damped arrival spring; verify tests for continuity of position and velocity across keyframes

## 6. Collage Plane template

- [x] 6.1 Implement the justified-rows `packed-plane` layout kind with the 25 percent crop bound and aspect-ratio targeting; verify *Packing 37 photos*, *Portrait photo stays portrait*, *Two seeds, two collages* and *Smallest collage*
- [x] 6.2 Implement the shuffled visit order with the adjacency limit and the pull-back flight choreography kind; verify *Flights cross the collage* and *Camera pulls back during a move*
- [x] 6.3 Write `packages/templates/collage-plane.json` with motion ranges for tilt, bend, ripple and warp; verify it passes validation and planning for 5, 37 and 100 photos
- [x] 6.4 Verify the hold framing rule with a planner test: the featured photo is fully in frame and covers at least 70 percent of width or height (*Featured photo readable*)

## 7. Music analysis

- [ ] 7.1 Implement onset strength, tempo estimation, dynamic-programming beat tracking, energy curve and confidence in `core/music`; verify with synthetic click tracks at 90, 120 and 150 BPM that detected beats are within 10 ms of the truth
- [ ] 7.2 Align camera moves to beats and map energy to motion strength within template bounds; verify *Moves aligned to beats* and *Quiet and loud passages*
- [ ] 7.3 Implement the low-confidence path; verify *Ambient track* with a synthetic beatless signal

## 8. Photo import

- [ ] 8.1 Implement file and folder selection through the preload bridge with format filtering and the 5–100 limits; verify Playwright tests for *Choose individual files*, *Choose a folder*, *Too few photos* and *Too many photos*
- [ ] 8.2 Implement decoding: JPEG/PNG via `createImageBitmap`, HEIC via libheif WebAssembly in a worker, EXIF orientation, and working-size caching; verify tests for *HEIC photo accepted*, *Rotated phone photo* and *Unreadable file reported* using fixture images
- [ ] 8.3 Implement center-crop slot fitting; verify *Landscape photo in a square slot* by comparing rendered pixels
- [ ] 8.4 Verify *Originals unchanged after export* (hash fixtures before and after an export) and *Works offline* (run the desktop tests with networking disabled)

## 9. Renderer adapter and preview

- [ ] 9.1 Implement the Three.js adapter: WebGPU with WebGL2 fallback, deformable plane mesh fed by the simulator, photo textures with mipmaps and on-demand full-resolution textures; verify Playwright screenshot tests at fixed times (*Frame at a given time*)
- [ ] 9.2 Implement preview playback with play, pause, seek and restart, kept in sync with the music; verify *Seek in the preview* and *Slow device* (with artificial render delay)
- [ ] 9.3 Implement graphics capability detection and messages; verify *Older graphics hardware* (forced WebGL2) and *No usable graphics* (forced failure)

## 10. Video export

- [ ] 10.1 Implement frame-exact export on the encoder path chosen in task 2.2, with aspect ratio, resolution and frame rate presets; verify with `ffprobe` that *4K landscape*, *1080p square*, *Portrait video* and *60 fps export* produce the expected dimensions and frame counts
- [ ] 10.2 Probe encoder support per preset and benchmark slow presets; verify *Encoder cannot do 4K* by mocking the capability probe
- [ ] 10.3 Add the music track to the output; verify *Audio in sync* by checking that a click track's beats line up with planned move starts in the exported file
- [ ] 10.4 Implement progress, cancel, temporary-file-then-rename, overwrite confirmation and disk-full handling; verify *Cancel mid-export*, *Disk full* (simulated write failure) and *Existing file*
- [ ] 10.5 Verify *Slow device still exact* and *Preview frame versus exported frame* by comparing simulator state and a rendered preview frame against the exported frame at the same time
- [ ] 10.6 Verify *Plays in the system player* manually on Windows and record the result in the change's verification notes

## 11. Projects

- [ ] 11.1 Implement the versioned project model and atomic, debounced autosave in the app data folder; verify *Settings restored* and *App closed after a change*
- [ ] 11.2 Implement the project list (open, rename, duplicate, delete with thumbnail and date); verify *Delete a project* and *No account*
- [ ] 11.3 Implement file fingerprints and missing-file relinking; verify *Photo folder moved*
- [ ] 11.4 Store the music analysis cache in the project; verify *Analysis reused*
- [ ] 11.5 Verify *Export again a month later* by exporting, reopening and re-exporting a fixture project and comparing frames

## 12. Desktop app UI

- [ ] 12.1 Build the Projects, Photos, Template & Music, and Preview & Export screens in React; verify a Playwright end-to-end test that creates a project from fixture photos and a click track, picks Collage Plane, previews and exports
- [ ] 12.2 Implement the add/replace/remove music flow and messages; verify *Add a track* and *Unsupported audio*
- [ ] 12.3 Package a Windows installer with electron-builder; verify the CI artifact installs and launches on a Windows runner (smoke test)
- [ ] 12.4 Update README.md with how to run, test and build the app; verify the documented commands work as written

## 13. Integration checks

- [ ] 13.1 Run a 100-photo, 4K60, 3-minute export on Windows and record time and peak GPU memory in the verification notes; verify it completes without errors
- [ ] 13.2 Run `openspec validate add-core-video-pipeline --strict` and the full test suite; verify both pass

## Workflow follow-up

- Review the implementation against the specs, then archive the change so the specs move into `openspec/specs/`.
- Start the next change: `add-template-mobile` (introduces Rapier rigid-body physics).
