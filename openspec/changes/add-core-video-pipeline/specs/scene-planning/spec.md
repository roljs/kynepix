# Spec Delta

## Purpose

Turns a template, the project's photos, a seed and an optional music analysis into a scene plan: a complete, engine-independent description of the video that rendering, preview and export all follow.

## ADDED Requirements

### Requirement: Scene plan contents
The system SHALL produce a scene plan containing: the video duration, the position, size and orientation of every photo in the world, the photo visit order, the camera keyframes with their times, the world motion events with their times and parameters, and the music timing used, if any.

#### Scenario: Plan describes the whole video
- **WHEN** a plan is generated for 20 photos with the Collage Plane template and no music
- **THEN** the plan places all 20 photos and gives camera keyframes from time 0 to the end of the video

### Requirement: Plans are deterministic
Generating a plan twice from the same template, template version, photos, seed, settings and music SHALL produce identical plans.

#### Scenario: Same inputs, same plan
- **WHEN** a plan is generated twice with seed 42 and identical inputs
- **THEN** the two serialized plans are identical

### Requirement: Plans are engine-independent data
A scene plan SHALL be plain serializable data that can be generated, saved and inspected without a display, a GPU or a rendering engine.

#### Scenario: Plan generated without graphics
- **WHEN** plan generation runs in an automated test with no display or GPU
- **THEN** a complete plan is produced and can be saved as JSON

### Requirement: Every photo is featured
Each photo in the project SHALL be the camera's focus at least once. When the video is longer than one pass through all photos, photos SHALL be revisited, and no photo SHALL be revisited before every photo has been featured once.

#### Scenario: Single pass
- **WHEN** a plan is generated for 15 photos and a duration that fits one pass
- **THEN** each photo is featured exactly once

#### Scenario: Revisits after a full pass
- **WHEN** a plan is generated for 5 photos and a duration long enough for 12 visits
- **THEN** every photo is featured before any photo is featured a second time

### Requirement: Pinned first and last photos
The user SHALL be able to pin one photo to be featured first and one photo to be featured last. All other order is chosen by the template and the seed.

#### Scenario: Pinned opening photo
- **WHEN** the user pins photo P as the first photo
- **THEN** every plan generated for the project, whatever the seed, features P first

### Requirement: Video duration
With music, the video duration SHALL equal the music track's duration. Without music, the duration SHALL be the length the user sets, between 15 seconds and 10 minutes, defaulting to the template's suggested length.

#### Scenario: Duration follows the song
- **WHEN** the project uses a 3 minute 12 second music track
- **THEN** the plan's duration is 3 minutes 12 seconds

#### Scenario: Duration set by the user
- **WHEN** there is no music and the user sets a length of 45 seconds
- **THEN** the plan's duration is 45 seconds

### Requirement: Minimum time per photo
Each featured photo SHALL be held on screen for at least the template's minimum hold time. If the duration cannot give every photo at least one hold of that length, the system SHALL warn the user before generating and let them remove photos, choose a longer length or different music, or continue with a shorter hold time.

#### Scenario: Song too short for the photos
- **WHEN** the project has 100 photos, a 30 second song and the template's minimum hold is 1.5 seconds
- **THEN** the user is warned that the song is too short for all photos and shown the options

### Requirement: Re-roll the whole video
The user SHALL be able to re-roll the video, which replaces the project's seed with a new one and regenerates the plan. The previous seed SHALL be restorable with undo.

#### Scenario: Re-roll and undo
- **WHEN** the user re-rolls the video and then chooses undo
- **THEN** the plan returns to the one generated from the previous seed

### Requirement: Re-roll a single camera move
The user SHALL be able to re-roll one camera move between two featured photos. Only that move and its world motion SHALL change; every other part of the plan SHALL stay the same.

#### Scenario: One move changes
- **WHEN** the user re-rolls the move from the 3rd to the 4th featured photo
- **THEN** that move's camera keyframes and world motion change
- **AND** all other keyframes, events and the visit order are unchanged
