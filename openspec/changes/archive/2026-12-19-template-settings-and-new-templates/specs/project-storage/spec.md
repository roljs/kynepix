# Spec Delta


## MODIFIED Requirements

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
