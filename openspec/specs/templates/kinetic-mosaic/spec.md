# templates/kinetic-mosaic Specification

## Purpose

Defines Kinetic Mosaic, a template in which photos stand out from a wall at different depths, so that the mosaic itself seems to move as the camera passes.

## Requirements

### Requirement: Photos at different depths
Kinetic Mosaic SHALL pack all photos into one mosaic without overlaps and let them stand out from the wall by different amounts, chosen by the seed. During flights the camera SHALL look at the mosaic at an angle, so that near photos slide past far ones.

#### Scenario: Depth is visible in flight
- **WHEN** the camera is midway through a flight
- **THEN** photos nearer to the camera move across the frame faster than photos further away

### Requirement: Settings
The user SHALL be able to change the depth, the shape of the wall, the angle and height of the camera, whether flights also go under the mosaic, and the strength of its motion.

#### Scenario: Deeper mosaic
- **WHEN** the depth is raised
- **THEN** the photos stand out from the wall by larger amounts

### Requirement: Full-screen photos
Kinetic Mosaic SHALL show each held photo full screen, whole, still and in its original colours, as Collage Plane does, and SHALL support 5 to 100 photos.

#### Scenario: Any number of photos
- **WHEN** Kinetic Mosaic is used with 5 photos, and with 100
- **THEN** both give a valid video in which every photo is held full screen
