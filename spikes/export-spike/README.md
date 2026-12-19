# Export spike (throwaway)

Answers tasks 2.1–2.2 of `add-core-video-pipeline`: can the app render a
Collage-Plane-like scene frame by frame and export it to MP4 with WebCodecs, at
which presets, how fast, and with AAC audio?

It renders 60 rippling photo tiles at exact frame times, encodes H.264 (+ AAC
when available) into MP4, reads the file back and checks frame count, duration
and audio. Results go to `spike-results.json` next to a sample MP4.

## Run it on your own Windows PC (real GPU numbers)

```bash
pnpm install
```

```bash
pnpm --filter @kynepix/export-spike build
```

```bash
pnpm --filter @kynepix/export-spike exec electron . --out=spike-out
```

Add `--quick` for a 2-second 720p check. Add `--software-gl` only on machines
without a GPU (CI runners). The CI workflow `Export spike` runs it on hosted
Windows and macOS runners, which have no GPU, so their speeds are a lower bound.
