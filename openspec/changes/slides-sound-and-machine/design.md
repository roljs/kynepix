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

### 4. Only the photo full screen reacts
The first version let photos bounce in flight and the camera surge with the beat. The moves looked nervous. Now a move is the same as without music: the sound decides when it starts, never how it goes. All reactions happen while a photo is full screen. They grow as everything around it fades and are gone when it leaves, so nothing jumps where a move begins.

Zooming and dancing move the camera, always close enough that nothing around the photo shows. The others are drawn by a layer over the photo that shows the photo itself, bent, broken up or with bars on it. With nothing to react to, the layer looks exactly like what is under it, so photos keep their own colours and full detail. The core says what happens at any time (how hard the beat pushes, where each ring is, how high each bar stands); the renderer only draws it. A layer also works with every template, including those whose photos are creatures or pieces.

- *Ripples*: each beat starts a ring in the middle, which reaches the corners in about a second, so several run at once.
- *Sound levels*: bars of frosted glass, with the photo out of focus in them and lit in its liveliest main colour. The photo darkens towards its foot, so they also stand out on a bright one. Low sounds are in the middle and high ones at both ends. The analysis stores the loudness of six ranges, twelve times a second; bars between two ranges blend them.

A song without a steady beat still has moments that stand out, where its lower and middle sounds suddenly get louder. They take the place of beats.

Slides do not react: their text must stay readable.

### 4b. Pace and reaction are two choices
At first one switch did both. They are independent: one says where the timing comes from (the song, or the user), the other whether photos react while they are shown. The planner is told each on its own. With neither, it is not told about the music at all, which is the simplest way to be sure the picture is the one without a soundtrack. Projects saved while there was one switch, turned off, keep their own timing.

With their own timing, moves do not wait for beats: the time on each photo is the one the user set.

### 4c. A song that repeats
The plan holds what photos react to for the whole video, with the song's beats and levels repeated. So the renderer knows nothing about repetitions, and the fades are right at the ends of the video. The preview lets the audio element repeat and works out from the clock how often it has; its own position decides the rest, so picture and sound cannot drift apart. The export makes the sound about ten seconds at a time, as a soundtrack of an hour would take over a gigabyte at once.

### 4d. 200 photos
Working images take the most memory. Above 100 photos they get smaller, so that all together take no more than 100 did. The photo on screen is then made again from its file when its working image is too small for the stage. The preview shows the working image until then, so it never waits; the export does wait, as before. The longest video is now 1 hour instead of 10 minutes, as 200 photos of 10 seconds each need about 45 minutes.

### 5. Mobile: wheels within wheels
Sources looked at: overbalanced wheels (Bhaskara's curved spokes, Villard de Honnecourt's and Taccola's hinged arms, Leonardo's studies), Anthony Howe's counter-turning wind sculptures, Calder's and Rickey's balanced arms, and orreries. What they share is motion made of several simple rotations at different speeds.

- A trunk of two strands winds down the middle and turns without end, like a barber's pole.
- Curved branches carry wheels, which rock up and down as if balancing each other.
- Each wheel has curved spokes on which balls roll outwards on the falling side and back on the rising side. A second, smaller wheel turns the other way inside it. Neighbours turn in opposite directions, like gears.
- Photos hang upright from small cranks on the rims, as on a double Ferris wheel: their paths are loops within circles, and they always face the viewer.

The machine runs only while the camera flies, and it comes to rest for every hold. Nobody sees it stop: everything around a held photo has faded by then. This lets the planner work out exactly where each photo is when the camera gets there, so a visit now has a place of its own. The photo is drawn forward on its thread as the camera arrives, so nothing can pass in front of it.

*Alternative:* letting the machine run during holds and pulling the photo out of it. Its thread would stretch across the picture as it fades in and out.

## Risks

- Thousands of moving parts with 200 photos: they are drawn as instances of four shapes, and a rim is one instance.
- Songs already in projects are analysed again once, for the six ranges.
