# Spec Delta

## ADDED Requirements

### Requirement: Time on each photo
The user SHALL be able to set how long each featured photo is held, from 1 to 10 seconds in steps of half a second. New projects SHALL start at 3 seconds. Every hold SHALL last at least the chosen time, and MAY last longer to fill the video or to wait for a beat. The user's choice SHALL replace the template's own hold times.

#### Scenario: Longer time on each photo
- **WHEN** the user sets the time on each photo to 5 seconds
- **THEN** every photo in the plan is held for at least 5 seconds

#### Scenario: Time on each photo with music
- **WHEN** a project with music has a time on each photo of 3 seconds
- **THEN** every photo is held for at least 3 seconds
- **AND** camera moves still start on beats

## MODIFIED Requirements

### Requirement: Video duration
With music, the video duration SHALL equal the music track's duration. Without music, the duration SHALL be the length the user sets, between 15 seconds and 10 minutes. When the user has not set a length, it SHALL be the template's suggested length, or longer when needed to show every photo once for the time on each photo, up to 10 minutes.

#### Scenario: Duration follows the song
- **WHEN** the project uses a 3 minute 12 second music track
- **THEN** the plan's duration is 3 minutes 12 seconds

#### Scenario: Duration set by the user
- **WHEN** there is no music and the user sets a length of 45 seconds
- **THEN** the plan's duration is 45 seconds

#### Scenario: Duration grows with the photos
- **WHEN** there is no music, the user has not set a length, and 40 photos are to be held for 4 seconds each
- **THEN** the plan is long enough to hold every photo for at least 4 seconds

### Requirement: Minimum time per photo
Each featured photo SHALL be held on screen for at least the time on each photo, or the template's minimum hold time when the project sets none. If the duration cannot give every photo at least one hold of that length, the system SHALL warn the user before generating and let them remove photos, choose a longer length or different music, or continue with a shorter hold time.

#### Scenario: Song too short for the photos
- **WHEN** the project has 100 photos, a 30 second song and the template's minimum hold is 1.5 seconds
- **THEN** the user is warned that the song is too short for all photos and shown the options
