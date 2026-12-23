# Spec Delta

## ADDED Requirements

### Requirement: Faithful photo colours
While a photo is held, its colours SHALL match the original photo, within 3 of 255 levels in the preview. Lighting and shadows SHALL only change the look of photos while the world is moving.

#### Scenario: Colours of a held photo
- **WHEN** a photo with white, grey, skin-tone and strongly coloured areas is held
- **THEN** each of those areas has the original's colour

### Requirement: Sharp preview
The preview SHALL be drawn at the pixel size at which it is shown on the screen, up to a 1440p frame.

#### Scenario: Preview on a high-density display
- **WHEN** the preview is shown 900 points wide on a display with 2 pixels per point
- **THEN** it is drawn 1800 pixels wide
