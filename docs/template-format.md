# Kynepix template format (version 1)

A template describes a photo world and how a video travels through it. It is a
JSON file of data: it names behaviours from a fixed vocabulary
(`packed-plane`, `shuffled-tour`, `ripple`, …) that the app's engine-neutral
core implements, and never names objects from a specific rendering or physics
engine. The one exception is the `scene` layout (version 1.5): a template in a
`.kxt` package may bring JavaScript that draws its moves, in a sandbox. Packages,
their code and the template API are described in the template kit,
[`packages/template-sdk/kit/guide.md`](../packages/template-sdk/kit/guide.md),
which the web app publishes at <https://kynepix.web.app/kit/>.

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
| `photoCount` | Photo counts the template supports (within the app's 5–200). Outside it, the template is shown as unavailable with the reason. |
| `layout` | Where photos live in space: in one connected collage, on mobiles, along a staircase, inside each other, in a flock, or taking turns in one place, whole or as a cloud of particles. |
| `choreography` | The order the camera visits photos and how it flies. `shuffled-tour`: visits in a seeded order with curved flights. |
| `motion` | What physics does to the world during each move: a weighted `palette` of motions, how strongly music energy scales them, and the surface's stiffness and damping. |
| `timing` | Minimum and preferred hold per photo, move duration, and the suggested length without music. With music these are the bounds the music's pace is drawn from; holds may then be as short as 1 s and up to 1.4 times the longest. |
| `settings` | Optional. What the user can change, as choices and sliders. |
| `quality` | How the template scales down on less capable devices (`high`, `medium`, `low`). Scaling never changes timing, visit order or camera path. |

## Annotated example

JSON has no comments, so the notes follow the example.

```json
{
  "$schema": "./schema.json",
  "formatVersion": "1.3.0",
  "id": "example-plane",
  "version": "1.0.0",
  "name": "Example Plane",
  "description": "All photos on one rippling collage; the camera flies between them.",
  "photoCount": { "min": 5, "max": 200 },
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
    "holdFill": 1,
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
  },
  "settings": [
    {
      "kind": "choice", "id": "shape", "label": "Collage shape", "default": "flat",
      "options": [
        { "value": "flat", "label": "Flat", "set": { "layout.shape": "flat" } },
        { "value": "sphere", "label": "Around a sphere", "set": { "layout.shape": "sphere" } }
      ]
    },
    {
      "kind": "slider", "id": "flight-height", "label": "Camera height", "ends": ["Low", "High"],
      "min": 0.2, "max": 2.5, "step": 0.1, "default": 1, "path": "choreography.flight.height"
    }
  ]
}
```

Notes on the example:

- **`layout.margin`**: gap between tiles as a fraction of the average tile height.
- **`layout.maxCrop`**: at most this share of a photo's width or height may be cropped to fit its tile (0.25 at most).
- **`layout.rowHeightJitter`**: how much row heights vary, which makes collages less uniform.
- **`choreography.maxAdjacentFraction`**: at most this share of moves may go to a neighbouring tile, so flights cross the collage.
- **`choreography.holdFill`**: how much of the frame's width or height the featured photo covers while held. 1 shows it full screen. The other photos are faded out during the hold.
- **`flight.pullBack`**: how far the camera rises mid-flight, as a multiple of its hold distance.
- **`flight.overshoot`**: how far the camera overshoots before settling on arrival (0 = none).
- **`motion.palette[].weight`**: relative chance of each motion being picked for a move.
- **`motion.energyResponse`**: a range of strength multipliers. Every move uses its middle: moves do not depend on how loud the music is.
- **`timing.minHold`**: if the video is too short to give every photo this long, the user is warned before generating.
- **`settings[].path`** and **`settings[].options[].set`**: the template fields a setting replaces, by dotted path. A choice can replace several fields, whole sections of the motion palette included, or none (the template as written). The result must itself be a valid template; this is checked for every option and both ends of every slider when the template is loaded.

## Vocabulary in version 1

| Section | Kinds | Fields |
|---|---|---|
| `layout` | `packed-plane` | `margin`, `maxCrop`, `rowHeightJitter`, `shape` (`flat`, `arc`, `cylinder`, `tunnel`, `sphere`, or choices), `depth`, `fragments` (`pieces`, `scatter`) |
| | `mobile` | `photosPerMobile` (photos on each wheel), `depth`, `colors` (four: frame, spokes, accents, balls) |
| | `stairs` | `photosPerTurn`, `steepness`, `direction` (`up`, `down`), `gravity` (`steady`, `turning`) |
| | `nested` | `scale` (a parameter, or `"pixel"`: each photo starts as one pixel of the one around it), `direction` (`in`, `out`), `twist` |
| | `flock` | `creature` (`birds`, `fish`), `depth`, `schemes` (lists of four colours: back, belly, markings, and wingtips or tail), `photoColors` (0 to 1: how much the photos' main colours replace them) |
| | `stage` | `pieces`, `style` (`flip`, `swirl`, `burst`, `ribbon`, or choices), `orbit` |
| | `scene` | `scene` (`namespace/name`, registered by the package's code), `params` (numbers, strings and booleans the code reads; settings change them) |
| | `cloud` | `density` (share of the most particles the device can have), `lifetime` (seconds), `lifetimeVariance` (0 to 1: how much lifetimes differ), `grain` (size), `forces` (`turbulence`, `eddies`, `wind`, `vortex`, `gravity`: below 0 they rise, `mass`), `blur` (depth of field), `orbit` |
| `choreography` | `shuffled-tour` | `order` (`shuffle`, `date-taken`, `date-modified`, `sequence`; the project's own order wins), `maxAdjacentFraction`, `holdFill`, `flight` (`pullBack`, `arcHeight`, `overshoot`, `roll`, and optionally `height`, `tilt`, `loops`) |
| `motion` | | `palette`, `energyResponse`, `stiffness`, `damping`, `intensity` (multiplies every strength) |
| `settings[]` | `choice`, `slider`, `switch`, `color` | `id`, `label`, `group` (shown together, folding), and `options` (choice), `min`, `max`, `step`, `ends` (slider), `default`, `path` |
| `sounds[]` | | `file` (in the package's `assets/`), `on` (`video-start`, `move-start`, `move-end`, `hold-start`, `beat`), `offset`, `gain`, `every` |
| `motion.palette[]` | `tilt`, `bend`, `ripple`, `warp`, `sway` (the machine of `mobile`), `fly` (flocks), `none` | `weight`, `strength`, `frequency` (ripple, warp) |

New kinds arrive with new templates as minor format versions. Version 1.1 added
shapes, depth, fragments, the `mobile`, `stairs` and `nested` layouts, `sway`
and `none`, and settings. Version 1.2 added the `flock` and `stage` layouts, `fly`,
and the `pixel` scale. Version 1.3 added `colors` to the `mobile` layout.
Version 1.4 added the `cloud` layout. Version 1.5 added the `scene` layout, the
`switch` and `color` settings, setting groups, and `sounds`.
