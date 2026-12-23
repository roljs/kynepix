# Spec Delta

## MODIFIED Requirements

### Requirement: Project contents
A project SHALL record its name, references to its photos, the chosen template and template version, the seed, pinned photos, the music track reference and its analysis, the duration setting, the time on each photo, and the last-used export settings. Projects saved before the time on each photo existed SHALL open and keep the template's own timing.

#### Scenario: Settings restored
- **WHEN** the user reopens a project last exported at 4K, 60 fps, 9:16
- **THEN** the export settings show 4K, 60 fps and 9:16

#### Scenario: Time on each photo restored
- **WHEN** the user sets the time on each photo to 5 seconds and reopens the project
- **THEN** the time on each photo is still 5 seconds
