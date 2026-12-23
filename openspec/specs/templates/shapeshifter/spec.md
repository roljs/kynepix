# templates/shapeshifter Specification

## Purpose

Turns each photo into the next piece by piece, in one place.

## Requirements

### Requirement: Photos turn into each other
Shapeshifter SHALL cut each photo into pieces that become the next photo: flipping over in a wave, whirling around the middle, bursting apart, or flying off as a ribbon. Every change SHALL start from the whole photo and end with the whole next photo.

#### Scenario: A photo becomes the next
- **WHEN** a move starts
- **THEN** the pieces leave one photo and turn over on their way
- **AND** they land as the next photo without gaps

#### Scenario: Never dark
- **WHEN** pieces are on their way
- **THEN** every frame shows parts of the photos

### Requirement: Settings
The user SHALL be able to choose one way of changing or a mix, and change the number of pieces, how far the camera swings, and its distance.

#### Scenario: One way only
- **WHEN** the way photos change is set to whirling
- **THEN** every move whirls

### Requirement: Full-screen photos
Shapeshifter SHALL show each held photo full screen, whole, still and in its original colours, as Collage Plane does, and SHALL support 5 to 100 photos.

#### Scenario: Any number of photos
- **WHEN** Shapeshifter is used with 5 photos, and with 100
- **THEN** both give a valid video in which every photo is held full screen
