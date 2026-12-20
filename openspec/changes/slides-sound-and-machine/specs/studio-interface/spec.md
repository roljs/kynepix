## ADDED Requirements

### Requirement: Slides panel
The studio SHALL have a step for the title and outro slides with a picture of each slide that changes as the user edits it. Its controls SHALL work with the keyboard and by touch. Editing a slide SHALL show that slide in the preview.

#### Scenario: Edit the title
- **WHEN** the user turns the title slide on and types a title
- **THEN** the slide's picture and the video's first frame show it

### Requirement: Sound controls
With music, the studio SHALL show next to it the fades and a switch for whether photos react to the sound. While they do, the kind of reaction and its strength SHALL be shown too. Without music it SHALL show none of them.

#### Scenario: Music added
- **WHEN** the user adds a song
- **THEN** the controls for the fades and for the reaction appear

#### Scenario: Reaction turned off
- **WHEN** the user turns the reaction off
- **THEN** its kind and strength disappear, and the fades and the pace stay as they are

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
When the project has music, the pace panel SHALL offer two choices: fitting the song, and the user's own timing. With their own timing it SHALL offer the time on each photo and the video length. When the video fits the song it SHALL NOT offer them. It SHALL then say that the music sets the pace, and show how many photos appear and the shortest and longest time a photo is shown.

#### Scenario: Music added
- **WHEN** the user adds a track to a project
- **THEN** the time on each photo is replaced by a summary of the pace the music gives

#### Scenario: Own timing chosen
- **WHEN** the user chooses their own timing
- **THEN** the time on each photo and the video length appear, with the values they had, and the reaction to the sound stays as it was
