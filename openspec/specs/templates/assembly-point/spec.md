# templates/assembly-point Specification

## Purpose

Defines Assembly Point, a template in which every photo floats in pieces that only form the picture from the one place where the camera stops.

## Requirements

### Requirement: Pieces that line up from one place
Assembly Point SHALL split every photo into pieces floating at different distances. Seen from the place where the camera holds a photo, its pieces SHALL form the whole photo without gaps or misalignment. Seen from elsewhere they SHALL be visibly apart.

#### Scenario: Photo assembled
- **WHEN** a photo is held
- **THEN** it is shown whole, with no visible seams

#### Scenario: Photo in pieces
- **WHEN** the camera is midway between two photos
- **THEN** the photos in view are in separate pieces

### Requirement: Settings
The user SHALL be able to change the number of pieces, how far apart they float, the shape of the wall, and the angle and height of the camera.

#### Scenario: More pieces
- **WHEN** the number of pieces is raised
- **THEN** every photo is split into more pieces

### Requirement: Full-screen photos
Assembly Point SHALL show each held photo full screen, whole, still and in its original colours, as Collage Plane does, and SHALL support 5 to 100 photos.

#### Scenario: Any number of photos
- **WHEN** Assembly Point is used with 5 photos, and with 100
- **THEN** both give a valid video in which every photo is held full screen
