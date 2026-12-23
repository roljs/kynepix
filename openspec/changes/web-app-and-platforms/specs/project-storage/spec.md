## MODIFIED Requirements

### Requirement: Missing source files
The desktop app's projects SHALL reference photos and music in their original locations rather than copying them. When referenced files are missing on opening, the system SHALL list them and let the user locate them again or remove them from the project.

#### Scenario: Photo folder moved
- **WHEN** the user moved the folder holding 10 of a project's photos and opens the project
- **THEN** the 10 missing photos are listed
- **AND** pointing to the new folder restores them all

## ADDED Requirements

### Requirement: Photos kept by the web app
The web app SHALL keep a copy of each project's photos and music in the browser's private storage, because a browser cannot open them again from their original place. The same file SHALL be stored once, and SHALL be removed when no project uses it any more. If the browser has removed them, they SHALL be listed as missing and the user SHALL be able to choose them again.

#### Scenario: Reopen in the browser
- **WHEN** the user closes the browser and opens a project again
- **THEN** its photos, music and settings are there without choosing them again

#### Scenario: Delete the last project with a photo
- **WHEN** two projects share their photos and both are deleted
- **THEN** the photos are kept after the first is deleted and removed after the second

#### Scenario: Storage cleared
- **WHEN** the browser has removed a project's photos and the user chooses them again
- **THEN** the project is complete again, with the same order and settings
