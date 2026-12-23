# template-definition Specification

## Purpose

Defines what a Kynepix template is: a declarative data file, independent of any rendering engine, that describes a photo world, how the camera travels through it and how physics moves it.

## Requirements

### Requirement: Templates are declarative data files
Each template SHALL be a single JSON data file. Templates SHALL contain no executable code and SHALL NOT refer to any specific rendering or physics engine; they describe behavior with the vocabulary defined by the template format.

#### Scenario: Template contains only data
- **WHEN** a built-in template file is inspected
- **THEN** it is valid JSON that conforms to the published template schema
- **AND** it contains no scripts, code or engine-specific object names

### Requirement: Template contents
A template SHALL declare: an identifier, a display name, a description, a format version, the photo count range it supports, a layout, a camera choreography, world motion (physics) settings, timing settings, and quality scaling settings. It MAY declare settings the user can change.

#### Scenario: Missing section rejected
- **WHEN** a template file has no camera choreography section
- **THEN** the template fails validation with an error naming the missing section

### Requirement: Randomized parameters
A template SHALL be able to declare a parameter as a range or a set of choices instead of a fixed value. The scene planner picks the actual value from the project's seed, so different seeds produce different videos from the same template.

#### Scenario: Ranged parameter varies by seed
- **WHEN** a template declares a camera tilt between 10 and 35 degrees
- **AND** two plans are generated from it with different seeds
- **THEN** each plan's tilt lies between 10 and 35 degrees
- **AND** the two values can differ

### Requirement: Quality scaling declared by the template
A template SHALL declare how its visual load scales down for less capable devices (for example fewer fragments or simpler deformation). Scaling SHALL NOT change the timing, visit order or camera path of a video.

#### Scenario: Lower tier keeps the same timing
- **WHEN** the same project is planned for a high and a low quality tier
- **THEN** both plans have the same duration, visit order and camera keyframe times

### Requirement: Template validation
The system SHALL validate every template against the template schema before use. An invalid template SHALL NOT be offered to the user, and the validation errors SHALL be recorded with the field path of each error.

#### Scenario: Invalid template is hidden
- **WHEN** a built-in template has a negative hold duration
- **THEN** the template does not appear in the template list
- **AND** the logged error names the invalid field

### Requirement: Format versioning
Each template SHALL declare the format version it was written for. The system SHALL refuse templates written for a newer major format version than it supports, and SHALL load templates written for older supported versions.

#### Scenario: Newer major version refused
- **WHEN** the app supports format version 1 and a template declares version 2.0
- **THEN** the template is rejected with an error saying the app is too old for it

### Requirement: Built-in template catalog
The system SHALL list the built-in templates with their name, description and supported photo count range, and SHALL let the user pick one for a project. Templates that do not support the project's photo count SHALL be shown as unavailable with the reason.

#### Scenario: Template list shown
- **WHEN** the user opens the template picker
- **THEN** every valid built-in template is listed with its name and description

#### Scenario: Photo count outside template range
- **WHEN** a template supports 10 to 100 photos and the project has 6
- **THEN** the template is shown as unavailable with the reason "needs at least 10 photos"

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
