## MODIFIED Requirements

### Requirement: Faithful photo colours
While a photo is held, its colours SHALL match the original photo, within 3 of 255 levels in the preview, except where it reacts to the sound. Lighting and shadows SHALL only change the look of photos while the world is moving.

#### Scenario: Colours of a held photo
- **WHEN** a photo with white, grey, skin-tone and strongly coloured areas is held
- **THEN** each of those areas has the original's colour

#### Scenario: Nothing to react to
- **WHEN** a photo that reacts to the sound is held during a silent passage
- **THEN** it looks the same as a photo that does not react, apart from the dots that sound levels leave at its foot
