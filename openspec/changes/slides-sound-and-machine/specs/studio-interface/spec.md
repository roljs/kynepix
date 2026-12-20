## ADDED Requirements

### Requirement: Slides panel
The studio SHALL have a step for the title and outro slides with a picture of each slide that changes as the user edits it. Its controls SHALL work with the keyboard and by touch. Editing a slide SHALL show that slide in the preview.

#### Scenario: Edit the title
- **WHEN** the user turns the title slide on and types a title
- **THEN** the slide's picture and the video's first frame show it

### Requirement: Sound controls
With music, the studio SHALL show next to it the fades and a switch for whether the video reacts to the sound. While it does, the kind of reaction and its strength SHALL be shown too. Without music it SHALL show none of them.

#### Scenario: Music added
- **WHEN** the user adds a song
- **THEN** the controls for the fades and for the reaction appear

#### Scenario: Reaction turned off
- **WHEN** the user turns the reaction off
- **THEN** its kind and strength disappear, the fades stay, and the time on each photo and the video length appear

### Requirement: Sections that close
Each section of the panel beside the preview SHALL open and close from its heading, by mouse, touch and keyboard. A closed section SHALL show in a few words what is chosen in it. The device SHALL remember which sections are closed. A message that leads the user to a section SHALL open it.

#### Scenario: Close a section
- **WHEN** the user clicks the heading of the template section
- **THEN** only its heading and the name of the chosen template remain
- **AND** it is still closed when the app is opened again

#### Scenario: Led to a closed section
- **WHEN** the photos section is closed and the user follows a warning to remove some photos
- **THEN** the photos section opens

## MODIFIED Requirements

### Requirement: Pace with music
When the project has music and reacts to it, the pace panel SHALL NOT offer the time on each photo or the video length. It SHALL say that the music sets the pace, and show how many photos appear and the shortest and longest time a photo is shown.

#### Scenario: Music added
- **WHEN** the user adds a track to a project that reacts to the sound
- **THEN** the time on each photo is replaced by a summary of the pace the music gives
