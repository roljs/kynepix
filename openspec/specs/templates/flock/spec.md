# templates/flock Specification

## Purpose

Shows the photos in a flock of tessellating birds or fish, each opening into a whole photo as the camera reaches it.

## Requirements

### Requirement: Photos in a tessellated flock
Flock SHALL give every photo a bird or a fish that opens into it. The creatures SHALL share one outline that fits together without gaps, and SHALL fly together on several planes while their wings or tails move. When there are few photos, the flock SHALL repeat them, with the same photo never side by side.

#### Scenario: Flock in flight
- **WHEN** the camera flies between two photos
- **THEN** the creatures around it beat their wings and travel as one flock

#### Scenario: Few photos
- **WHEN** Flock is used with 5 photos
- **THEN** the flock still fills the view, with each photo on several creatures

### Requirement: Creatures have their own colours
Birds and fish SHALL be painted in flat patterns, in colour schemes that belong to the template. No part of a photo SHALL be visible in a creature that has not started to open. The user SHALL be able to set how much the main colours of its photo influence a creature's scheme, from not at all, which is the default, to fully. Only colours SHALL be taken from the photo, never the picture.

#### Scenario: No influence
- **WHEN** the influence of the photos is set to none
- **THEN** the flock looks the same in flight whatever the photos are

#### Scenario: Full influence
- **WHEN** the influence of the photos is set to its highest
- **THEN** each creature's pattern has the main colours of its own photo
- **AND** it still stands out from the background, even for a black photo

### Requirement: A creature opens into its photo
When the camera arrives, the creature SHALL open into the photo's whole rectangle, its colours giving way smoothly to the photo as its shape changes, full screen, in front of the flock, still and in its original colours. When the camera leaves, it SHALL close again. Flock SHALL support 5 to 100 photos.

#### Scenario: Arrival
- **WHEN** the camera reaches a bird
- **THEN** the bird has become the whole photo and nothing covers any part of it

#### Scenario: Smooth opening
- **WHEN** a bird opens into its photo
- **THEN** neither its shape nor its colours jump from one frame to the next

### Requirement: Settings
The user SHALL be able to choose between birds and fish, set the influence of the photos' colours, and change the distance between the planes, how lively the creatures move, and the angle and distance of the camera.

#### Scenario: Like a puzzle
- **WHEN** the distance between planes is set to its lowest
- **THEN** all creatures fly on one plane and fit together like a puzzle
