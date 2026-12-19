# Decision: video export encoder

- **Status:** accepted (tasks 2.1–2.2 of `add-core-video-pipeline`)
- **Date:** 2026-12-19
- **Decision:** export with **WebCodecs** (H.264 video + AAC audio) and the
  **Mediabunny** MP4 muxer, in the Electron renderer. The bundled-FFmpeg
  fallback (design.md, Decision 10, option B) is **not needed** for Windows.

## What the spike did

`spikes/export-spike` renders a Collage-Plane-like scene (60 rippling photo
tiles, lit, mipmapped textures) frame by frame at exact frame times, encodes it
through Mediabunny's WebCodecs sources, finalises an MP4 in memory, then reads
the file back and checks frame count, duration and audio tracks. It also probes
H.264 support for every resolution and frame-rate preset in
`specs/video-export`.

## Results

| | Windows (GitHub runner, no GPU) | Linux (cloud container, no GPU) |
|---|---|---|
| Electron / Chromium | 45.8.2 / 156 | 45.8.2 / 156 |
| WebGL | SwiftShader (software) | SwiftShader (software) |
| H.264 encode, all presets 720p–4K × 24–60 fps | yes (software encoder) | yes (OpenH264, software) |
| Hardware H.264 encoder | none on the runner | none |
| AAC encode | **yes** | no |
| Frames and duration exact | yes, every case | yes, every case |
| Audio track present when AAC available | yes | n/a |
| 1080p30 throughput | 2.1 fps (0.07× real time) | 5.7 fps (0.19×) |
| 4K60 throughput | 0.7 fps (0.01×) | 2.1 fps (0.04×) |

**macOS (GitHub runner, Apple paravirtual GPU through Metal):** AAC
available; every H.264 preset available (software encoder); 4K30 at
10.5 fps (0.35× real time) and 4K60 at 14.3 fps (0.24×). Frames were exact
everywhere, but the 4K60 file **with audio** came out slightly more than one
frame longer than the video: AAC encodes 1024-sample blocks (21.3 ms at
48 kHz), and padding the last block made the audio track outlast the video
by more than a 60 fps frame (16.7 ms).

The exported 1080p30 file was checked independently with `ffprobe` on Linux:
H.264 High profile, 1920×1080, 30 fps, exactly 180 frames, 6.000 s.

Throughput on these machines is **not representative**: they render and encode
entirely on a 2–4 core CPU. They prove correctness and codec availability, not
speed. Real numbers need a Windows PC with a GPU (see below) and are checked
again by task 13.1 (100 photos, 4K60, 3 minutes).

## Consequences for the app

1. **Use `hardwareAcceleration: 'no-preference'`.** Requesting
   `prefer-hardware` fails outright where no hardware encoder exists, so the
   app must let Chromium choose: hardware when present, software otherwise.
2. **Preset availability (task 10.2)** is probed per preset with
   `canEncodeVideo` / `VideoEncoder.isConfigSupported`, as designed. On
   machines without a hardware encoder every preset is still possible but
   slow, which is what the export-time estimate is for.
3. **Audio:** AAC through WebCodecs on Windows (and macOS, which also has a
   system AAC encoder). On Linux, where Chromium has no AAC encoder, Linux is
   not a product target; development builds there export video without
   audio, or with Opus in a separate test path.
4. **Trim the music to whole AAC blocks.** The app hands the encoder
   `floor(duration × sampleRate / 1024) × 1024` samples, so no block is
   padded and the file's duration stays within one frame of the plan (the
   music may end up to 21 ms early, which nobody hears).
5. **Frame-exact export works independently of render speed:** each frame is
   rendered at `t = n / fps` and given that timestamp, so a slow machine
   produces the same video, only later.

## Still to confirm on a real Windows PC

Run the spike on a Windows machine with a GPU and add the numbers here:

```bash
pnpm --filter @kynepix/export-spike build
```

```bash
pnpm --filter @kynepix/export-spike exec electron . --out=spike-out
```

Expected: hardware H.264 available, 1080p30 well above real time. If 4K60 is
below about 0.5× real time on a mid-range GPU, revisit option B for 4K only.
