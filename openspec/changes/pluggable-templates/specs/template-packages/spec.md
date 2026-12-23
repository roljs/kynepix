## ADDED Requirements

### Requirement: One file per template
A template SHALL be shared as a single `.kxt` file holding a manifest, the template's definition, optional code, assets and a preview. The manifest SHALL state the id, name, version, author, licence, the lowest app version and the template API version it needs. Built-in and imported templates SHALL use the same format.

#### Scenario: Template made by someone else
- **WHEN** a user receives a template file by mail and imports it
- **THEN** it appears in the template picker with its name, preview and author

### Requirement: Import
The app SHALL import a template file, or the same template as text, on the desktop and in the web app. Before installing, it SHALL show the name, author, version, whether the template contains code, and what that code can and cannot reach. It SHALL refuse files that are damaged, too large, unsafe, or written for a newer API, saying why.

#### Scenario: Template with code
- **WHEN** the user imports a template that contains code
- **THEN** the app says that it cannot read files or use the internet, and that it sees the photos of projects that use it

#### Scenario: Template with code on a phone
- **WHEN** a phone imports a template that contains code
- **THEN** the template is installed after a warning that it may be slow, and it draws at a lower quality

#### Scenario: Newer API
- **WHEN** a template needs a newer version of the app
- **THEN** it is refused with a message to update the app

### Requirement: Export
The app SHALL export any installed template, built-in ones included, as a template file that imports again unchanged.

#### Scenario: Round trip
- **WHEN** a built-in template is exported and imported on another device
- **THEN** both make the same video from the same photos and seed

### Requirement: Updating and removing
Importing a newer version of an installed template SHALL replace it after asking. Importing an older version SHALL be refused unless the user confirms. The user SHALL be able to remove imported templates, but not built-in ones.

#### Scenario: Removed template in use
- **WHEN** the user removes a template that projects use
- **THEN** the app first says how many projects use it
