## Context

A video is a plan made from photo sizes, a template and a seed. Photos are held still and full screen; everything else fades out during a hold.

## Decisions

### 1. A slide is a photo made from text
The app draws each slide as a picture in the video's shape and hands it to the planner as one more photo that is shown exactly once, first or last. Every template then works with slides without knowing about them. For the export it is drawn again at the video's own size, so text is sharp. The limits on the number of photos count the user's photos only. A slide stays for at least 2.5 seconds, long enough to read two lines, also where photos change faster.

The title and the subtitle each have their own size and place. Sizes are shares of the video's short side and places are shares of the frame, so a slide survives a change of resolution. Text that is too wide wraps, and is made smaller if a single word does not fit.

*Alternative:* text drawn over the video. It would not fly through the templates as a photo does, which is what was asked for.

### 2. Fonts come with the app
System fonts differ between devices, and the app must work offline. Eight fonts under the Open Font License are bundled. Scripts they lack fall back to the device's own font.

### 3. Fades are one curve, used twice
One function in the core gives the volume at any time. The preview sets the audio element's volume from it and the export multiplies the samples, so both sound the same. Beats in a faded passage push less, in the same proportion. On iPhones a page cannot set the volume, so there the fade is heard only in the exported video.

### 4. Reactions act on photos in flight, and on the camera in holds
A reaction changes a photo's place, size and tilt after the template has placed it, scaled by how far the photo is from being held. So the held photo keeps its place and colours in every style, and every template gets every style. While a photo is held, the camera answers: it leans in, and in some styles rocks, always close enough that nothing around the photo shows. Strength 1 is what videos had before; 0 is none; 2 is twice as much.

Infinite Zoom nests photos exactly inside each other, so there only the camera reacts.

"Sound levels" needs more than beats: the analysis now also stores the loudness of six ranges, twelve times a second. It works for songs without a steady beat too.

### 5. Mobile: wheels within wheels
Sources looked at: overbalanced wheels (Bhaskara's curved spokes, Villard de Honnecourt's and Taccola's hinged arms, Leonardo's studies), Anthony Howe's counter-turning wind sculptures, Calder's and Rickey's balanced arms, and orreries. What they share is motion made of several simple rotations at different speeds.

- A trunk of two strands winds down the middle and turns without end, like a barber's pole.
- Curved branches carry wheels, which rock up and down as if balancing each other.
- Each wheel has curved spokes on which balls roll outwards on the falling side and back on the rising side. A second, smaller wheel turns the other way inside it. Neighbours turn in opposite directions, like gears.
- Photos hang upright from small cranks on the rims, as on a double Ferris wheel: their paths are loops within circles, and they always face the viewer.

The machine runs only while the camera flies, and it comes to rest for every hold. Nobody sees it stop: everything around a held photo has faded by then. This lets the planner work out exactly where each photo is when the camera gets there, so a visit now has a place of its own. The photo is drawn forward on its thread as the camera arrives, so nothing can pass in front of it.

*Alternative:* letting the machine run during holds and pulling the photo out of it. Its thread would stretch across the picture as it fades in and out.

## Risks

- Thousands of moving parts with 100 photos: they are drawn as instances of four shapes, and a rim is one instance.
- Songs already in projects are analysed again once, for the six ranges.
