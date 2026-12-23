## MODIFIED Requirements

### Requirement: Photo count limits
A project SHALL contain between 5 and 200 photos before a video can be generated. The system SHALL prevent adding photos beyond 200 and SHALL explain why generation is unavailable below 5.

#### Scenario: Too few photos
- **WHEN** a project contains 4 photos
- **THEN** video generation is unavailable
- **AND** the user is told at least 5 photos are needed

#### Scenario: Too many photos
- **WHEN** a project contains 195 photos and the user tries to add 10 more
- **THEN** only 5 are added
- **AND** the user is told the limit is 200 photos
