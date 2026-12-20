# Spec Delta


## ADDED Requirements

### Requirement: Template settings
A template SHALL be able to declare settings that the user can change: choices between named options, and sliders between two described ends. Every setting SHALL have a default, and SHALL only replace fields of the template itself. A template whose settings name unknown fields, or allow values the format does not permit, SHALL fail validation. Settings a template does not have, and values it does not offer, SHALL be ignored.

#### Scenario: Setting changes the plan
- **WHEN** a template is planned twice with the same photos and seed, with two different values of a setting
- **THEN** the two plans differ in what the setting describes

#### Scenario: Every offered value is valid
- **WHEN** any option or slider end of a built-in template is chosen
- **THEN** a valid plan is produced

#### Scenario: Setting for an unknown field rejected
- **WHEN** a template declares a setting for a field that does not exist
- **THEN** the template fails validation with an error naming the setting

## MODIFIED Requirements

### Requirement: Template contents
A template SHALL declare: an identifier, a display name, a description, a format version, the photo count range it supports, a layout, a camera choreography, world motion (physics) settings, timing settings, and quality scaling settings. It MAY declare settings the user can change.

#### Scenario: Missing section rejected
- **WHEN** a template file has no camera choreography section
- **THEN** the template fails validation with an error naming the missing section
