## ADDED Requirements

### Requirement: Soundtrack fades
The user SHALL be able to set how long the soundtrack takes to fade in at the start and to fade out at the end, each from 0 to 10 seconds. Both SHALL be heard in the preview and in the exported video. Fades longer than the song together SHALL be shortened in proportion. The fades SHALL be kept when the music is replaced.

#### Scenario: Fade out
- **WHEN** the fade out is 4 seconds and the video is exported
- **THEN** the sound falls steadily over the last 4 seconds and the video ends in silence

#### Scenario: No fades
- **WHEN** both fades are 0
- **THEN** the song sounds as in its file

### Requirement: Choice of pace with music
With a soundtrack, the user SHALL be able to choose between a video that fits the song and their own timing. With their own timing, the time on each photo and the video length SHALL be set as without music. A project SHALL fit the song until the user chooses otherwise.

#### Scenario: Own timing with a song
- **WHEN** a project has a song of 3 minutes and the user chooses their own timing, with 2 seconds on each of 10 photos and a length of 40 seconds
- **THEN** the video lasts 40 seconds, and its photos are shown as long as they would be without music

#### Scenario: Back to the song
- **WHEN** the user chooses to fit the song again
- **THEN** the video is as long as the song, and the music sets the pace

### Requirement: Song and video of different lengths
When the video is shorter than the song, the song SHALL stop with the video. When it is longer, the song SHALL start again each time it ends, until the video ends. The fades SHALL be at the start and the end of the video, not of each repetition. Photos SHALL react to the song as it is heard, also when it repeats. The studio SHALL say whether the song stops early or repeats.

#### Scenario: Song longer than the video
- **WHEN** the video lasts 60 seconds, the song 3 minutes and the fade out 4 seconds
- **THEN** the song falls silent over the last 4 seconds of the video

#### Scenario: Song shorter than the video
- **WHEN** the song lasts 18 seconds and the video 60 seconds
- **THEN** the song is heard three times and a third of a fourth, in the preview and in the exported video
- **AND** photos shown during the second time react as the sound does then

### Requirement: Choice to react to the sound
With a soundtrack, the user SHALL be able to choose whether photos react to the sound while they are shown. This choice SHALL change nothing else: not the length of the video, how long photos are shown, or the moves between them. A project SHALL react until the user turns this off. The kind of reaction and its strength SHALL be kept while it is off.

#### Scenario: Reaction turned off
- **WHEN** the user turns the reaction to the sound off
- **THEN** every photo is shown at the same times as before, and is still

#### Scenario: Turned off and on again
- **WHEN** the user chooses ripples, turns the reaction off and turns it on again
- **THEN** photos ripple as before

#### Scenario: Song that leaves no trace
- **WHEN** the user has chosen their own timing and turned the reaction off
- **THEN** the picture is the same as without a soundtrack

### Requirement: Only full-screen photos react
When the project reacts to the sound, each photo SHALL react while it is shown full screen, and only then. A reaction SHALL grow from nothing once the photo is in place and SHALL be over when the photo leaves. Title and outro slides SHALL NOT react, so that they stay readable.

#### Scenario: Smooth transitions
- **WHEN** beats fall while the camera moves from one photo to the next
- **THEN** the move is as smooth as without a reaction, whatever reaction and strength are chosen

#### Scenario: Slides stay readable
- **WHEN** a video with a title slide reacts to the sound
- **THEN** the title slide is still and the photos after it react

### Requirement: Photos react to the sound
The user SHALL be able to choose how: the picture zooms in on the beat, its middle swells, ripples spread through it, it dances, it breaks into tiles that jump apart, sound levels stand on it, or another of these for every photo. The user SHALL be able to set how strong the reaction is, from none to twice the normal strength.

#### Scenario: Ripples
- **WHEN** ripples are chosen and a beat falls while a photo is full screen
- **THEN** a ring starts in the middle of the photo and runs to its edges, bending the photo and catching the light
- **AND** harder beats make higher rings

#### Scenario: Sound levels
- **WHEN** sound levels are chosen and a photo is full screen
- **THEN** a row of bars on the photo rises and falls with the loudness of low to high sounds, low ones in the middle
- **AND** the photo shows through the bars, which take their colour from the photo and can be told apart from a bright and from a dark photo

#### Scenario: No reaction
- **WHEN** the strength is set to none
- **THEN** photos are still while they are shown

#### Scenario: Song without a steady beat
- **WHEN** a song has no steady beat
- **THEN** photos react to the moments when its sound suddenly gets louder, and sound levels work as with any song

## MODIFIED Requirements

### Requirement: Optional music track
The user SHALL be able to add one music track to a project from a local MP3, AAC (including M4A) or WAV file, replace it, or remove it. A video without music, or with the user's own timing, SHALL be generated using the template's own timing.

#### Scenario: Add a track
- **WHEN** the user adds an MP3 file to the project
- **THEN** the project uses that track and the video is re-planned to follow it

#### Scenario: Unsupported audio
- **WHEN** the user adds an audio file that cannot be decoded
- **THEN** the track is not added and the user is told the file could not be read

### Requirement: Camera moves start on beats
When the video fits the song, each camera move between featured photos SHALL start on a detected beat, within one frame at the output frame rate.

#### Scenario: Moves aligned to beats
- **WHEN** a video is planned for a track at 120 beats per minute and exported at 30 fps
- **THEN** every camera move starts within one frame of a detected beat

### Requirement: Music in the output
The exported video SHALL contain the music track, starting at time 0 and in sync with the picture. When the video fits the song, it SHALL end when the track ends.

#### Scenario: Audio in sync
- **WHEN** a video with music is exported
- **THEN** a camera move planned on a beat appears on that beat in the exported file

### Requirement: Weak or missing beat
When no reliable beat is detected (for example ambient music or speech), the system SHALL time the camera moves of a video that fits the song from the template's own timing, and SHALL tell the user that beat sync was not possible for this track.

#### Scenario: Ambient track
- **WHEN** the user adds a beatless ambient track
- **THEN** the video is still planned
- **AND** the user is told beat sync is not available for this track

### Requirement: Music sets the pace
When the video fits the song, the app SHALL decide from the music how long each photo is shown and when each move starts. Loud passages SHALL show photos for a shorter time than quiet ones. Moves SHALL prefer beats that stand out, and SHALL end on a beat when one lies within the template's move times. How long and how strong a move is SHALL NOT depend on how loud the music is. Every photo SHALL be shown for at least 1 second.

#### Scenario: Loud and quiet passages
- **WHEN** a track has a quiet intro and a loud chorus
- **THEN** photos are shown for longer during the intro than during the chorus

#### Scenario: Loudness of a transition
- **WHEN** a track has a quiet intro and a loud chorus
- **THEN** moves in the chorus are as long and as strong on average as those in the intro

#### Scenario: Moves land on the beat
- **WHEN** a video is planned for a track with a steady beat
- **THEN** moves start on a beat and end on one

#### Scenario: Song that only just fits
- **WHEN** a song is only just long enough for all photos
- **THEN** every photo is shown, for at least 1 second

## REMOVED Requirements

### Requirement: Intensity follows energy
**Reason**: transitions between photos are smooth and do not react to the music.
**Migration**: photos react to the sound while they are shown full screen. A template's `energyResponse` is applied at its middle for every move.

### Requirement: Camera moves with the beat
**Reason**: the camera no longer surges during moves. What happens during holds is now described by "Photos react to the sound".
**Migration**: none; existing projects keep their kind of reaction and its strength.
