# studio-interface Specification

## Purpose

Organises the app so that the user makes a video in one place, seeing the result of every change as it is made.

## Requirements

### Requirement: One studio screen
An open project SHALL be shown on one screen holding the video preview, the export settings, the photos, the template, the pace and the music. No step SHALL require leaving the preview.

#### Scenario: Change the pace while watching
- **WHEN** the user changes the time on each photo
- **THEN** the preview on the same screen shows the changed video

### Requirement: Navigation
The app SHALL let the user go between the open project and the list of projects at any time, except while a video is being exported.

#### Scenario: Leave during an export
- **WHEN** a video is being exported
- **THEN** the way to the project list is unavailable
- **AND** the export's progress and cancel button stay visible

### Requirement: Template settings beside the video
The selected template's settings SHALL be shown with the template. Changing one SHALL change what is playing, whether that is the user's video or the template preview. The user SHALL be able to go back to the template's own settings in one step.

#### Scenario: Change a setting while watching
- **WHEN** the user changes the shape of the collage
- **THEN** the preview on the same screen shows the new shape

#### Scenario: Back to the template's own settings
- **WHEN** the user has changed settings and goes back to the template's own
- **THEN** every setting of that template has its default again

### Requirement: Pace with music
When the project has music, the pace panel SHALL NOT offer the time on each photo or the video length. It SHALL say that the music sets the pace, and show how many photos appear and the shortest and longest time a photo is shown.

#### Scenario: Music added
- **WHEN** the user adds a track
- **THEN** the time on each photo is replaced by a summary of the pace the music gives
