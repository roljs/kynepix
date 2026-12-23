## ADDED Requirements

### Requirement: Size of videos with particles
Where the device lets the app set the quality of each frame, frames full of flying particles SHALL be stored more coarsely than photos, so that the video stays small enough to play smoothly. Photos shown full screen SHALL keep the full quality, and the quality SHALL change gradually.

#### Scenario: Point Cloud exported
- **WHEN** a Point Cloud video is exported at 1080p and 30 frames per second
- **THEN** frames in the middle of a transition are stored more coarsely
- **AND** held photos are stored as finely as in any other template
