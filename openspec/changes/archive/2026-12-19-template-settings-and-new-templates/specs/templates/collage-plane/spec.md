# Spec Delta


## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Shuffled photo visits
Unless the user orders the photos by date, the camera SHALL visit them in an order shuffled by the seed, subject to pinned first and last photos. Consecutive visits SHALL NOT be to adjacent tiles more than half of the time, so that flights cross the collage.

#### Scenario: Flights cross the collage
- **WHEN** a 30-photo Collage Plane plan is generated with shuffled photos
- **THEN** at most half of the consecutive visits are between adjacent tiles

### Requirement: Flight between photos
Each move SHALL pull the camera back from the current photo, fly along a curved path, and settle onto the next photo. Moves SHALL accelerate and slow smoothly, with a slight sideways overshoot and settle on arrival.

#### Scenario: Camera pulls back during a move
- **WHEN** the camera moves between two distant photos
- **THEN** midway through the move more of the collage is visible than during either photo's hold
