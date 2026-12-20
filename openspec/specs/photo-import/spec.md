# photo-import Specification

## Purpose

Lets the user choose the personal photos a video is made from, and prepares each photo so templates can place it correctly without changing the original file.

## Requirements

### Requirement: Photo selection
The system SHALL let the user add photos to a project by choosing individual files or a whole folder from the device's file system.

#### Scenario: Choose individual files
- **WHEN** the user chooses 12 photo files in the file picker
- **THEN** the project contains those 12 photos

#### Scenario: Choose a folder
- **WHEN** the user chooses a folder containing 20 supported photos and 3 other files
- **THEN** the project contains the 20 photos and the other files are ignored

### Requirement: Supported photo formats
The system SHALL accept JPEG, PNG and HEIC photos. Files in other formats, or files that cannot be decoded, SHALL be skipped and reported to the user by file name.

#### Scenario: HEIC photo accepted
- **WHEN** the user adds a HEIC photo taken on a phone
- **THEN** the photo is added to the project and shown correctly

#### Scenario: Unreadable file reported
- **WHEN** the user adds 10 files and one is a corrupted JPEG
- **THEN** 9 photos are added
- **AND** the user is told which file was skipped and why

### Requirement: Photo count limits
A project SHALL contain between 5 and 100 photos before a video can be generated. The system SHALL prevent adding photos beyond 100 and SHALL explain why generation is unavailable below 5.

#### Scenario: Too few photos
- **WHEN** a project contains 4 photos
- **THEN** video generation is unavailable
- **AND** the user is told at least 5 photos are needed

#### Scenario: Too many photos
- **WHEN** a project contains 95 photos and the user tries to add 10 more
- **THEN** only 5 are added
- **AND** the user is told the limit is 100 photos

### Requirement: Photo orientation
The system SHALL display every photo upright, applying the orientation recorded in the photo's metadata (EXIF orientation).

#### Scenario: Rotated phone photo
- **WHEN** the user adds a portrait photo stored sideways with an EXIF orientation of 90 degrees
- **THEN** the photo appears upright in the preview and in the exported video

### Requirement: Fitting photos to slots
When a template places a photo in a slot whose aspect ratio differs from the photo's, the system SHALL fill the slot by scaling the photo uniformly and cropping it around its center. Photos SHALL never be stretched.

#### Scenario: Landscape photo in a square slot
- **WHEN** a 3:2 landscape photo is placed in a 1:1 slot
- **THEN** the photo fills the slot without distortion
- **AND** equal amounts are cropped from its left and right edges

### Requirement: Original photos are untouched and stay on the device
The system SHALL never modify, move or delete the user's original photo files, and SHALL NOT send photos or data derived from them off the device.

#### Scenario: Originals unchanged after export
- **WHEN** the user creates and exports a video from 30 photos
- **THEN** the 30 original files are byte-for-byte unchanged

#### Scenario: Works offline
- **WHEN** the device has no network connection
- **THEN** importing photos, generating, previewing and exporting a video all work

### Requirement: Date taken
The system SHALL read the date a photo was taken from the photo's own metadata, for JPEG, PNG and HEIC files. When the photos are ordered by date taken, the user SHALL be told how many photos do not have that date.

#### Scenario: Photo with a capture date
- **WHEN** a photo whose metadata says it was taken on 1 May 2021 at 10:00 is added
- **THEN** that date is used when photos are ordered by date taken

#### Scenario: Photos without a capture date
- **WHEN** one of five photos has no capture date and the order is by date taken
- **THEN** the user is told that one photo does not say when it was taken and that its modified date is used
