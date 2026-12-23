## ADDED Requirements

### Requirement: One logo everywhere
The title bar and the app icons of every platform SHALL show the same logo: a crescent with a circle in its hollow. Large icons SHALL draw it in fine dots; where dots would be too small to see, it SHALL be drawn in solid shapes.

#### Scenario: Small and large
- **WHEN** the app is installed and its icon is shown both in a list and as a large tile
- **THEN** the list shows the logo in solid shapes and the tile shows it in dots
- **AND** the title bar shows the same logo

### Requirement: The studio on a phone
On a narrow screen the studio SHALL be one column with no sideways scrolling, keep the video in view while the user changes it, and have controls large enough for a finger. Everything that appears under a mouse pointer SHALL be reachable by touch.

#### Scenario: Change a template on a phone
- **WHEN** the user chooses a template on a phone
- **THEN** the video stays in view and shows it

#### Scenario: Choose the first photo by touch
- **WHEN** the user taps a photo on a phone
- **THEN** the buttons to show it first, last, or remove it appear
