# Spec Delta


## ADDED Requirements

### Requirement: Order of the photos
The user SHALL be able to choose the order in which photos are shown: shuffled, by date taken, or by date modified. New projects SHALL be shuffled. Date orders SHALL go from the oldest photo to the newest, and SHALL NOT change with the seed. By date taken, a photo without a capture date SHALL be placed by its modified date. Photos with the same date SHALL keep the order in which they were added.

#### Scenario: By date taken
- **WHEN** photos taken on 3 May, 1 May and 2 May are shown by date taken
- **THEN** they are shown in the order 1 May, 2 May, 3 May, whatever the seed

#### Scenario: Photo without a capture date
- **WHEN** photos are shown by date taken and one of them has no capture date
- **THEN** that photo is placed among the others by its modified date

#### Scenario: Pins win over dates
- **WHEN** photos are shown by date and the newest photo is pinned first
- **THEN** that photo is shown first and the others follow by date

### Requirement: Camera clear of the photos
During a flight the camera SHALL NOT pass through the surface the photos are on, SHALL NOT come closer to the arriving photo than the distance at which it is held, and SHALL keep photos in view.

#### Scenario: Arrival with overshoot
- **WHEN** a flight from high above arrives at a photo with overshoot
- **THEN** the camera is never nearer to the surface than where it comes to rest

#### Scenario: Flight around a shape
- **WHEN** the camera flies between opposite sides of a sphere
- **THEN** it goes around the sphere and not through it

## MODIFIED Requirements

### Requirement: Pinned first and last photos
The user SHALL be able to pin one photo to be featured first and one photo to be featured last. All other photos SHALL follow the order of the photos the user chose.

#### Scenario: Pinned opening photo
- **WHEN** the user pins photo P as the first photo
- **THEN** every plan generated for the project, whatever the seed, features P first
