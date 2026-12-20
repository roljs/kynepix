## MODIFIED Requirements

### Requirement: Photo count range
Collage Plane SHALL support projects of 5 to 200 photos.

#### Scenario: Smallest collage
- **WHEN** a project with 5 photos uses Collage Plane
- **THEN** a valid plan and video are produced

### Requirement: Plane deformation during flights
During each move the plane SHALL deform in 3D using physics: tilting, bending, rippling or warping (Warp Field style bulges and pinches). The kind and strength of deformation SHALL vary by seed and SHALL NOT depend on the music, and the plane SHALL return to calm before the next hold begins.

#### Scenario: Ripple then settle
- **WHEN** a move with a ripple deformation plays
- **THEN** the plane ripples during the flight
- **AND** the plane is calm when the next photo's hold begins
