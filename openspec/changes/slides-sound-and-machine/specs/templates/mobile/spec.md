## REMOVED Requirements

### Requirement: Photos hang from mobiles
**Reason**: The plain cascades of arms are replaced by a machine of wheels.
**Migration**: None needed. Existing projects that use Mobile get the new structure.

### Requirement: Settings
**Reason**: The settings describe the new structure.
**Migration**: Saved values keep their meaning: photos on each wheel, distance between wheels, speed, camera distance.

## ADDED Requirements

### Requirement: A machine of turning wheels
Mobile SHALL hang the photos from a tree: a turning trunk, branches that rock, and on each branch a wheel with smaller parts that turn at other speeds and in other directions. Photos SHALL hang upright from the wheels and follow paths made of several rotations. Neighbouring wheels SHALL turn in opposite directions. The machine SHALL run during every camera move, at a speed that does not depend on the music, and SHALL be at rest during every hold.

#### Scenario: Photo comes to rest
- **WHEN** the camera reaches a photo
- **THEN** that photo hangs still and faces the camera for the whole hold, with nothing in front of it

#### Scenario: Machine in motion
- **WHEN** the camera flies between two photos
- **THEN** wheels, trunk and photos around it move, without jumps

### Requirement: Machine settings
The user SHALL be able to change the number of photos on each wheel, the distance between wheels, the speed of the machine, the distance of the camera, and the machine's colours.

#### Scenario: Fewer photos on each wheel
- **WHEN** 24 photos hang 3 to a wheel instead of 8
- **THEN** there are more wheels

## MODIFIED Requirements

### Requirement: Full-screen photos
Mobile SHALL show each held photo full screen, whole, still and in its original colours, as Collage Plane does, and SHALL support 5 to 200 photos.

#### Scenario: Any number of photos
- **WHEN** Mobile is used with 5 photos, and with 200
- **THEN** both give a valid video in which every photo is held full screen
