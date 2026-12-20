# Spec Delta

## ADDED Requirements

### Requirement: Photo detail and colour in the export
Each featured photo SHALL be drawn from its original file at the full size it has in the video, at every output resolution. It SHALL NOT be drawn from a smaller copy when the original has more detail. Its colours in the exported file SHALL match the original within 6 of 255 levels.

#### Scenario: Fine detail at 1080p
- **WHEN** a 12 megapixel photo with small text is exported at 1080p
- **THEN** at least 85 percent of the fine detail of the original, scaled to the same size, is kept in the exported frame

#### Scenario: Colours in the exported file
- **WHEN** a photo with white, grey, skin-tone and strongly coloured areas is exported
- **THEN** each of those areas in the exported frame has the original's colour
