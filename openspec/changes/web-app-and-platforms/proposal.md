## Why

Kynepix only runs as a Windows desktop app. The first change promised a browser version, phones and the Mac next, and the pipeline was built for it: the core, the renderer and the encoder all run in a browser.

## What Changes

- New **web app**: the same studio in a browser, as static files that any web server can host. Photos, music, projects and videos stay on the device, and it works offline once opened.
- On **phones**, the web app can be added to the home screen. The studio fits a small touch screen, and photos and surfaces are kept lighter so the phone's memory is enough.
- The browser cannot open a photo again from its original place, so the web app keeps its own copy of the photos and music of each project in the browser's private storage.
- Videos are saved through the browser: to a chosen file where the browser can, otherwise as a download, or through the phone's share sheet.
- **macOS**: the desktop app is packaged as a disk image for Intel and Apple processors, and CI opens the packaged app.

### Out of scope

- Publishing the web app at an address: that decides who can reach it, and is for the project's owner.
- Store apps for Android and iOS. The web app covers phones for now; a store app needs developer accounts and signing.
- Signing and notarising the Windows and Mac apps, and updating them automatically.
- Moving projects between the desktop and the web app.
- **Face-aware cropping**, on the backlog since the first change, is dropped: every template now shows whole photos, so nothing is cropped.

## Capabilities

### New Capabilities
- `web-app`: the app in a browser: what stays on the device, working offline, installing it, and unsupported browsers.

### Modified Capabilities
- `photo-import`: choosing photos in a browser.
- `project-storage`: copies of photos and music in the browser's storage.
- `video-export`: saving a video from a browser.
- `studio-interface`: the studio on a phone.
- `scene-rendering`: lighter drawing on phones.

## Impact

The studio's interface moves from `apps/desktop` to a package both apps use, `packages/studio`. New `apps/web`. The bridge between the studio and its host gains what differs between hosts. New CI checks for the web app and the Mac package. No change to projects saved by the desktop app.
