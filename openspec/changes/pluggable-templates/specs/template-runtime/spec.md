## ADDED Requirements

### Requirement: Behaviours from code
A template's code SHALL be able to draw every move between two photos with Three.js and TSL, as a scene that its definition names (`layout.kind: scene`), with parameters that its settings change. Scene names SHALL be namespaced (`author.package/name`), so they never clash with the app's own or another template's. The code SHALL be able to read its own package's files, and SHALL be told each move's photos, where they are at rest, the music's level and beat, the quality, and the time.

#### Scenario: New transition
- **WHEN** a template registers a scene and names it in its definition
- **THEN** the app uses it for every move between two photos

#### Scenario: The package's own files
- **WHEN** a template's code asks for a picture or a data file of its package
- **THEN** it receives it, and nothing outside the package

### Requirement: Models from files
A template's code SHALL be able to load 3D models of its package in the glTF 2.0 format, as one `.glb` file or as a `.gltf` with its files beside it, with their pictures, materials and animations, without any network request. A model that cannot be read, or that needs a file the package does not have, SHALL stop the template with a message that names the model and the reason.

#### Scenario: A model with its pictures and movement
- **WHEN** a template's code asks for a `.glb` or `.gltf` model of its package
- **THEN** it receives the model's scene with its pictures and materials, and its animations, ready to draw

#### Scenario: A model that cannot be read
- **WHEN** a model uses a compression the sandbox cannot decode, names a picture that is not in the package, or is not a glTF 2.0 file
- **THEN** the template is stopped, and the user is told which model and why

### Requirement: Sandbox
A template's code SHALL run in a sandbox that cannot reach files, projects, the network, storage, the page or the app: a worker in a frame with no origin, under a security policy that allows no connections. It SHALL receive only the API, its own assets, the photos and music analysis of the project being drawn, and its settings. The only output SHALL be frames. The app's own templates SHALL keep running in the app, outside the sandbox.

#### Scenario: Attempt to send photos away
- **WHEN** a template's code tries to open a network connection
- **THEN** the attempt fails and nothing leaves the device

### Requirement: Same video every time
A template's code SHALL receive time and randomness from the app only, and SHALL produce the same frame for the same plan and time, whether it was played to or jumped to, in the preview or the export.

#### Scenario: Jump
- **WHEN** the user jumps to a time in the middle of a move
- **THEN** the frame is the same as when the video plays to it, because the code's simulation is replayed in fixed steps from the start of the move

### Requirement: Promises kept by the app
The app SHALL own visit order, holds, moves, music pacing, slides and fades. While a photo is held, the app SHALL draw it itself, whole, full screen and exact. A template SHALL only draw moves, and the app SHALL blend the first and last twentieth of every move with the photos at rest, so a move always begins and ends on its photo.

#### Scenario: Template that tries to change a held photo
- **WHEN** a template draws over a held photo
- **THEN** the held photo is still shown exactly

#### Scenario: Move that ends elsewhere
- **WHEN** a template's last frame of a move is far from the next photo
- **THEN** the video still arrives on the next photo at rest, without a jump

### Requirement: Checked before use
On import and in development mode, the app SHALL check the package before installing it: its manifest, its definition against the schema with every setting at each of its values and ends, that a plan can be made, that its code is one module with one default export and no imports, and that every file it names is in it. A template that fails SHALL not be installed, and the reason SHALL be shown. Code that fails while it runs is handled by the next requirement.

#### Scenario: Broken template
- **WHEN** a template's setting makes an invalid template, or its code imports another module
- **THEN** it is not installed, and the reason is shown

### Requirement: Failures stay contained
A template whose code throws an error, does not start within 30 seconds, takes more than 8 seconds for a frame, or cannot run SHALL be stopped without affecting the app or the project. The preview SHALL say what happened and go on with the photos at rest; an export SHALL stop with an error rather than produce a broken video. Changing a setting, the photos or the size while a frame is being made SHALL NOT count as a failure, and code that stopped SHALL be started again when a setting changes.

#### Scenario: Endless loop
- **WHEN** a template's code never returns
- **THEN** within a few seconds the preview shows an error, the video goes on with the photos, and the studio still works

#### Scenario: Setting changed while a frame is made
- **WHEN** the user drags a setting of a template while its preview plays
- **THEN** the code starts again with the latest value, what was under way is dropped without an error, and the transitions go on

#### Scenario: Tried again after a failure
- **WHEN** a template's code stopped and the user changes a setting
- **THEN** the code is started afresh

### Requirement: Versions of the API
A template SHALL declare the API version it was written for. The app SHALL run templates of every minor version of its current major version, and of the previous major version.

#### Scenario: Older template
- **WHEN** a template written for API 1.0 is imported into an app with API 1.4
- **THEN** it works unchanged

### Requirement: Sounds of a template
A template SHALL be able to bring sounds and say, when the video is planned, when each plays and how loud. The app SHALL mix them with the music in the preview and the export alike, keep them below the music and inside its fades, and let the user turn them off or set their volume.

#### Scenario: Whoosh on every move
- **WHEN** a template plays a sound as each move begins
- **THEN** the exported video has the sound at the start of every move, at the same moments as in the preview
