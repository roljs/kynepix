# templates/mobile Specification

## Purpose

Defines Mobile, a template in which photos hang from slowly turning mobiles.

## Requirements

### Requirement: Photos hang from mobiles
Mobile SHALL hang the photos in groups, each on its own mobile with arms and threads. Photos SHALL NOT overlap when at rest. During flights the arms SHALL swing and the photos SHALL turn, more strongly with louder music.

#### Scenario: Photo comes to rest
- **WHEN** the camera reaches a photo
- **THEN** that photo hangs still and faces the camera for the whole hold

#### Scenario: Mobiles in motion
- **WHEN** the camera flies between two photos
- **THEN** the photos around it turn and swing

### Requirement: Settings
The user SHALL be able to change the number of photos on each mobile, the distance between mobiles, how strongly they swing, and the distance of the camera.

#### Scenario: Fewer photos on each mobile
- **WHEN** 24 photos hang 3 to a mobile instead of 8
- **THEN** there are more mobiles

### Requirement: Full-screen photos
Mobile SHALL show each held photo full screen, whole, still and in its original colours, as Collage Plane does, and SHALL support 5 to 100 photos.

#### Scenario: Any number of photos
- **WHEN** Mobile is used with 5 photos, and with 100
- **THEN** both give a valid video in which every photo is held full screen
