# Spec Delta

## ADDED Requirements

### Requirement: Animated template preview
Selecting a template SHALL play an animated preview of it, made with placeholder pictures rather than the user's photos. The preview SHALL use the template's own layout, camera moves and world motion, SHALL repeat, and SHALL be pausable. It SHALL NOT start by itself when the system is set to reduce motion.

#### Scenario: Template selected
- **WHEN** the user selects a template
- **THEN** an animated preview of that template plays with placeholder pictures

#### Scenario: Preview without photos
- **WHEN** the project has no photos yet
- **THEN** the template preview still plays

#### Scenario: Reduced motion
- **WHEN** the system is set to reduce motion
- **THEN** the template preview is paused until the user plays it
