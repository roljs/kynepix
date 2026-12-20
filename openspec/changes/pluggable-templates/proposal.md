## Why

Every template ships inside the app. A new one needs a developer, a new build and a new release, and nobody else can make one. Templates are what make Kynepix worth using, so people should be able to create them, pass them around as a single file, and use them without updating the app. Most people will not write one by hand: they will ask an AI to. The JSON format already lets a template recombine the app's behaviours; it cannot add new ones. Templates such as Point Cloud or Flock need code of their own.

## What Changes

- **Template packages**: one file (`.kxt`) holding a template's definition, its settings, an optional code bundle, its pictures and models, a preview, and who made it. The same format for every template, built-in or not.
- **Import, export, update and remove** templates in the studio, on the desktop and in the web app. Built-in templates can be exported too.
- **Templates with code**: a package can bring new behaviours: layouts, camera flights, motion, scenes, transitions and reactions, drawn with the same 3D engine the app uses, and sounds of their own, mixed with the music. Code runs in a **sandbox** with no access to files, the network, other projects or the app, only to the photos of the project that uses it.
- **Guaranteed behaviour**: the app keeps what every video promises (timing, music, slides, photos shown full screen and exact, the same picture in preview and export). It checks a template when it is imported, and stops one that misbehaves without stopping the app.
- **An AI kit at one public address**, `https://kynepix.web.app/kit/`, hosted with the web app: everything an AI needs to write a working template, in one document. The app also imports a template written as one text file, so an AI that cannot make a ZIP file can still deliver one.
- **Phones** import templates with code, with a warning when the check finds one too slow for the device.
- **A kit for authors**: typed API, a command to build, check and pack a template, and a development mode in the desktop app that reloads a template folder on every save.
- **BREAKING (internal only)**: the renderer moves into a worker that runs every template the same way, built-in or imported. Saved projects and videos are not affected.

### Out of scope

- An online gallery or store for templates, ratings, and payments.
- Testing the kit in CI with real AI models.
- Signing templates and checking signatures. Packages record their author, but nothing proves it yet.
- Templates that draw their own controls in the studio: settings are described as data and drawn by the app.
- Templates that change anything outside their video: menus, exports, project storage.
- Running a template's code on a server.

## Capabilities

### New Capabilities
- `template-packages`: the file format, importing, exporting, updating and removing, and versions of the template API.
- `template-runtime`: how a template's code runs: the sandbox, its API, sound, determinism, checks and failures.
- `template-ai-kit`: the public documentation for AI models, the text form of a template, and how both are kept correct.

### Modified Capabilities
- `template-definition`: definitions in a package, behaviours from code named by the package, new kinds of settings.
- `studio-interface`: managing templates; a development mode.
- `project-storage`: projects that use an imported template.
- `scene-rendering`: rendering in a worker; templates that bring their own scenes.

## Impact

New package `packages/template-sdk` (API types, build and check command). The AI kit is built from the same types and examples and published with the web app. The core's planner and the renderer get a registry of behaviours, filled by the app's own templates and by packages. The renderer and the simulation move into a sandboxed worker. Both apps gain storage for imported templates and an import and export flow. Built-in templates are rebuilt as packages, which proves the API covers what they need.
