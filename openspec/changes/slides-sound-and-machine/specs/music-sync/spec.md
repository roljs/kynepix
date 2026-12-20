## ADDED Requirements

### Requirement: Soundtrack fades
The user SHALL be able to set how long the soundtrack takes to fade in at the start and to fade out at the end, each from 0 to 10 seconds. Both SHALL be heard in the preview and in the exported video. Fades longer than the song together SHALL be shortened in proportion. The fades SHALL be kept when the music is replaced.

#### Scenario: Fade out
- **WHEN** the fade out is 4 seconds and the video is exported
- **THEN** the sound falls steadily over the last 4 seconds and the video ends in silence

#### Scenario: No fades
- **WHEN** both fades are 0
- **THEN** the song sounds as in its file

### Requirement: Photos react to the sound
The user SHALL be able to choose how photos react to the sound: the camera leans in, photos pop, ripples spread through them, they dance, they jump apart, they rise and fall like sound levels, or a different way for every move. The user SHALL be able to set how strong the reaction is, from none to twice the normal strength. Photos SHALL react while the camera flies. In Infinite Zoom, whose photos lie exactly inside each other, the camera SHALL react instead.

#### Scenario: No reaction
- **WHEN** the strength is set to none
- **THEN** nothing bounces with the sound, and camera moves still start on beats

#### Scenario: Photos pop
- **WHEN** photos are set to pop and a strong beat falls during a move
- **THEN** the photos around the camera jump towards the viewer and settle before the next beat

#### Scenario: Song without a steady beat
- **WHEN** a song has no steady beat and the reaction is set to sound levels
- **THEN** photos rise and fall with the loudness of its low, middle and high sounds

## MODIFIED Requirements

### Requirement: Camera moves with the beat
With a reliable beat, the camera SHALL surge with every beat during moves, and lean slightly towards the photo on every beat during holds, more strongly on hard beats and in loud passages, and as strongly as the user chose. A held photo SHALL stay full screen: the camera SHALL never show anything around it, nor lean in by more than 2 percent at normal strength and 4 percent at the greatest.

#### Scenario: Camera answers to the beat
- **WHEN** a beat falls while a photo is held
- **THEN** the camera leans in slightly and returns, without showing anything around the photo
