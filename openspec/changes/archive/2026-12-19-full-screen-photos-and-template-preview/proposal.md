# Proposal

## Why

The photos are the point of a Kynepix video, but they do not look their best. Measured on a Windows PC, scene lighting darkens every photo by about 25 percent (white becomes 193 of 255), which makes colours dull and muddy, and only about half of a photo's fine detail survives in a 1080p video. A featured photo also shares the frame with its neighbours, and the user cannot choose how long it stays. In the template picker, a template is only a name and a sentence: nothing shows what it does. The app spreads one task over three tabs, so the user cannot see the video while changing it, and its look is plain.

## What Changes

- A featured photo is shown **full screen**: as large as fits in the frame without cropping, with the rest of the collage faded out while it is held.
- The user sets the **time on each photo** (1 to 10 seconds, 3 by default).
- Without music, a video whose length the user has not set becomes as long as it needs to be to show every photo for that time.
- Photos keep their **original colours** while held. Light and shadow only appear where the collage bends during flights.
- Featured photos are drawn from the **original file, scaled to the exact size they have on screen**, at every export resolution; videos are encoded at a higher quality. The preview is drawn at the size it is shown.
- Selecting a template plays an **animated preview** of it with placeholder pictures.
- The three tabs become **one studio screen**, modelled on a reference design the user supplied: the video and its export settings on the left; photos, template, pace and music on the right; a sidebar for projects.

### Out of scope

- The reference design's account avatar, help and preferences: Kynepix has nothing behind them.
- Cropping photos to fill the whole frame. The whole photo stays visible.
- Per-photo times.

## Capabilities

### New Capabilities

- `studio-interface`: how the app's screens are organised.

### Modified Capabilities

- `scene-planning`: time on each photo; video duration without music.
- `scene-rendering`: faithful photo colours; preview sharpness.
- `video-export`: detail of featured photos in the exported file.
- `template-definition`: animated preview in the catalog.
- `project-storage`: projects record the time on each photo.
- `templates/collage-plane`: full-screen holds.

## Impact

- `packages/core` (planner timing, world state, project model), `packages/renderer-three` (materials, lights, encoding quality), `packages/templates`, `apps/desktop` (template, preview and export screens).
- Existing projects open unchanged and keep the template's own timing until the user sets a time. Their videos will look different: larger, brighter photos.
- Exports take a little longer and files are larger.
