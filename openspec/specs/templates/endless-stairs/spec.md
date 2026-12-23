# templates/endless-stairs Specification

## Purpose

Defines Endless Stairs, a template in which photos line a spiral staircase that the camera climbs without reaching the top.

## Requirements

### Requirement: Photos along a staircase
Endless Stairs SHALL place the photos along a spiral staircase in the order in which they are shown, so that the camera always travels along the stairs. The steps SHALL continue beyond the first and the last photo.

#### Scenario: Always climbing
- **WHEN** the camera flies from any photo to the next
- **THEN** it ends higher than it started

#### Scenario: Photos by date
- **WHEN** the photos are ordered by date taken
- **THEN** they hang along the stairs from the oldest to the newest

### Requirement: Settings
The user SHALL be able to change the direction, steepness and width of the staircase, the distance of the camera, and whether gravity stays steady or turns by a quarter between some photos.

#### Scenario: Turning gravity
- **WHEN** gravity is set to turning
- **THEN** what is up turns by a quarter between some photos
- **AND** every held photo is still upright in the frame

### Requirement: Full-screen photos
Endless Stairs SHALL show each held photo full screen, whole, still and in its original colours, as Collage Plane does, and SHALL support 5 to 100 photos.

#### Scenario: Any number of photos
- **WHEN** Endless Stairs is used with 5 photos, and with 100
- **THEN** both give a valid video in which every photo is held full screen
