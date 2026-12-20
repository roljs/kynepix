## ADDED Requirements

### Requirement: Choosing photos in a browser
In a browser, the user SHALL choose photos through the browser's file picker, and a folder where the browser can pick folders. Where it cannot, the folder button SHALL NOT be shown.

#### Scenario: A folder in the browser
- **WHEN** the user chooses a folder with 20 supported photos and 3 other files in the web app
- **THEN** the project contains the 20 photos and the other files are ignored

#### Scenario: A browser without folders
- **WHEN** the browser cannot pick folders
- **THEN** only "Add photos" is offered
