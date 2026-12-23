# video-export Specification

## Purpose

Renders a project's video frame by frame into a standard MP4 file at the resolution, frame rate and aspect ratio the user chooses, matching what the preview shows.

## Requirements

### Requirement: Output format
The system SHALL export videos as MP4 files with H.264 video and, when the project has music, AAC audio. Exported files SHALL play in the default video players of Windows, macOS, iOS and Android.

#### Scenario: Plays in the system player
- **WHEN** an exported video is opened in the Windows default video player
- **THEN** it plays with picture and sound

### Requirement: Aspect ratio choice
The user SHALL choose the video's aspect ratio from 16:9 (landscape), 9:16 (portrait) and 1:1 (square). The aspect ratio SHALL also apply to the preview.

#### Scenario: Portrait video
- **WHEN** the user chooses 9:16 and exports
- **THEN** the exported video is taller than it is wide, in a 9:16 ratio

### Requirement: Resolution choice
The user SHALL choose the output resolution from the presets 720p, 1080p, 1440p and 4K (2160p). The preset sets the short side of the frame, and the long side follows the aspect ratio; for example 1080p is 1920x1080 at 16:9, 1080x1920 at 9:16 and 1080x1080 at 1:1. The default SHALL be 1080p.

#### Scenario: 4K landscape
- **WHEN** the user chooses 4K at 16:9
- **THEN** the exported video is 3840x2160 pixels

#### Scenario: 1080p square
- **WHEN** the user chooses 1080p at 1:1
- **THEN** the exported video is 1080x1080 pixels

### Requirement: Frame rate choice
The user SHALL choose the output frame rate from the presets 24, 25, 30, 50 and 60 frames per second. The default SHALL be 30.

#### Scenario: 60 fps export
- **WHEN** the user chooses 60 fps for a 40 second video
- **THEN** the exported video runs at 60 fps and contains 2400 frames

### Requirement: Presets limited by device capability
The system SHALL check which resolution and frame rate combinations the device can encode. Combinations it cannot encode SHALL be shown as unavailable with the reason. Combinations it can encode but only slowly SHALL be marked with an estimated export time.

#### Scenario: Encoder cannot do 4K
- **WHEN** the device's video encoder supports at most 1440p
- **THEN** 4K is shown as unavailable on this device

### Requirement: Exported video matches the plan
Export SHALL render every frame at its exact time in the scene plan, independent of how fast the device renders. The exported video's duration SHALL equal the plan's duration to within one frame.

#### Scenario: Slow device still exact
- **WHEN** a device takes 4 minutes to export a 1 minute video
- **THEN** the exported video lasts 1 minute and its motion matches the preview

### Requirement: Export progress and cancel
During export the system SHALL show progress and an estimated time remaining, and SHALL let the user cancel. A cancelled or failed export SHALL NOT leave a partial video file behind.

#### Scenario: Cancel mid-export
- **WHEN** the user cancels an export at 60 percent
- **THEN** the export stops and no video file is left at the destination

#### Scenario: Disk full
- **WHEN** the destination runs out of space during export
- **THEN** the export fails with a message saying the disk is full
- **AND** no partial video file is left

### Requirement: Export destination
The user SHALL choose where the exported file is saved and its file name, defaulting to the project's name. The system SHALL ask before overwriting an existing file.

#### Scenario: Existing file
- **WHEN** the chosen file name already exists
- **THEN** the user is asked whether to replace it

### Requirement: Photo detail and colour in the export
Each featured photo SHALL be drawn from its original file at the full size it has in the video, at every output resolution. It SHALL NOT be drawn from a smaller copy when the original has more detail. Its colours in the exported file SHALL match the original within 6 of 255 levels.

#### Scenario: Fine detail at 1080p
- **WHEN** a 12 megapixel photo with small text is exported at 1080p
- **THEN** at least 85 percent of the fine detail of the original, scaled to the same size, is kept in the exported frame

#### Scenario: Colours in the exported file
- **WHEN** a photo with white, grey, skin-tone and strongly coloured areas is exported
- **THEN** each of those areas in the exported frame has the original's colour
