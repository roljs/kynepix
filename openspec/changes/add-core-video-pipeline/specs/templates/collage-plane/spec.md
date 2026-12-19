# Spec Delta

## Purpose

Defines Collage Plane, the first built-in template: all photos packed into one large connected collage that bends and ripples in 3D while the camera flies from photo to photo.

## ADDED Requirements

### Requirement: Collage layout
Collage Plane SHALL arrange all of the project's photos as tiles of one connected, rectangular collage. Tiles SHALL NOT overlap, gaps between tiles SHALL be a single uniform margin, and the collage's overall shape SHALL roughly match the video's aspect ratio.

#### Scenario: Packing 37 photos
- **WHEN** a project with 37 photos uses Collage Plane
- **THEN** all 37 photos appear as non-overlapping tiles in one rectangle with uniform gaps

### Requirement: Photos keep their character
Each tile's aspect ratio SHALL stay close to its photo's own aspect ratio, so that no more than a quarter of any photo's width or height is cropped away.

#### Scenario: Portrait photo stays portrait
- **WHEN** a 2:3 portrait photo is packed into the collage
- **THEN** its tile is taller than it is wide and at least three quarters of the photo's width and height remain visible

### Requirement: Layout varies with the seed
Different seeds SHALL produce different collage arrangements of the same photos.

#### Scenario: Two seeds, two collages
- **WHEN** the same 20 photos are planned with two different seeds
- **THEN** the two collages place the photos differently

### Requirement: Shuffled photo visits
The camera SHALL visit the photos in an order shuffled by the seed, subject to pinned first and last photos. Consecutive visits SHALL NOT be to adjacent tiles more than half of the time, so that flights cross the collage.

#### Scenario: Flights cross the collage
- **WHEN** a 30-photo Collage Plane plan is generated
- **THEN** at most half of the consecutive visits are between adjacent tiles

### Requirement: Hold on each photo
While a photo is featured, the camera SHALL frame it so it fills most of the frame without its edges being cut off, and the plane SHALL be calm enough that the photo is clearly readable.

#### Scenario: Featured photo readable
- **WHEN** the video is paused during a photo's hold
- **THEN** the whole featured photo is visible and covers at least 70 percent of the frame's width or height

### Requirement: Flight between photos
Each move SHALL pull the camera back from the current photo, fly along a curved path above the plane, and settle onto the next photo. Moves SHALL accelerate and slow smoothly, with a slight overshoot and settle on arrival.

#### Scenario: Camera pulls back during a move
- **WHEN** the camera moves between two distant photos
- **THEN** midway through the move more of the collage is visible than during either photo's hold

### Requirement: Plane deformation during flights
During each move the plane SHALL deform in 3D using physics: tilting, bending, rippling or warping (Warp Field style bulges and pinches). The kind and strength of deformation SHALL vary by seed and follow music energy, and the plane SHALL return to calm before the next hold begins.

#### Scenario: Ripple then settle
- **WHEN** a move with a ripple deformation plays
- **THEN** the plane ripples during the flight
- **AND** the plane is calm when the next photo's hold begins

### Requirement: Photo count range
Collage Plane SHALL support projects of 5 to 100 photos.

#### Scenario: Smallest collage
- **WHEN** a project with 5 photos uses Collage Plane
- **THEN** a valid plan and video are produced
