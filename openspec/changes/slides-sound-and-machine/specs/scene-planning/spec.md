## ADDED Requirements

### Requirement: Places that differ per visit
A template whose photos move SHALL be able to give a photo a different place at each visit. The camera SHALL hold each visit at that visit's place, with the photo still, whole and facing it.

#### Scenario: Photo visited twice
- **WHEN** a photo of Mobile is shown twice in one video
- **THEN** it is full screen both times, although it hangs in a different place

## MODIFIED Requirements

### Requirement: Video duration
When the video fits its song, its duration SHALL equal the music track's duration. Otherwise the duration SHALL be the length the user sets, between 15 seconds and 1 hour. When the user has not set a length, it SHALL be the template's suggested length, or longer when needed to show every photo once for the time on each photo, up to 1 hour.

#### Scenario: Duration follows the song
- **WHEN** the video fits a 3 minute 12 second music track
- **THEN** the plan's duration is 3 minutes 12 seconds

#### Scenario: Duration set by the user
- **WHEN** there is no music and the user sets a length of 45 seconds
- **THEN** the plan's duration is 45 seconds

#### Scenario: Many photos for a long time
- **WHEN** 200 photos are to be held for 10 seconds each and the user has not set a length
- **THEN** the plan is long enough for all of them

#### Scenario: Duration grows with the photos
- **WHEN** there is no music, the user has not set a length, and 40 photos are to be held for 4 seconds each
- **THEN** the plan is long enough to hold every photo for at least 4 seconds

### Requirement: Minimum time per photo
Each featured photo SHALL be held on screen for at least the time on each photo, or the template's minimum hold time when the project sets none. When the video fits its song, the minimum SHALL be 1 second. If the duration cannot give every photo at least one hold of that length, the system SHALL warn the user before generating and let them remove photos, choose a longer length, different music or their own timing, or continue with a shorter hold time.

#### Scenario: Song too short for the photos
- **WHEN** the project has 200 photos and a 30 second song
- **THEN** the user is warned that the song is too short for all photos and shown the options

### Requirement: Time on each photo
Without music, or with music and their own timing, the user SHALL be able to set how long each featured photo is held, from 1 to 10 seconds in steps of half a second. New projects SHALL start at 3 seconds. Every hold SHALL last at least the chosen time, and MAY last longer to fill the video. The user's choice SHALL replace the template's own hold times. While the video fits its song, the choice SHALL be kept but have no effect.

#### Scenario: Longer time on each photo
- **WHEN** the user sets the time on each photo to 5 seconds
- **THEN** every photo in the plan is held for at least 5 seconds

#### Scenario: Time on each photo with music
- **WHEN** the video fits its song in a project with a time on each photo of 8 seconds
- **THEN** the video is the same as for any other time on each photo
