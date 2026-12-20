## MODIFIED Requirements

### Requirement: A creature opens into its photo
When the camera arrives, the creature SHALL open into the photo's whole rectangle, its colours giving way smoothly to the photo as its shape changes, full screen, in front of the flock, still and in its original colours. When the camera leaves, it SHALL close again. Flock SHALL support 5 to 200 photos.

#### Scenario: Arrival
- **WHEN** the camera reaches a bird
- **THEN** the bird has become the whole photo and nothing covers any part of it

#### Scenario: Smooth opening
- **WHEN** a bird opens into its photo
- **THEN** neither its shape nor its colours jump from one frame to the next
