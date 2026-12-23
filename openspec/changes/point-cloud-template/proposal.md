## Why

Every template so far moves whole photos, or large pieces of them. Artists who work with TouchDesigner take pictures apart into point clouds: hundreds of thousands of particles that forces push around, each with a lifetime of its own. The user asked for that look, as real as possible, with its parameters in their hands.

## What Changes

- New template **Point Cloud**: the photo on screen comes apart into grains of its own colours, which drift through turbulent air and settle as the next photo.
- The grains are simulated, not animated: every one has a mass, a velocity and a lifetime, and is moved by drag, turbulence, wind, a vortex and gravity.
- Settings for density, lifetime, each force, the size and weight of the grains, depth of field, pace and the camera.
- A new kind of layout, `cloud`, in the template format (version 1.4).

### Out of scope

- Drawing with other shapes than grains (lines between points, 3D models).
- Points from a depth camera or a 3D scan: the app has photos only.

## Capabilities

### New Capabilities
- `templates/point-cloud`: the template, its physics and its settings.

### Modified Capabilities
- `template-definition`: the `cloud` layout.
- `video-export`: how finely flying grains are stored.

## Impact

Core: schedule of the cloud, its turbulence, layout and flights. Renderer: a simulation and drawing of its own on the graphics card. Planner: a title slide keeps its 2.5 seconds also where a move waits for the beat of a song that only just fits. No other change to existing templates or to saved projects.
