# Spec Delta

## MODIFIED Requirements

### Requirement: Hold on each photo
While a photo is featured, it SHALL be shown full screen: the whole photo, uncropped, reaching the frame's edges in at least one direction. The other photos SHALL be faded out, and the plane SHALL be flat and still. The rest of the collage SHALL fade back in as the camera leaves.

#### Scenario: Featured photo readable
- **WHEN** the video is paused during a photo's hold
- **THEN** the whole featured photo is visible and covers the full width or height of the frame

#### Scenario: Featured photo alone on screen
- **WHEN** a portrait photo is held in a landscape video
- **THEN** only the background is visible beside it

#### Scenario: Collage returns during the flight
- **WHEN** the camera is midway between two photos
- **THEN** the other photos of the collage are fully visible
