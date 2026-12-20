# templates/infinite-zoom Specification

## Purpose

Defines Infinite Zoom, a template in which every photo contains the next one.

## Requirements

### Requirement: Photos inside photos
Infinite Zoom SHALL place every photo inside another, in the order in which they are shown, and the camera SHALL move between them by zooming. While a photo is held, the photo inside it SHALL NOT be visible.

#### Scenario: Falling into the next photo
- **WHEN** the camera leaves a photo
- **THEN** the next photo appears inside it and grows until it is full screen

#### Scenario: Held photo uncovered
- **WHEN** a photo is held
- **THEN** nothing covers any part of it

### Requirement: Settings
The user SHALL be able to change the direction (zooming in or pulling back), how far photos are turned inside each other, and their size, down to a single pixel.

#### Scenario: Pulling back
- **WHEN** the direction is set to pulling back
- **THEN** each photo shrinks until it is seen to be part of the next

### Requirement: Full-screen photos
Infinite Zoom SHALL show each held photo full screen, whole, still and in its original colours, as Collage Plane does, and SHALL support 5 to 100 photos.

#### Scenario: Any number of photos
- **WHEN** Infinite Zoom is used with 5 photos, and with 100
- **THEN** both give a valid video in which every photo is held full screen

### Requirement: Photo hidden in a single pixel
With the size set to a single pixel, the next photo SHALL start as large as one pixel of the photo around it. It SHALL grow while the camera zooms towards it, and SHALL be clearly visible by the time the pixels of the photo around it can be seen as squares.

#### Scenario: Zooming into a pixel
- **WHEN** the camera leaves a photo and the size is a single pixel
- **THEN** the next photo is one pixel large at first
- **AND** it grows without jumps until it is full screen

#### Scenario: Pulling back to a pixel
- **WHEN** the direction is pulling back and the size is a single pixel
- **THEN** each photo shrinks to one pixel of the next
