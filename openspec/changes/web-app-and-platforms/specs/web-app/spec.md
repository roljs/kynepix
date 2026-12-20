## ADDED Requirements

### Requirement: The studio in a browser
Kynepix SHALL run in a web browser with the same templates, settings, preview and export as the desktop app, without an account.

#### Scenario: Make a video in the browser
- **WHEN** the user opens the web app, adds 12 photos and music, chooses a template and exports
- **THEN** an MP4 with the chosen size, frame rate and the music is saved

### Requirement: Nothing leaves the device
The web app SHALL only ask its own address for its own files. It SHALL NOT send photos, music, projects or data derived from them anywhere, and the browser SHALL be told to refuse any other connection.

#### Scenario: Watch the network
- **WHEN** the user adds photos, makes a video and exports it
- **THEN** every request the page makes is for the app's own files, and none of them sends data

### Requirement: Works offline
Once it has been opened, the web app SHALL start and work without a network connection.

#### Scenario: Open without a connection
- **WHEN** the user has opened the web app before and opens it again without a connection
- **THEN** it starts, shows the projects, and can open, play and export one

### Requirement: Installable
The web app SHALL offer what browsers need to install it as an app or add it to a phone's home screen.

#### Scenario: Add to the home screen
- **WHEN** a browser checks whether the web app can be installed
- **THEN** it finds a name, icons, a start page and that it works offline

### Requirement: Browsers that cannot run it
In a browser that lacks what Kynepix needs, the web app SHALL say so and what to do, rather than fail later.

#### Scenario: No private storage
- **WHEN** the browser does not let the page store files
- **THEN** the user is told that projects cannot be kept and what to change
