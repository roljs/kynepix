# kynepix

A personal app for turning photos into videos and slideshows, targeting Windows/web, Android and iOS.

This project uses [OpenSpec](https://github.com/Fission-AI/OpenSpec) for spec-driven development: specs are agreed first, under `openspec/`, before any code is written.

- `openspec/specs/` – the current source-of-truth specifications
- `openspec/changes/` – proposed changes (proposal, design, spec deltas, tasks)

Useful commands:

```bash
npm i -g @fission-ai/openspec
openspec list            # active changes
openspec list --specs    # current specs
openspec validate --all  # check specs and changes
```
