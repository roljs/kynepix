## ADDED Requirements

### Requirement: Managing templates
The studio SHALL let the user import, export, update and remove templates, and SHALL show for each its author, version, and whether it is built in or imported. Where it lets the user add a template, it SHALL give the address of the AI kit. When a template brings sounds, the studio SHALL have a switch and a volume for them, off by default when the project has music.

#### Scenario: Import from the template picker
- **WHEN** the user chooses to import a template in the template picker
- **THEN** they can pick a file, and the new template is selected once installed

### Requirement: Development mode
The desktop app SHALL be able to load a template from a folder and reload it whenever its files change, showing errors and the results of the checks next to the preview.

#### Scenario: Edit and see
- **WHEN** a template author saves a change to their template's code
- **THEN** the preview shows the change within seconds, without restarting the app
