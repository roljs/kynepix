# Proposal

## Why

In exported videos some transitions flash to black. The arrival of a flight overshoots, and on some flights the overshoot carried the camera down to and through the collage, so for a frame or two it looked at nothing. A scan of the old flights found 27 such moments in 115 moves.

Videos also vary too little. There is one template, its look cannot be changed beyond re-rolling, and photos always come in a random order, even when they tell a story in time.

## What Changes

- **No dark frames.** The camera stays clear of the photos for the whole flight, and the fade to a featured photo happens only while it is held.
- **Order of the photos.** Shuffled, by date taken, or by date modified. A photo that does not say when it was taken uses its modified date.
- **Template settings.** A template can declare settings, as choices and sliders, that the user changes beside the video. They are remembered per template.
- **Collage Plane settings.** The collage can be flat, bent in a semicircle, wrapped around a cylinder or a sphere, or line the inside of a cylinder. The camera can fly low or high, look along the collage, and go around and under it. The kind and strength of the collage's motion can be chosen.
- **Five new templates**, each with its own settings: Kinetic Mosaic, Assembly Point, Mobile, Endless Stairs and Infinite Zoom.

### Out of scope

- Settings per photo or per camera move.
- Saving named sets of settings.
- A choice of order within a template: the order belongs to the project and applies to every template.

## Capabilities

### New Capabilities

- `templates/kinetic-mosaic`, `templates/assembly-point`, `templates/mobile`, `templates/endless-stairs`, `templates/infinite-zoom`

### Modified Capabilities

- `template-definition`: settings; optional settings section.
- `scene-planning`: order of the photos; camera clear of the photos.
- `scene-rendering`: no dark frames in transitions.
- `photo-import`: the date a photo was taken.
- `project-storage`: projects record the order and the settings.
- `studio-interface`: template settings beside the video.
- `templates/collage-plane`: shapes, flight paths, visits by date.

## Impact

- `packages/core` (template format 1.1, plan format 2, layouts, camera and tile simulation), `packages/renderer-three` (one mesh per photo, curved and split photos, stairs), `packages/templates`, `apps/desktop` (photo dates, settings and order controls).
- Existing projects open unchanged, shuffled and with each template's own settings. The same seed gives different flights than before, because the flights themselves are fixed.
- Template files written for format 1.0 stay valid, except that the unused order `date` is now called `date-taken`.
