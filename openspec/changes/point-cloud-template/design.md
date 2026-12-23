## Context

A video is a plan made from photo sizes, a template and a seed. The preview can jump to any time and must show what the export will show. Photos are held still, full screen and in their exact colours.

## What TouchDesigner does

Sources: the documentation of the [Particle POP](https://docs.derivative.ca/Particle_POP), [particlesGpu](https://docs.derivative.ca/Palette:particlesGpu), [Force Radial POP](https://docs.derivative.ca/Force_Radial_POP) and [pointRender](https://docs.derivative.ca/Palette:pointRender); Bridson and others, [Curl-Noise for Procedural Fluid Flow](https://www.dneg.com/wp-content/uploads/2022/11/2007.pdf).

| There | Here |
|---|---|
| A picture's pixels become the positions and colours of points | One particle per cell of a fine grid over the photo |
| A feedback loop: each frame starts from the positions and velocities of the last | Two textures with position, age, velocity and generation, each step drawn from the other |
| Forces add up, divided by mass, then move the velocity and the position | The same, 60 times a second |
| Life expectancy and its variance; new particles take over attributes | `lifetime` and `lifetimeVariance`; a particle is born again where its photo or its air is |
| Wind that speeds particles up until they are as fast as it; drag; turbulence with a period and a strength; vortex; gravity | The same: air moves, and drag pulls the grains along |
| Points drawn with depth of field | Grains drawn with a thin lens, motion blur and shadows |

## Decisions

### 1. Simulated on the graphics card, repeatable to the pixel
A processor cannot move a million particles 60 times a second. The simulation always takes steps of 1/60 s, whatever the frame rate, and depends only on the plan. After a jump it starts again from the beginning of the move; a move is at most a few hundred steps, which takes a fraction of a second. So the preview, a jump and the export show the same.

*Alternative:* a formula for each particle's place at any time. It needs no replay, but grains would have no momentum: nothing overshoots, trails or falls behind.

### 2. Air that cannot be squeezed
Noise as a force makes particles pile up in some places and leave others empty. The turbulence is a sum of waves whose motion is across their direction, so it has no sources or sinks, as real air. Large eddies are stronger than small ones by Kolmogorov's law. It is computed once, for a cube that repeats.

### 3. Mass and drag
Grains are not carried along exactly: drag pulls each towards the speed of the air around it, the more slowly the heavier it is. Light ones follow every curl, heavy ones cut across. This is what makes it look like matter and not like a liquid.

### 4. Coming home on time
A grain has to be at its place in the next photo at an exact time. In the last part of its flight it is steered with the smallest push that brings it there at rest at that time, while the other forces fade. It ends exactly on its cell and has the cell's exact colour, then the photo itself takes over. The photo forms in patches, not all at once.

### 5. Light
- Grains in focus are solid; those out of focus are discs of blur that let light through, as with a real lens.
- A picture of the cloud as seen from the lamp says how much light is left at four depths, so dense parts shade what is behind them.
- Dust too fine to be drawn is added up in a small picture and laid over the frame as haze, with a soft glow.
- Near its photo, a grain's light fades into the photo's own colours. Nothing jumps where a photo is held.

### 6. Size of the video
Hundreds of thousands of grains cannot be predicted from one frame to the next. Stored as finely as photos they took 72 Mbit/s at 1080p, against 6 to 8 for other templates, which is more than the video's H.264 level allows. So frames full of flying grains are stored more coarsely (quantizer 30 instead of 16), changing gradually as grains leave and settle. Photos at rest keep the old quality. Compared side by side in frames of the finished video, 30 was crisp and 36 was not.

### 7. Devices
Up to 1.5 million particles on a computer and 260,000 on a phone. Without a graphics card the processor draws about 1 in 80 of them, larger, so the preview still works.

## Risks

- A weak graphics card may not keep up in the preview. Lower density helps; the export is not affected, it only takes longer.
- Some phones cannot draw into textures of full precision. They use half precision, and grains may be a fraction of a pixel off while in flight.
