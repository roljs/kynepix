## MODIFIED Requirements

### Requirement: Settings
The user SHALL be able to change the direction (zooming in or pulling back), how far photos are turned inside each other, and their size, down to a single pixel.

#### Scenario: Pulling back
- **WHEN** the direction is set to pulling back
- **THEN** each photo shrinks until it is seen to be part of the next

## ADDED Requirements

### Requirement: Photo hidden in a single pixel
With the size set to a single pixel, the next photo SHALL start as large as one pixel of the photo around it. It SHALL grow while the camera zooms towards it, and SHALL be clearly visible by the time the pixels of the photo around it can be seen as squares.

#### Scenario: Zooming into a pixel
- **WHEN** the camera leaves a photo and the size is a single pixel
- **THEN** the next photo is one pixel large at first
- **AND** it grows without jumps until it is full screen

#### Scenario: Pulling back to a pixel
- **WHEN** the direction is pulling back and the size is a single pixel
- **THEN** each photo shrinks to one pixel of the next
