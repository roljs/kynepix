## ADDED Requirements

### Requirement: Projects with imported templates
A project SHALL record the id, version and content hash of its template, and for an imported one its name and author. A project whose template is missing SHALL still open with its photos and settings, and SHALL say which template it needs and who made it.

#### Scenario: Project without its template
- **WHEN** a project's template is not installed
- **THEN** the project opens, names the missing template, and offers to choose another
