## ADDED Requirements

### Requirement: Cloud layout
The template format SHALL have a `cloud` layout, from version 1.4, that shows one photo at a time and turns it into the next as particles. It SHALL state the density, the lifetime and how much it varies, the size of the grains, the forces, the depth of field and the swing of the camera.

#### Scenario: Template with a cloud
- **WHEN** a template with the `cloud` layout and valid values is loaded
- **THEN** it is accepted and videos can be planned with it

#### Scenario: Value out of range
- **WHEN** a template gives a density above 1
- **THEN** it is refused, with the field named
