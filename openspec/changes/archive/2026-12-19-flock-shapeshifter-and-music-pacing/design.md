## Context

The core plans a video as engine-neutral data and simulates it as a pure function of time; the renderer only draws the state. Everything new has to fit that split.

## Decisions

1. **A pixel is a real pixel.** The inner photo is centred on one pixel of the outer photo's own grid, with its long side one pixel wide. It grows by a factor of 24 at most while the camera zooms, starting a quarter of the way in, and the outer photo is drawn with hard-edged pixels once one covers about 1/400 of the frame's height. The alternative, a photo of constant size, would need a zoom of several thousand and leave the frame without detail for most of it.
2. **Creatures are outlines, not images.** Each outline is built from curves that repeat on opposite sides, so copies fit without gaps. Every vertex also has a place in a unit square, and a photo opens by blending from one to the other. With few photos, creatures repeat them.
3. **A held photo lies in front of the whole flock**, so that no wing can cover it.
4. **Pieces have two sides.** Shapeshifter puts the old photo on the front of each piece and the next on the back, as two one-sided meshes. Pieces turn over one after another, so that the frame never goes dark.
5. **The song is walked once.** From each arrival, a wanted hold is taken from the energy ahead, and the move starts on the beat nearby that stands out most. It ends on a beat within the template's move times. If not all photos fit, everything is made quicker and tried again, down to 1 second a photo. After that the user is warned as before.
6. **Beats push inwards only.** On a beat the camera leans in by at most 1.8 % of its distance in a hold and 9 % in a move. Leaning out would show the background around a full-screen photo.

7. **Creatures are painted, not textured.** Photos inside moving creatures made the flock too busy to read. Each creature has a flat pattern in four colours of a scheme from the template, and neighbours have different schemes. A photo's influence replaces colours only: its main colours are found in a small copy (clusters in OKLab, weighted by area and strength of colour) and matched with the scheme's from dark to light. While a creature opens, the pattern fades into the photo, which starts as soft patches of colour and sharpens.
8. **Shadows are redrawn for every render.** Three.js does so once per screen refresh only, so exports could show shadows of earlier frames.

## Risks / Trade-offs

- [A held photo is no longer perfectly still on beats] → At most 1.8 %, and not at all without music or a reliable beat.
- [Projects with music and a chosen time on each photo change] → The choice is kept, and applies again when the music is removed.
