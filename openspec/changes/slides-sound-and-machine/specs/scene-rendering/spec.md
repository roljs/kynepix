## ADDED Requirements

### Requirement: Full-screen preview
The user SHALL be able to show the preview on the whole screen and to leave it again, by a button or by double-clicking the picture, and to leave with Escape. The video SHALL be as large as the screen allows, whole and in its own shape, and drawn for that size. Entering and leaving SHALL NOT interrupt playback. Where a browser offers no full screen, the preview SHALL fill its window.

#### Scenario: Watch on the whole screen
- **WHEN** the user plays the video and chooses full screen
- **THEN** the video goes on playing over the whole screen

#### Scenario: Browser without full screen
- **WHEN** the user chooses full screen in a browser that has none, as on an iPhone
- **THEN** the preview fills the window, and the same button leaves it

### Requirement: Full-screen controls
In full screen, playing, the timeline and the time SHALL stay available. They and the pointer SHALL disappear while the video plays and nothing is touched, and come back at a movement.

#### Scenario: Controls out of the way
- **WHEN** the video plays full screen and the user does nothing for a few seconds
- **THEN** only the video is seen, until the user moves the pointer, touches the screen or presses a key

#### Scenario: Space bar
- **WHEN** the preview is full screen and the user presses the space bar
- **THEN** the video pauses, and goes on when they press it again

### Requirement: Uninterrupted preview
The preview SHALL go on playing when the picture of an edited slide becomes ready. When it ends, it SHALL show the video's last frame, also on a device that cannot draw at full speed.

#### Scenario: Played right after a slide was edited
- **WHEN** the user changes the title slide and immediately presses Play
- **THEN** the video plays on, with the changed slide

#### Scenario: End on a slow device
- **WHEN** the video ends while a slow device is still drawing an earlier frame
- **THEN** the preview shows the last frame and the full time

## MODIFIED Requirements

### Requirement: Faithful photo colours
While a photo is held, its colours SHALL match the original photo, within 3 of 255 levels in the preview, except where it reacts to the sound. Lighting and shadows SHALL only change the look of photos while the world is moving.

#### Scenario: Colours of a held photo
- **WHEN** a photo with white, grey, skin-tone and strongly coloured areas is held
- **THEN** each of those areas has the original's colour

#### Scenario: Nothing to react to
- **WHEN** a photo that reacts to the sound is held during a silent passage
- **THEN** it looks the same as a photo that does not react, apart from the dots that sound levels leave at its foot

### Requirement: Sharp preview
The preview SHALL be drawn at the pixel size at which it is shown on the screen, up to a 1440p frame. A photo that is kept smaller than it is shown SHALL be replaced by a sharper one from its file within moments, without holding up the picture.

#### Scenario: Preview on a high-density display
- **WHEN** the preview is shown 900 points wide on a display with 2 pixels per point
- **THEN** it is drawn 1800 pixels wide

#### Scenario: Photo of a large project
- **WHEN** one of 200 photos is shown on the whole screen
- **THEN** it is as sharp as its file and the frame allow
