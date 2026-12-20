## ADDED Requirements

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
