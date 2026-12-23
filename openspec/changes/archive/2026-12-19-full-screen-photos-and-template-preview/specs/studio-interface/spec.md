# Spec Delta

## Purpose

Organises the app so that the user makes a video in one place, seeing the result of every change as it is made.

## ADDED Requirements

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
