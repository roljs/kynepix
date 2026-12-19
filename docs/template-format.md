# Kynepix template format (version 1)

A template describes a photo world and how a video travels through it. It is a
single JSON file of **pure data**: it names behaviours from a fixed vocabulary
(`packed-plane`, `shuffled-tour`, `ripple`, …) that the app's engine-neutral
core implements. It never contains code and never names objects from a specific
rendering or physics engine, so the same template keeps working if the
renderer changes.

Built-in templates live in `packages/templates/` and are listed in its
`index.json`. Every template is validated against
[`packages/templates/schema.json`](../packages/templates/schema.json), which is
generated from the TypeScript definition in
`packages/core/src/template/schema.ts` (the source of truth). Point your editor
at the schema through `$schema` to get autocompletion.

## Randomised parameters

Any field documented as a *parameter* accepts one of three forms. The scene
planner picks the actual value from the project's seed, so every seed gives a
different but repeatable video:

| Form | Example | Meaning |
|---|---|---|
| fixed | `0.5` | always 0.5 |
| range | `{ "min": 1.2, "max": 1.8 }` | any value from 1.2 to 1.8 |
| choices | `{ "choices": [2, 3, 4] }` | one of the listed values |

## Sections

| Section | What it controls |
|---|---|
| `formatVersion` | Format version the file was written for. Files for a newer **major** version than the app supports are refused with an "update the app" message; older versions are migrated. |
| `id`, `version`, `name`, `description` | Identity (kebab-case id), the template's own version, and what the user sees in the template picker. |
| `photoCount` | Photo counts the template supports (within the app's 5–100). Outside it, the template is shown as unavailable with the reason. |
| `layout` | Where photos live in space. `packed-plane`: one connected collage. |
| `choreography` | The order the camera visits photos and how it flies. `shuffled-tour`: visits in a seeded order with curved flights. |
| `motion` | What physics does to the world during each move: a weighted `palette` of motions, how strongly music energy scales them, and the surface's stiffness and damping. |
| `timing` | Minimum and preferred hold per photo, move duration, and the suggested length without music. |
| `quality` | How the template scales down on less capable devices (`high`, `medium`, `low`). Scaling never changes timing, visit order or camera path. |

## Annotated example

JSON has no comments, so the notes follow the example.

```json
{
  "$schema": "./schema.json",
  "formatVersion": "1.0.0",
  "id": "example-plane",
  "version": "1.0.0",
  "name": "Example Plane",
  "description": "All photos on one rippling collage; the camera flies between them.",
  "photoCount": { "min": 5, "max": 100 },
  "layout": {
    "kind": "packed-plane",
    "margin": 0.04,
    "maxCrop": 0.25,
    "rowHeightJitter": { "min": 0, "max": 0.3 }
  },
  "choreography": {
    "kind": "shuffled-tour",
    "order": "shuffle",
    "maxAdjacentFraction": 0.5,
    "holdFill": 0.85,
    "flight": {
      "pullBack": { "min": 1.6, "max": 2.6 },
      "arcHeight": { "min": 0.1, "max": 0.4 },
      "overshoot": 0.08,
      "roll": { "min": -8, "max": 8 }
    }
  },
  "motion": {
    "palette": [
      { "kind": "tilt", "weight": 1, "strength": { "min": 0.3, "max": 0.7 } },
      { "kind": "ripple", "weight": 2, "strength": 0.5, "frequency": { "choices": [2, 3, 4] } }
    ],
    "energyResponse": { "min": 0.5, "max": 1.5 },
    "stiffness": 1,
    "damping": 1
  },
  "timing": {
    "minHold": 1.5,
    "hold": { "min": 2, "max": 3 },
    "move": { "min": 1.2, "max": 1.8 },
    "suggestedLength": 60
  },
  "quality": {
    "high": { "surfaceResolution": 256, "shadows": true },
    "medium": { "surfaceResolution": 128, "shadows": true },
    "low": { "surfaceResolution": 48, "shadows": false }
  }
}
```

Notes on the example:

- **`layout.margin`**: gap between tiles as a fraction of the average tile height.
- **`layout.maxCrop`**: at most this share of a photo's width or height may be cropped to fit its tile (0.25 at most).
- **`layout.rowHeightJitter`**: how much row heights vary, which makes collages less uniform.
- **`choreography.maxAdjacentFraction`**: at most this share of moves may go to a neighbouring tile, so flights cross the collage.
- **`choreography.holdFill`**: how much of the frame's width or height the featured photo covers while held.
- **`flight.pullBack`**: how far the camera rises mid-flight, as a multiple of its hold distance.
- **`flight.overshoot`**: how far the camera overshoots before settling on arrival (0 = none).
- **`motion.palette[].weight`**: relative chance of each motion being picked for a move.
- **`motion.energyResponse`**: strength multiplier from the quietest to the loudest music.
- **`timing.minHold`**: if the video is too short to give every photo this long, the user is warned before generating.

## Vocabulary in version 1

| Section | Kinds | Fields |
|---|---|---|
| `layout` | `packed-plane` | `margin`, `maxCrop`, `rowHeightJitter` |
| `choreography` | `shuffled-tour` | `order` (`shuffle`, `date`, `sequence`), `maxAdjacentFraction`, `holdFill`, `flight` |
| `motion.palette[]` | `tilt`, `bend`, `ripple`, `warp` | `weight`, `strength`, `frequency` (ripple, warp) |

New kinds arrive with new templates (for example rigid-body motions with the
Mobile template) as minor format versions.
