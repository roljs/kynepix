# Design

## Context

Photos are tiles of one lit, deforming surface (`MeshStandardMaterial`, a hemisphere light and a sun). Exports used 2048 px copies of photos except at 4K.

## Decisions

### 1. Lighting that is neutral on a flat surface

Tiles use a purely diffuse material, and the ambient and sun lights are balanced so that a flat tile facing the camera reflects exactly its own colour. Tilting, bending and shadows then darken or brighten it relative to that. The surface is flat during holds (already specified), so held photos are exact.

*Alternative:* unlit photos. Exact too, but flights lose the shading that makes the bending visible.

### 2. Full screen means the whole photo, alone

The camera fits the photo edge to edge in one direction (`holdFill: 1`). The world state gains a *focus*: the featured photo and an amount from 0 to 1. Renderers fade all other photos to the background by that amount. It is 1 during holds, falls during the first 30 percent of a move and rises during the last 30 percent. It belongs to the simulator, so preview and export agree.

*Alternative:* crop to fill the frame. Rejected: a portrait photo in a landscape video would lose most of its content.

### 3. Time on each photo

`holdSeconds` is an optional planner input and project field. When set, it replaces the template's hold range and minimum. The video still has to fill its duration, so leftover time is shared between holds; holds are therefore never shorter than the chosen time (unless the user accepts shorter holds) and may be slightly longer. With music, moves wait for a beat. New projects store 3 seconds. Projects without the field keep the template's own timing.

With no music and no chosen length, the duration is the larger of the template's suggested length and one pass through all photos, within 15 seconds to 10 minutes.

### 4. One photo pixel per video pixel

A featured photo is decoded from its file and scaled with the browser's high-quality filter to the exact size it has on screen, so the GPU neither blurs it through mipmaps nor enlarges it. This extends the existing full-resolution swap to every resolution. Photos smaller than their place on screen are not enlarged beforehand. Encoding uses the "very high" quality level.

### 5. Template preview

The main stage shows it, so it needs no second 3D canvas. The app generates a real plan from the template with generated placeholder pictures and plays it, looped, through the same renderer and player as the user's video. A switch above the stage goes back and forth. With fewer than 5 photos there is no video yet, so the stage shows the template. A new template therefore gets a preview without extra work. It can be paused, and starts paused when the system asks for reduced motion.

*Alternative:* pre-recorded clips. Rejected: they go stale and must be made for every template.

### 6. One studio screen

Changing a photo, the template or the pace updates the video beside it. Plans now change while the preview is on screen, so the renderer keeps photo textures that are still in use instead of uploading up to 100 of them again for every step of a slider.
