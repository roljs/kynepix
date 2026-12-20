## ADDED Requirements

### Requirement: Frames do not depend on when they are drawn
A frame SHALL look the same however quickly it is drawn after the one before. In particular, shadows SHALL be those of the frame itself.

#### Scenario: Fast export
- **WHEN** an export draws several frames within one refresh of the screen
- **THEN** every frame has its own shadows
