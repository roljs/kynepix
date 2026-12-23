## ADDED Requirements

### Requirement: Rendering in a worker
Every move of a template with code SHALL be drawn in a render worker away from the studio's page, the same way in the preview and the export, and laid over the app's own frame. The app's own templates SHALL keep drawing in the page. The studio SHALL stay responsive while a template's frame is drawn.

#### Scenario: Heavy template
- **WHEN** a template takes long to draw each frame
- **THEN** the studio's buttons and sliders still respond at once
