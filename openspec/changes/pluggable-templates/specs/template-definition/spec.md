## ADDED Requirements

### Requirement: Kinds from a package
A template's definition SHALL be able to name a scene that its package's code registers (`layout.kind: scene`, `layout.scene: alice.aurora/drift`), with the parameters it is given. A definition that names a scene without code to draw it SHALL be refused; a scene that the code does not register SHALL end the template's part when it is first drawn, naming the scene.

#### Scenario: Scene without code
- **WHEN** a definition names a scene and its package has no code
- **THEN** the template is refused, saying so

#### Scenario: Unknown scene
- **WHEN** a definition names `alice.aurora/drift` and the code registers only `glow`
- **THEN** the preview says that `drift` is not there, and goes on with the photos

### Requirement: More kinds of settings
Settings SHALL also be able to be switches, colours, and groups that fold. All settings SHALL be drawn by the app, never by the template.

#### Scenario: Colour setting
- **WHEN** a template has a colour setting
- **THEN** the studio shows a colour picker, and the template receives the chosen colour
