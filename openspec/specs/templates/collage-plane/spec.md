# templates/collage-plane Specification

## Purpose

Defines Collage Plane, the first built-in template: all photos packed into one large connected collage that bends and ripples in 3D while the camera flies from photo to photo.

## Requirements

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
Unless the user orders the photos by date, the camera SHALL visit them in an order shuffled by the seed, subject to pinned first and last photos. Consecutive visits SHALL NOT be to adjacent tiles more than half of the time, so that flights cross the collage.

#### Scenario: Flights cross the collage
- **WHEN** a 30-photo Collage Plane plan is generated with shuffled photos
- **THEN** at most half of the consecutive visits are between adjacent tiles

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

### Requirement: Flight between photos
Each move SHALL pull the camera back from the current photo, fly along a curved path, and settle onto the next photo. Moves SHALL accelerate and slow smoothly, with a slight sideways overshoot and settle on arrival.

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

### Requirement: Collage shapes
The user SHALL be able to choose the collage's shape: flat, a semicircle, around a cylinder, inside a cylinder, around a sphere, or a shape picked by the seed. Flat SHALL be the default. On every shape, photos SHALL NOT overlap, and a held photo SHALL look the same as on the flat collage.

#### Scenario: Around a sphere
- **WHEN** a collage of 24 photos is wrapped around a sphere
- **THEN** all 24 photos face outward without overlapping
- **AND** each is shown full screen, flat and uncropped while it is held

### Requirement: Camera and motion settings
The user SHALL be able to set how high the camera flies, how far it looks along the collage, and whether flights stay over the collage or also go around and under it. The user SHALL be able to choose the kind of collage motion (a mix, ripples, bends, tilts, warps or still) and its strength.

#### Scenario: Higher flights
- **WHEN** the camera height is set to high instead of low
- **THEN** the camera is further from the collage midway through each flight

#### Scenario: Under the collage
- **WHEN** the flight path is set to mostly around and under
- **THEN** some flights pass behind the collage and return to the front

#### Scenario: Still collage
- **WHEN** the motion is set to still
- **THEN** the collage does not deform during any flight
