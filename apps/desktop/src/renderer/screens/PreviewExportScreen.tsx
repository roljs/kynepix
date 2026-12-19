import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ASPECT_RATIOS,
  FRAME_RATES,
  RESOLUTIONS,
  WorldSimulator,
  outputSize,
  rerollMove,
  rerollVideo,
  rollStateOf,
  undoReroll,
  withRollState,
  type AspectRatio,
  type FrameRate,
  type PlanResult,
  type Project,
  type Resolution,
} from '@kynepix/core';
import {
  canEncodeH264,
  describeDuration,
  ExportCancelledError,
  GraphicsUnavailableError,
  KynepixRenderer,
  measureExportSpeed,
  PreviewPlayer,
  probePresets,
  type ExportProgress,
  type PhotoImage,
  type PresetStatus,
} from '@kynepix/renderer-three';
import { bridge, messageOf, randomSeed } from '../lib/bridge';
import { runExport } from '../lib/exportRun';
import { formatTime } from '../lib/format';
import type { LoadedMusic } from '../lib/music';

interface Props {
  project: Project;
  update: (fn: (p: Project) => Project) => void;
  planResult?: PlanResult;
  blocker: string | null;
  images: ReadonlyMap<string, PhotoImage>;
  music?: LoadedMusic;
  onGoTo: (tab: 'photos' | 'template') => void;
}

const PREVIEW_LONG_SIDE = 960;
const ASPECT_LABEL: Record<AspectRatio, string> = { '16:9': '16:9 landscape', '9:16': '9:16 portrait', '1:1': '1:1 square' };

/** Measured once per session: how fast this device exports. */
let speedPromise: Promise<{ msPerMegapixelFrame: number } | undefined> | undefined;

export function PreviewExportScreen({ project, update, planResult, blocker, images, music, onGoTo }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [renderer, setRenderer] = useState<KynepixRenderer | null>(null);
  const [graphicsError, setGraphicsError] = useState<string | null>(null);
  const [player, setPlayer] = useState<PreviewPlayer | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [presets, setPresets] = useState<PresetStatus[] | null>(null);
  const [exporting, setExporting] = useState<{ progress?: ExportProgress; controller: AbortController } | null>(null);
  const [exportMessage, setExportMessage] = useState<{ kind: 'done' | 'error' | 'info'; text: string; path?: string } | null>(null);

  const plan = planResult?.ok ? planResult.plan : undefined;
  const aspect = project.aspect;
  const size = useMemo(() => {
    const { width, height } = outputSize('1080p', aspect);
    const s = PREVIEW_LONG_SIDE / Math.max(width, height);
    return { width: Math.round(width * s), height: Math.round(height * s) };
  }, [aspect]);

  // The preview renderer lives as long as the screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let r: KynepixRenderer | undefined;
    let disposed = false;
    KynepixRenderer.create({ canvas, width: size.width, height: size.height })
      .then((created) => {
        if (disposed) created.dispose();
        else {
          r = created;
          setRenderer(created);
        }
      })
      .catch((err: unknown) => setGraphicsError(err instanceof GraphicsUnavailableError ? err.message : messageOf(err)));
    return () => {
      disposed = true;
      r?.dispose();
      setRenderer(null);
    };
    // A new canvas size needs a new renderer.
  }, [size.width, size.height]);

  // A new plan (or new photos) gives a new preview, at the same time if possible.
  useEffect(() => {
    if (!renderer || !plan) return;
    renderer.setSize(size.width, size.height);
    renderer.setPlan(plan, images);
    const p = new PreviewPlayer(renderer, new WorldSimulator(plan), {
      audio: audioRef.current && music ? audioRef.current : undefined,
      onFrame: setTime,
      onEnded: () => setPlaying(false),
    });
    setPlayer(p);
    void p.seek(Math.min(time, plan.duration));
    return () => {
      p.dispose();
      setPlaying(false);
    };
    // `time` is read once to keep the position; it must not recreate the player.
  }, [renderer, plan, images, music, size.width, size.height]);

  // Which presets this device can encode, and how long the slow ones take.
  useEffect(() => {
    if (!plan || !renderer) return;
    let cancelled = false;
    speedPromise ??= (async () => {
      try {
        const canvas = document.createElement('canvas');
        const { width, height } = { width: 640, height: 360 };
        const r = await KynepixRenderer.create({ canvas, width, height });
        r.setPlan(plan, images);
        const speed = await measureExportSpeed(r, new WorldSimulator(plan), width, height, 10);
        r.dispose();
        return speed;
      } catch {
        return undefined;
      }
    })();
    void speedPromise
      .then((speed) => probePresets(aspect, canEncodeH264, { durationSeconds: plan.duration, speed }))
      .then((p) => !cancelled && setPresets(p));
    return () => {
      cancelled = true;
    };
  }, [aspect, plan?.duration, renderer]);

  const preset = presets?.find((p) => p.resolution === project.export.resolution && p.frameRate === project.export.frameRate);
  const roll = rollStateOf(project);
  const currentMove = plan?.moves.find((m) => time < m.end) ?? plan?.moves.at(-1);

  const togglePlay = async () => {
    if (!player) return;
    if (player.isPlaying) {
      player.pause();
      setPlaying(false);
    } else {
      setPlaying(true);
      await player.play();
    }
  };

  const startExport = async () => {
    if (!plan) return;
    player?.pause();
    setPlaying(false);
    setExportMessage(null);
    const destination = await bridge.export.chooseDestination(project.name, project.export.lastFolder);
    if (!destination) {
      setExportMessage({ kind: 'info', text: 'Export cancelled: no file was chosen.' });
      return;
    }
    const folder = destination.replace(/[\\/][^\\/]*$/, '');
    update((p) => ({ ...p, export: { ...p.export, lastFolder: folder } }));
    const controller = new AbortController();
    setExporting({ controller });
    try {
      const path = await runExport({
        project,
        plan,
        images,
        music: music?.buffer,
        destination,
        signal: controller.signal,
        onProgress: (progress) => setExporting({ controller, progress }),
      });
      setExportMessage({ kind: 'done', text: `Saved ${path}`, path });
    } catch (err) {
      if (err instanceof ExportCancelledError) setExportMessage({ kind: 'info', text: 'Export cancelled. No file was saved.' });
      else setExportMessage({ kind: 'error', text: `Export failed. ${messageOf(err)}` });
    } finally {
      setExporting(null);
    }
  };

  if (graphicsError) {
    return (
      <section className="screen">
        <p className="message error" role="alert" data-testid="graphics-error">
          {graphicsError} Kynepix needs a graphics card or driver that supports WebGPU or WebGL 2. Updating your graphics driver may help.
        </p>
      </section>
    );
  }

  return (
    <section className="screen preview-screen" aria-label="Preview and export">
      <div className="preview-column">
        <div className="stage" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
          <canvas ref={canvasRef} width={size.width} height={size.height} data-testid="preview" data-seed={project.roll.seed} />
          {(blocker || (planResult && !planResult.ok)) && <div className="stage-overlay" />}
        </div>
        {music && <audio ref={audioRef} src={music.url} preload="auto" />}
        {blocker && (
          <p className="message warn" data-testid="preview-blocker">
            {blocker}
          </p>
        )}
        {planResult && !planResult.ok && (
          <div className="message warn" role="alert" data-testid="timing-warning">
            <p>
              {project.music ? 'The song is too short for all photos' : 'The video is too short for all photos'}: each photo needs at least {Math.round(planResult.warning.needed)} seconds in total, and there are{' '}
              {Math.round(planResult.warning.available)}.
            </p>
            <div className="toolbar">
              {planResult.warning.options.includes('remove-photos') && <button onClick={() => onGoTo('photos')}>Remove some photos</button>}
              {planResult.warning.options.includes('longer-length') && (
                <button onClick={() => update((p) => ({ ...p, length: Math.min(600, Math.ceil(planResult.warning.needed / 5) * 5) }))}>Make the video longer</button>
              )}
              {planResult.warning.options.includes('different-music') && <button onClick={() => onGoTo('template')}>Choose different music</button>}
              {planResult.warning.options.includes('shorter-holds') && <button onClick={() => update((p) => ({ ...p, allowShortHolds: true }))}>Show photos for less time</button>}
            </div>
          </div>
        )}
        <div className="transport">
          <button onClick={() => void togglePlay()} disabled={!player || !!exporting} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? '❚❚' : '▶'}
          </button>
          <input
            type="range"
            aria-label="Timeline"
            min={0}
            max={plan?.duration ?? 0}
            step={0.01}
            value={Math.min(time, plan?.duration ?? 0)}
            disabled={!player || !!exporting}
            onChange={(e) => {
              const t = Number(e.target.value);
              setTime(t);
              void player?.seek(t);
            }}
          />
          <span className="time" data-testid="time">
            {formatTime(time)} / {formatTime(plan?.duration ?? 0)}
          </span>
        </div>
        <div className="toolbar">
          <button disabled={!plan || !!exporting} onClick={() => update((p) => withRollState(p, rerollVideo(rollStateOf(p), randomSeed())))}>
            Re-roll video
          </button>
          <button
            disabled={!currentMove || !!exporting}
            title="Make a new camera move between these two photos"
            onClick={() => currentMove && update((p) => withRollState(p, rerollMove(rollStateOf(p), currentMove.index, randomSeed())))}
          >
            Re-roll this move{currentMove ? ` (${currentMove.index + 1})` : ''}
          </button>
          <button disabled={roll.history.length === 0 || !!exporting} onClick={() => update((p) => withRollState(p, undoReroll(rollStateOf(p))))}>
            Undo
          </button>
        </div>
      </div>

      <aside className="export-panel" aria-label="Export">
        <h2>Export</h2>
        <label>
          Aspect ratio
          <select aria-label="Aspect ratio" value={aspect} disabled={!!exporting} onChange={(e) => update((p) => ({ ...p, aspect: e.target.value as AspectRatio }))}>
            {ASPECT_RATIOS.map((a) => (
              <option key={a} value={a}>
                {ASPECT_LABEL[a]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Resolution
          <select
            aria-label="Resolution"
            value={project.export.resolution}
            disabled={!!exporting}
            onChange={(e) => update((p) => ({ ...p, export: { ...p.export, resolution: e.target.value as Resolution } }))}
          >
            {RESOLUTIONS.map((r) => {
              const { width, height } = outputSize(r, aspect);
              const all = presets?.filter((p) => p.resolution === r);
              const none = all && all.every((p) => !p.available);
              return (
                <option key={r} value={r} disabled={none}>
                  {r} ({width}×{height}){none ? ' · not available on this device' : ''}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          Frame rate
          <select
            aria-label="Frame rate"
            value={project.export.frameRate}
            disabled={!!exporting}
            onChange={(e) => update((p) => ({ ...p, export: { ...p.export, frameRate: Number(e.target.value) as FrameRate } }))}
          >
            {FRAME_RATES.map((f) => {
              const st = presets?.find((p) => p.resolution === project.export.resolution && p.frameRate === f);
              return (
                <option key={f} value={f} disabled={st && !st.available}>
                  {f} fps{st && !st.available ? ' · not available' : st?.available && st.slow ? ' · slow' : ''}
                </option>
              );
            })}
          </select>
        </label>
        <p className="hint" data-testid="preset-status">
          {!presets
            ? 'Checking what this device can export…'
            : !preset
              ? ''
              : !preset.available
                ? preset.reason
                : preset.estimateSeconds !== undefined
                  ? `${preset.slow ? 'Slow on this device: ' : ''}export takes ${describeDuration(preset.estimateSeconds)}.`
                  : 'Available.'}
        </p>
        {exporting ? (
          <div className="progress" role="status" data-testid="export-progress">
            <progress max={1} value={exporting.progress?.fraction ?? 0} />
            <p>
              Exporting… {Math.floor((exporting.progress?.fraction ?? 0) * 100)}%
              {exporting.progress?.remainingMs !== undefined ? ` · ${describeDuration(exporting.progress.remainingMs / 1000)} left` : ''}
            </p>
            <button className="danger" onClick={() => exporting.controller.abort()}>
              Cancel export
            </button>
          </div>
        ) : (
          <button className="primary" disabled={!plan || (preset && !preset.available)} onClick={() => void startExport()}>
            Export video…
          </button>
        )}
        {exportMessage && (
          <div className={`message ${exportMessage.kind === 'error' ? 'error' : ''}`} data-testid="export-message" role={exportMessage.kind === 'error' ? 'alert' : 'status'}>
            <p>{exportMessage.text}</p>
            {exportMessage.path && <button onClick={() => void bridge.export.reveal(exportMessage.path!)}>Show in folder</button>}
          </div>
        )}
      </aside>
    </section>
  );
}
