# music-sync Specification

## Purpose

Lets the user add a music track to a video and makes the camera moves and world motion follow the music's beats and energy, using analysis that runs entirely on the device.

## Requirements

### Requirement: Optional music track
The user SHALL be able to add one music track to a project from a local MP3, AAC (including M4A) or WAV file, replace it, or remove it. A video without music SHALL still be generated using the template's own timing.

#### Scenario: Add a track
- **WHEN** the user adds an MP3 file to the project
- **THEN** the project uses that track and the video is re-planned to follow it

#### Scenario: Unsupported audio
- **WHEN** the user adds an audio file that cannot be decoded
- **THEN** the track is not added and the user is told the file could not be read

### Requirement: On-device music analysis
The system SHALL analyse the music on the device to find its beat times, tempo and an energy level over time. Analysis results SHALL be stored with the project so the same track is not analysed again.

#### Scenario: Analysis reused
- **WHEN** the user reopens a project whose track was already analysed
- **THEN** the video is planned without analysing the track again

### Requirement: Camera moves start on beats
With music, each camera move between featured photos SHALL start on a detected beat, within one frame at the output frame rate.

#### Scenario: Moves aligned to beats
- **WHEN** a video is planned for a track at 120 beats per minute and exported at 30 fps
- **THEN** every camera move starts within one frame of a detected beat

### Requirement: Intensity follows energy
The strength of world motion and the speed of camera moves SHALL follow the music's energy: louder, denser passages SHALL produce stronger motion than quiet passages, within the bounds the template declares.

#### Scenario: Quiet and loud passages
- **WHEN** a track has a quiet intro and a loud chorus
- **THEN** world motion during the chorus is stronger than during the intro
- **AND** both stay within the template's declared range

### Requirement: Music in the output
The exported video SHALL contain the music track, starting at time 0 and in sync with the picture. The video SHALL end when the track ends.

#### Scenario: Audio in sync
- **WHEN** a video with music is exported
- **THEN** a camera move planned on a beat appears on that beat in the exported file

### Requirement: Weak or missing beat
When no reliable beat is detected (for example ambient music or speech), the system SHALL time camera moves from the template's own timing and the music's energy, and SHALL tell the user that beat sync was not possible for this track.

#### Scenario: Ambient track
- **WHEN** the user adds a beatless ambient track
- **THEN** the video is still planned
- **AND** the user is told beat sync is not available for this track

### Requirement: Music sets the pace
With music, the app SHALL decide how long each photo is shown, how long each move lasts and when it starts, from the music alone. Loud passages SHALL show photos for a shorter time than quiet ones. Moves SHALL prefer beats that stand out, and SHALL end on a beat when one lies within the template's move times. Every photo SHALL be shown for at least 1 second.

#### Scenario: Loud and quiet passages
- **WHEN** a track has a quiet intro and a loud chorus
- **THEN** photos are shown for longer during the intro than during the chorus

#### Scenario: Moves land on the beat
- **WHEN** a video is planned for a track with a steady beat
- **THEN** moves start on a beat and end on one

#### Scenario: Song that only just fits
- **WHEN** a song is only just long enough for all photos
- **THEN** every photo is shown, for at least 1 second

### Requirement: Camera moves with the beat
With a reliable beat, the camera SHALL surge with every beat during moves, and lean slightly towards the photo on every beat during holds, more strongly on hard beats and in loud passages. A held photo SHALL stay full screen: the camera SHALL never lean away from it, nor lean in by more than 2 percent.

#### Scenario: Camera answers to the beat
- **WHEN** a beat falls while a photo is held
- **THEN** the camera leans in slightly and returns, without showing anything around the photo
