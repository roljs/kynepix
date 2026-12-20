## ADDED Requirements

### Requirement: Photos made of particles
Point Cloud SHALL take the photo on screen apart into particles with the colours of the photo, and SHALL form the next photo from particles. A held photo SHALL be shown whole, full screen, still and in its original colours, and nothing SHALL jump where a hold ends or begins. Point Cloud SHALL support 5 to 200 photos.

#### Scenario: Transition
- **WHEN** one photo turns into the next
- **THEN** grains come off the first in patches, drift, and settle as the second

#### Scenario: Photo at rest
- **WHEN** the last grain has settled
- **THEN** the frame is the same as that of the photo shown full screen

### Requirement: Simulated motion
Each particle SHALL have a mass, a velocity and an age, and SHALL be moved only by forces: the drag of turbulent air, wind, a vortex, gravity and the pull of its place in the next photo. The turbulence SHALL neither gather particles in one place nor empty another. Heavy particles SHALL follow the air more slowly than light ones.

#### Scenario: Wind
- **WHEN** the wind is set to strong
- **THEN** the cloud drifts further than without wind, and speeds up gradually

#### Scenario: Gravity
- **WHEN** gravity is set to its highest
- **THEN** grains fall like sand; at its lowest they rise like embers

### Requirement: Lifetime
A particle SHALL fade out at the end of its lifetime and be born again elsewhere in the cloud. Lifetimes SHALL differ between particles. Every particle that forms the next photo SHALL live until that photo is whole.

#### Scenario: Brief lifetime
- **WHEN** the lifetime is set to half a second
- **THEN** grains flare up and go out throughout the cloud
- **AND** the next photo still forms completely

### Requirement: Same cloud every time
The motion of the particles SHALL depend only on the plan, not on the frame rate, the device's speed or how a time was reached.

#### Scenario: Jump in the preview
- **WHEN** the user jumps to a time in the middle of a transition
- **THEN** the frame is the same as when the video is played to that time

### Requirement: Settings
The user SHALL be able to change the density, the lifetime, the turbulence and the size of its eddies, the wind, the vortex, gravity, the weight and size of the grains, the depth of field, the pace and the swing of the camera.

#### Scenario: Density
- **WHEN** the density is raised
- **THEN** the cloud has more and finer particles

### Requirement: Less capable devices
On phones, and on computers without a graphics card, Point Cloud SHALL use fewer and larger particles. The timing and the order of the photos SHALL stay the same.

#### Scenario: No graphics card
- **WHEN** the preview is drawn by the processor
- **THEN** it still shows the transition, with coarser grains
