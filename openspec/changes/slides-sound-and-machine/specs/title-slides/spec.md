## Purpose

Lets the user open and close a video with text.

## ADDED Requirements

### Requirement: Title and outro slides
The user SHALL be able to add a title slide and an outro slide to a video, each on its own. The title slide SHALL be the first thing shown and the outro slide the last, as if they were photos: full screen while held, and part of the template's world in between. Each SHALL be shown exactly once, for at least 2.5 seconds unless the user accepted shorter times. Slides SHALL NOT count towards the number of photos a video needs or may have.

#### Scenario: Both slides
- **WHEN** a project has 12 photos, a title slide and an outro slide
- **THEN** the video starts with the title slide, ends with the outro slide, and shows all 12 photos in between

#### Scenario: Pinned photo with a title
- **WHEN** the user also chose a photo to come first
- **THEN** that photo comes directly after the title slide

#### Scenario: Slide turned off
- **WHEN** the user turns a slide off and on again
- **THEN** the video is made without it, and its text and look are still there afterwards

### Requirement: Text and look
Each slide SHALL have a title and a subtitle, each of which may have several lines. The user SHALL be able to choose the background colour, the text colour and the font of a slide, and the size and position of the title and of the subtitle separately. Text SHALL stay inside the frame.

#### Scenario: Position by dragging
- **WHEN** the user drags the subtitle in the slide's picture
- **THEN** it stays where it was dropped, and is in the same place in the video

#### Scenario: Long title
- **WHEN** a title is too long for one line at its size
- **THEN** it continues on the next line, and no part of it is cut off

#### Scenario: Other video shape
- **WHEN** the user changes the video from landscape to portrait
- **THEN** the slides fill the new shape with their text inside it

### Requirement: Same slide everywhere
A slide's fonts SHALL come with the app, and its colours SHALL appear in the video exactly as chosen. Text SHALL be as sharp as the video's resolution allows.

#### Scenario: Without a connection
- **WHEN** a video with slides is made without an internet connection
- **THEN** the slides have their chosen fonts
