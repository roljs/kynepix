# project-storage Specification

## Purpose

Keeps the user's video projects on the device so a video can be reopened, adjusted and exported again later, without accounts or cloud services.

## Requirements

### Requirement: Project contents
A project SHALL record its name, references to its photos and the dates they were taken, the order of the photos, the chosen template and template version, the settings chosen for each template, the seed, pinned photos, the music track reference and its analysis, the duration setting, the time on each photo, and the last-used export settings. Projects saved before one of these existed SHALL open: with the template's own timing, shuffled photos, and each template's own settings.

#### Scenario: Settings restored
- **WHEN** the user reopens a project last exported at 4K, 60 fps, 9:16
- **THEN** the export settings show 4K, 60 fps and 9:16

#### Scenario: Time on each photo restored
- **WHEN** the user sets the time on each photo to 5 seconds and reopens the project
- **THEN** the time on each photo is still 5 seconds

#### Scenario: Settings remembered for each template
- **WHEN** the user changes the settings of two templates and reopens the project
- **THEN** each template still has the settings chosen for it

### Requirement: Automatic saving
The system SHALL save changes to a project automatically, so closing the app never loses project changes.

#### Scenario: App closed after a change
- **WHEN** the user re-rolls a video and closes the app without saving
- **THEN** reopening the project shows the re-rolled video

### Requirement: Project list
The system SHALL show the user's projects with their names, a thumbnail and the date last changed, and SHALL let the user open, rename, duplicate and delete projects. Deleting a project SHALL NOT delete its photos or music.

#### Scenario: Delete a project
- **WHEN** the user deletes a project
- **THEN** it leaves the project list
- **AND** its original photos and music file still exist

### Requirement: Reproducible re-export
Re-exporting an unchanged project with the same app version and export settings on the same device SHALL produce a video with the same content as the earlier export.

#### Scenario: Export again a month later
- **WHEN** the user reopens an unchanged project and exports it with the same settings
- **THEN** the new video shows the same photos, camera path and motion as the first

### Requirement: Missing source files
Projects SHALL reference photos and music in their original locations rather than copying them. When referenced files are missing on opening, the system SHALL list them and let the user locate them again or remove them from the project.

#### Scenario: Photo folder moved
- **WHEN** the user moved the folder holding 10 of a project's photos and opens the project
- **THEN** the 10 missing photos are listed
- **AND** pointing to the new folder restores them all

### Requirement: Projects stay on the device
Projects SHALL be stored only on the device. The system SHALL NOT require an account or a network connection to create, save or open projects.

#### Scenario: No account
- **WHEN** a user installs the app and creates a project
- **THEN** no sign-in or account is asked for
