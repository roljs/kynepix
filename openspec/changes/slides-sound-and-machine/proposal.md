## Why

Four things the owner asked for on 19 December 2026: videos need an opening and a closing, songs should be able to fade, the way photos answer to the music should be adjustable and more inventive, and the Mobile template is too plain for what it promises.

## What Changes

- Title and outro slides: text on a coloured background, shown as the first and the last photo of the video.
- The soundtrack fades in and out over times the user chooses.
- The user chooses whether photos react to the sound at all.
- With music, the user chooses between a video that fits the song and their own timing. The song then stops with the video, or repeats until it ends.
- Up to 200 photos instead of 100, and videos of up to 1 hour instead of 10 minutes.
- The preview can be shown on the whole screen.
- The user chooses how photos react to the sound, from seven ways, and how strongly. Only the photo shown full screen reacts. Ripples run from its middle to its edges, and sound levels stand on it.
- Transitions between photos no longer surge with the beat or get stronger and faster with louder music: they are smooth.
- The sections of the panel beside the preview can be closed.
- **BREAKING** for videos already made with it: Mobile becomes a large kinetic machine. Photos hang from a tree of turning wheels, after overbalanced "perpetual motion" wheels, double Ferris wheels and Calder's mobiles.

## Capabilities

### New Capabilities

- `title-slides`: the title and outro slides.

### Modified Capabilities

- `music-sync`: fades; whether, how and how strongly photos react to the sound; smooth transitions.
- `scene-planning`: how slides are placed in a video; when the music decides its length.
- `photo-import` and all templates: up to 200 photos.
- `scene-rendering`: the full-screen preview, and sharp photos in large projects.
- `studio-interface`: where all this is set, and sections that close.
- `templates/mobile`: the new structure and its settings.
- `templates/collage-plane`: bending no longer follows the music.

## Impact

- Core: planner (slides, places that differ per visit), analysis (loudness of six ranges from bass to treble; tracks are analysed once more), simulator (machine, reactions), project format (optional fields only; older projects open unchanged).
- Renderer: rods, balls and rings in colours besides grey boxes; a layer that lets the held photo ripple, swell, break up or carry sound levels; fades in preview and export.
- Studio: a slides panel, and sound controls next to the music. Eight open-source fonts come with the app, so text looks the same on every device and nothing is downloaded.
