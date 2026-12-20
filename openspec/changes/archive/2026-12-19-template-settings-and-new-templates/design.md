# Design

## Context

The world was one flat surface in the plane z = 0, with the camera always above it. Everything else (layout, camera, deformation, rendering) assumed that. Shapes, depth and new templates need photos anywhere in space, facing any way.

## Decisions

### 1. A flight's height never overshoots

The arrival spring used to act on the camera's whole position, height included. Near the end of a flight from high up, a few percent of overshoot is more than the distance to the photo, which put the camera behind the collage. Now the spring acts only along the surface; the height is a separate curve that ends at the hold distance and never goes below it on the way. The fade that isolates a featured photo takes place inside the hold (0.35 s at each end), not during the flight.

*Alternative:* clamp the height. Rejected: a visible stop in the motion.

### 2. Photos are placed in space, and the camera flies over a sheet

Each photo in the plan has a center, two directions (right and up) and a size. Collages are still packed flat, as before, and then laid on a shape. The camera flies over the flat sheet and its path is mapped through the same shape, so one flight works on every shape and stays outside it. Photos on curved shapes are bent with them, and flatten while held, so that a held photo looks the same in every template.

Flights take one of three forms: over the sheet; a loop around the collage's edge and back under it (or the long way round a closed shape); and a dive, for photos inside photos.

### 3. Settings replace template fields

A setting names the template fields it replaces, by path: a slider sets one number, a choice sets any number of fields. Settings are applied to the template before planning, and the result is validated like any template. The planner, simulator and renderer know nothing of settings. The app builds the controls from the template, so a new template needs no new screens.

*Alternative:* free-form sliders for every template field. Rejected: most combinations look bad, and the names mean nothing to a user.

### 4. Order belongs to the project

The order says something about the photos, not about the template. The project's order, when set, replaces the template's. When photos are shown by date, the rule that flights mostly cross the collage does not apply: the date decides.

### 5. Reading the date taken

The app reads the EXIF date from the first part of JPEG, PNG and HEIC files itself; no library is needed for one field. The original date is used, then the digitised date. Cameras record local time without a zone, so it is read as local time. Dates of 0000 and impossible dates count as missing. Photos already in a project are read when it is opened.

### 6. Templates chosen from the list of ideas

The five are the ones whose idea can be carried by still photos, a camera and simple motion. Each differs from the others in where the photos are: at different depths, in pieces, hanging, along a staircase, inside each other.

## Risks

- Shadows inside a closed shape would cover most photos, so photos do not cast shadows in a semicircle or tunnel.
- Up to 100 photos are now separate meshes. Opening a 10-photo project on software rendering still takes about 0.4 s, and a 3-minute 4K video with 40 photos exports in about 50 s on the reference PC.
