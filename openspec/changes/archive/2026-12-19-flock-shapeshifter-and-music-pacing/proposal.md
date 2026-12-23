## Why

Infinite Zoom shows the next photo from the start of each move, so there is no surprise. The templates also move photos as whole rectangles, and music only decides when a move starts: the user still has to balance the time on each photo against the song.

## What Changes

- Infinite Zoom gets a size "A single pixel": the next photo starts as one pixel of the photo around it and grows as those pixels become visible.
- New template **Flock**: birds or fish that tessellate like an Escher pattern, flap on several planes and fly together, in colours of their own that the photos can influence. The camera goes from one to the next, and each opens into a whole photo.
- New template **Shapeshifter**: each photo turns into the next piece by piece, by flipping over, whirling, bursting apart or flying off as a ribbon.
- **BREAKING** With music, the app decides how long each photo is shown, how long moves last and when they start. "Time on each photo" is only offered without music. The video still lasts as long as the song.
- With music, the camera surges and leans in on every beat.

## Capabilities

### New Capabilities
- `templates/flock`: the tessellated flock.
- `templates/shapeshifter`: photos that turn into each other.

### Modified Capabilities
- `templates/infinite-zoom`: the single-pixel size.
- `music-sync`: music sets the pace, moves land on beats, the camera answers to beats.
- `scene-planning`: time on each photo applies without music only.
- `studio-interface`: the pace panel with music.
- `scene-rendering`: shadows are drawn for every frame, however fast.

## Impact

Template format 1.2 (new layouts `flock` and `stage`, motion `fly`, `scale: "pixel"`), the planner, the simulator, the renderer, the music analysis (how strongly each beat stands out; stored analyses are redone once) and the pace panel. Existing projects with music are timed differently.
