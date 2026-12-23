# Spec Delta


## ADDED Requirements

### Requirement: Date taken
The system SHALL read the date a photo was taken from the photo's own metadata, for JPEG, PNG and HEIC files. When the photos are ordered by date taken, the user SHALL be told how many photos do not have that date.

#### Scenario: Photo with a capture date
- **WHEN** a photo whose metadata says it was taken on 1 May 2021 at 10:00 is added
- **THEN** that date is used when photos are ordered by date taken

#### Scenario: Photos without a capture date
- **WHEN** one of five photos has no capture date and the order is by date taken
- **THEN** the user is told that one photo does not say when it was taken and that its modified date is used
