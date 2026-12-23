## Context

The studio talks to files, projects and the export destination only through `KynepixBridge`, which the Electron app implements in its main process. Everything else already runs in Chromium.

## Decisions

### 1. One studio, two bridges
The interface moves to `packages/studio`. A host puts its bridge at `window.kynepix` and calls `startStudio(element)`: the preload bridge on the desktop, one on browser APIs in the web app. *Alternative:* a separate web interface. Rejected: two studios would drift apart.

The bridge gets a `host` description for what differs: whether folders can be picked, what a small device is, and what can be done with a saved video.

### 2. Files are copied into the browser's storage
Only Chromium can keep a handle to a file, and it asks for permission again on every visit. Copies work the same in every browser. Files are stored in IndexedDB as blobs, under a path `web:/<key>/<name>` whose key is a hash of the size and the first 64 KB,, so the same photo is stored once however many projects use it, and adding it twice is noticed. The app asks the browser to keep its storage when the first photos are added.

A file is removed when the last project that uses it is deleted. Photos removed from a project are cleaned up at the next start, once they are a day old, so a second open tab never loses photos it is adding.

### 3. Saving videos
Where the browser has a save dialog (`showSaveFilePicker`), the video streams to the chosen file; the browser writes to a temporary file and moves it into place at the end. Elsewhere it streams to the origin's private file system in a worker (synchronous access handles, which every current browser has) and is then downloaded, or shared on phones. The private copy is removed at the next start or export. A long 1080p video therefore never has to fit in memory.

### 4. Offline
A small service worker stores the built files on the first visit and serves them from then on. A new build has a new cache, used from the next start. The content security policy only allows the app's own origin, so photos cannot be sent anywhere.

### 5. Phones
A small device is one whose main pointer is a finger and whose screen's short side is under 820 px. It uses the templates' `medium` tier, working images of 1024 px instead of 2048 px, and a 720p preview at most. Export still loads each featured photo from its original. With 100 photos this takes about 0.5 GB of graphics memory instead of 2.2 GB.

The studio becomes one scrolling column with the video pinned at the top, and the sidebar becomes a bar at the bottom.

### 6. Mac
electron-builder makes a disk image for each processor. Without a developer certificate the app gets an ad-hoc signature, which Apple processors need to run it at all; the user still has to allow it once. A workflow of its own, `macos.yml`, builds it on a GitHub Mac, copies it out of the disk image and runs the installed-app test. Mac minutes are expensive, so this runs when the desktop app or its packaging changes, not on every push.

## Risks / Trade-offs

- [The browser deletes storage when space runs out] → Ask for persistent storage; lost photos are listed as missing and can be chosen again.
- [A phone stops an export when the app is left] → Keep the screen awake during an export, and say so.
- [A browser without an H.264 encoder] → Its presets are shown as unavailable, as on any device.
