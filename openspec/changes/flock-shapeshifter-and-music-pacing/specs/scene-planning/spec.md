## MODIFIED Requirements

### Requirement: Minimum time per photo
Each featured photo SHALL be held on screen for at least the time on each photo, or the template's minimum hold time when the project sets none. With music, the minimum SHALL be 1 second. If the duration cannot give every photo at least one hold of that length, the system SHALL warn the user before generating and let them remove photos, choose a longer length or different music, or continue with a shorter hold time.

#### Scenario: Song too short for the photos
- **WHEN** the project has 100 photos and a 30 second song
- **THEN** the user is warned that the song is too short for all photos and shown the options

### Requirement: Time on each photo
Without music, the user SHALL be able to set how long each featured photo is held, from 1 to 10 seconds in steps of half a second. New projects SHALL start at 3 seconds. Every hold SHALL last at least the chosen time, and MAY last longer to fill the video. The user's choice SHALL replace the template's own hold times. With music, the choice SHALL have no effect, and SHALL apply again when the music is removed.

#### Scenario: Longer time on each photo
- **WHEN** the user sets the time on each photo to 5 seconds
- **THEN** every photo in the plan is held for at least 5 seconds

#### Scenario: Time on each photo with music
- **WHEN** music is added to a project with a time on each photo of 8 seconds
- **THEN** the video is the same as for any other time on each photo
