## ADDED Requirements

### Requirement: Saving from a browser
In a browser with a save dialog, the user SHALL choose the file and its place. In others, the video SHALL be downloaded under the project's name when it is finished, and on devices that can share files the user SHALL be able to share it. A cancelled or failed export SHALL NOT download or leave a file.

#### Scenario: Browser without a save dialog
- **WHEN** the user exports in a browser without a save dialog
- **THEN** the finished video is downloaded under the project's name

#### Scenario: Cancel in a browser
- **WHEN** the user cancels an export in a browser
- **THEN** nothing is downloaded and no part of the video is left in the browser's storage

#### Scenario: Leave during an export
- **WHEN** the user tries to close the page while a video is being exported
- **THEN** the browser asks first
