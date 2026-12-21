## 1. Spike

- [x] 1.1 Template code in a sandboxed worker, on desktop and web, with preview and export
- [x] 1.2 Phones: the warning, and a lower quality for templates with code
- [x] 1.3 Handing frames out of the worker (transferred bitmaps, 4 to 9 ms a frame at 720p); WebGPU is not available in the sandbox, so WebGL 2

## 2. Behaviour registry

- [x] 2.1 Scenes from code, named by namespace, registered by the template's module
- [x] 2.2 Built-in kinds unchanged; all existing tests still pass

## 3. Packages

- [x] 3.1 File format, reading and writing, limits
- [x] 3.2 Import, export, update and remove in both apps; storage of imported templates
- [x] 3.3 Projects record the template's hash, name and author; missing templates

## 4. Code in packages

- [x] 4.1 Render worker for templates with code; the app draws holds and the ends of moves
- [x] 4.2 Template API version 1 and its sandbox: time, randomness, Three.js and TSL, assets

## 5. Safety and authors

- [x] 5.1 Checks on import; watchdog for errors and time
- [x] 5.2 New kinds of settings: switch, colour, groups
- [x] 5.3 Template kit: types, examples, `kxt pack`, `check`, `text`, `unpack`; development mode in the desktop app
- [x] 5.4 Guide for template authors (the AI kit, and `docs/template-format.md`)

- [x] 5.5 3D models from packages: `ctx.model` for `.glb` and `.gltf` (API 1.1)

## 6. Sound

- [x] 6.1 Sounds in packages, and rules for when they play
- [x] 6.2 Mixing in the preview and the export; switch and volume in the studio

## 7. AI kit

- [x] 7.1 Text form of a package: reading `.kxt.md` and pasted text, turning it into `.kxt`
- [x] 7.2 The kit document generated from the kit's types, schema and examples
- [x] 7.3 Published with the web app at `/kit/`, `/kit/llms.txt`, `/kit/v1/` and `/llms.txt`
- [x] 7.4 CI: every example in the kit passes the checks, and every example with code draws its moves
