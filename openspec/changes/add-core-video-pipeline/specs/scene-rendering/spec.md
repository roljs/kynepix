# Spec Delta

## Purpose

Turns a scene plan into a moving 3D picture, with photos in space, a flying camera and physics-driven world motion, and plays it as an interactive preview that matches the exported video.

## ADDED Requirements

### Requirement: Render the scene plan
The system SHALL render a scene plan as a 3D scene: photos at their planned positions, seen through the planned camera, with the planned world motion simulated by physics.

#### Scenario: Frame at a given time
- **WHEN** the scene is rendered at time 10.0 seconds
- **THEN** the camera is at its planned position for 10.0 seconds and the photos are where the plan and physics put them

### Requirement: Deterministic physics
On a given device, simulating the same scene plan SHALL always produce the same world state at the same time, whatever the playback speed, pauses, seeks or rendering frame rate.

#### Scenario: Same state after a seek
- **WHEN** the preview plays from 0 to 20 seconds, and separately seeks straight to 20 seconds
- **THEN** the world state at 20 seconds is the same in both cases

### Requirement: Real-time preview
The system SHALL play a preview of the video with its music, and SHALL let the user play, pause, seek to any time, and restart.

#### Scenario: Seek in the preview
- **WHEN** the user drags the timeline to 1 minute 5 seconds
- **THEN** the preview shows the frame for 1 minute 5 seconds and plays from there with the music in sync

### Requirement: Preview keeps time under load
If the device cannot render the preview at full speed, the preview SHALL skip frames to stay in time with the music. It SHALL NOT slow down or change the video's timing.

#### Scenario: Slow device
- **WHEN** the preview can only render 20 frames per second
- **THEN** the picture stays in sync with the music and the video's duration is unchanged

### Requirement: Preview matches export
The preview SHALL show the same motion, camera path and photo arrangement as the exported video. The preview MAY use lower visual quality (resolution, effects) than the export.

#### Scenario: Preview frame versus exported frame
- **WHEN** the preview is paused at 30 seconds and the exported video is viewed at 30 seconds
- **THEN** the camera position, photo positions and world shape match

### Requirement: Graphics capability fallback
The system SHALL use the most capable graphics interface the device offers and SHALL fall back to a widely supported one when that is unavailable. It SHALL tell the user when the device cannot render the scene at all.

#### Scenario: Older graphics hardware
- **WHEN** the device's graphics hardware lacks the newest graphics interface
- **THEN** the preview still works using the fallback interface

#### Scenario: No usable graphics
- **WHEN** the device has no usable 3D graphics support
- **THEN** the user is told the device cannot render Kynepix videos
