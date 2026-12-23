import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ASPECT_RATIOS,
  fitsMusic,
  MAX_LENGTH,
  MIN_HOLD_SECONDS,
  FRAME_RATES,
  RESOLUTIONS,
  WorldSimulator,
  musicGain,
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
  type SlideKind,
  type Template,
} from '@kynepix/core';
import {
  canEncodeH264,
  describeDuration,
  ExportCancelledError,
  FeaturedPhotos,
  GraphicsUnavailableError,
  SoundPlayer,
  heldPhotoSide,
  KynepixRenderer,
  measureExportSpeed,
  PreviewPlayer,
  probePresets,
  type ExportProgress,
  type ExportSpeed,
  type PhotoImage,
  type PresetStatus,
} from '@kynepix/renderer-three';
import { Icon } from '../components/icons';
import { bridge, messageOf, randomSeed } from '../lib/bridge';
import { runExport } from '../lib/exportRun';
import { sharpPhoto } from '../lib/photos';
import { useFullScreen } from '../lib/fullScreen';
import { formatTime } from '../lib/format';
import type { LoadedMusic } from '../lib/music';
import { templateDemo } from '../lib/placeholders';
import { soundsOf } from '../lib/templates';
import { templateSoundsOf } from './TemplatePanel';

/** What the stage shows: the user's video, or the selected template with placeholder pictures. */
export type Showing = 'video' | 'template';

interface Props {
  project: Project;
  template?: Template;
  /** Photos are being added: playback waits, so the import has the computer to itself. */
  adding: boolean;
  showing: Showing;
  onShow: (what: Showing) => void;
  update: (fn: (p: Project) => Project) => void;
  planResult?: PlanResult;
  blocker: string | null;
  /** Why the video cannot be exported yet although it can be planned: photos or music not ready. */
  exportBlocker: string | null;
  /** Tells the editor an export is running, so it keeps this screen (with its Cancel button) open. */
  onExporting: (running: boolean) => void;
  images: ReadonlyMap<string, PhotoImage>;
  /** A slide to show, as it is being edited. */
  peek: { kind: SlideKind } | null;
  music?: LoadedMusic;
  onGoTo: (section: 'photos' | 'pace') => void;
}

/** The preview is drawn at its size on screen, up to a 1440p frame (720p on a phone). */
const PREVIEW_MAX_SHORT_SIDE = bridge.host.smallDevice ? 720 : 1440;
const ASPECT_LABEL: Record<AspectRatio, string> = { '16:9': 'Landscape 16:9', '9:16': 'Portrait 9:16', '1:1': 'Square 1:1' };

/** Plays template sounds in the preview: one for the whole session, as browsers allow only so many sound outputs. */
let sounds: SoundPlayer | undefined;
const soundPlayer = () => (sounds ??= new SoundPlayer(new AudioContext(), { events: [], sounds: new Map(), volume: 0 }));

/** Measured once per session: how fast this device exports. */
let speedPromise: Promise<ExportSpeed | undefined> | undefined;

export function PreviewExportScreen({ project, template, adding, showing: wanted, onShow, update, planResult, blocker, exportBlocker, onExporting, images, peek, music, onGoTo }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [renderer, setRenderer] = useState<KynepixRenderer | null>(null);
  const [graphicsError, setGraphicsError] = useState<string | null>(null);
  const [player, setPlayer] = useState<PreviewPlayer | null>(null);
  const addingRef = useRef(adding);
  addingRef.current = adding;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [presets, setPresets] = useState<PresetStatus[] | null>(null);
  const [exporting, setExporting] = useState<{ progress?: ExportProgress; controller: AbortController } | null>(null);
  /** The template's own code stopped: the video goes on with the photos, and the user is told. */
  const [templateFailure, setTemplateFailure] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<{ kind: 'done' | 'error' | 'info'; text: string; path?: string; action?: string | null } | null>(null);

  const plan = planResult?.ok ? planResult.plan : undefined;
  const aspect = project.aspect;
  // Without enough photos there is no video yet: show what the template does.
  const showing: Showing = blocker && !project.music ? 'template' : wanted;
  const settings = template && project.templateSettings?.[template.id];
  const demo = useMemo(() => (showing === 'template' && template ? templateDemo(template, aspect, settings) : undefined), [showing, template, aspect, settings]);
  const shownPlan = showing === 'template' ? demo?.plan : plan;
  const shownImages = showing === 'template' ? demo?.images : images;
  const shownMusic = showing === 'video' ? music : undefined;

  // The stage fills the space it has, in the video's shape.
  const [area, setArea] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => setArea({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const size = useMemo(() => {
    const out = outputSize('1080p', aspect);
    const fit = Math.min(area.width / out.width, area.height / out.height);
    const pixels = Math.min(fit * window.devicePixelRatio, PREVIEW_MAX_SHORT_SIDE / Math.min(out.width, out.height));
    return {
      css: { width: Math.round(out.width * fit), height: Math.round(out.height * fit) },
      width: Math.max(2, Math.round(out.width * pixels)),
      height: Math.max(2, Math.round(out.height * pixels)),
    };
  }, [aspect, area]);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // The preview renderer lives as long as the screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let r: KynepixRenderer | undefined;
    let disposed = false;
    KynepixRenderer.create({ canvas, width: sizeRef.current.width, height: sizeRef.current.height, onTemplateFailure: (e) => setTemplateFailure(e.message) })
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
  }, []);

  // The slide being edited, until the user goes elsewhere in the video.
  const peeking = useRef<SlideKind | undefined>(undefined);
  const timeOf = (kind: SlideKind, duration: number) => (kind === 'opening' ? 0 : duration);
  const fade = project.musicFade;
  const featuredRef = useRef<FeaturedPhotos | null>(null);
  const photosRef = useRef(project.photos);
  photosRef.current = project.photos;
  const fadeRef = useRef(fade);
  fadeRef.current = fade;

  // The template's own sounds, as the user set them.
  const soundsSetting = templateSoundsOf(project);
  useEffect(() => {
    const events = shownPlan?.sounds ?? [];
    const base = { events, volume: soundsSetting.on ? soundsSetting.volume : 0, fade: (t: number) => musicGain(fadeRef.current, shownPlan?.duration ?? 0, t) };
    if (!events.length) return soundPlayer().set({ ...base, sounds: new Map() });
    let left = false;
    void soundsOf(project.templateId).then((sounds) => !left && soundPlayer().set({ ...base, sounds }));
    return () => {
      left = true;
    };
  }, [shownPlan, project.templateId, soundsSetting.on, soundsSetting.volume]);

  // A new plan (or new photos) gives a new preview, at the same time if possible.
  const shownBefore = useRef(showing);
  /** Set when a player that was playing had to be replaced. */
  const interrupted = useRef<{ plan: typeof shownPlan; at: number } | undefined>(undefined);
  useEffect(() => {
    const before = interrupted.current;
    interrupted.current = undefined;
    if (!renderer || !shownPlan || !shownImages) return;
    const changedView = shownBefore.current !== showing;
    shownBefore.current = showing;
    renderer.setPlan(shownPlan, shownImages);
    const featured = new FeaturedPhotos(
      shownPlan,
      renderer,
      shownImages,
      async (id) => {
        const image = shownImages.get(id) as ImageBitmap | HTMLCanvasElement | undefined;
        if (!image) return undefined;
        const s = heldPhotoSide(shownPlan, id, sizeRef.current.height) / Math.max(image.width, image.height);
        if (s >= 1) return undefined;
        return createImageBitmap(image, { resizeWidth: Math.round(image.width * s), resizeHeight: Math.round(image.height * s), resizeQuality: 'high' });
      },
      {
        // Photos kept smaller than they are shown: made again from their files.
        load: async (id) => {
          const image = shownImages.get(id);
          const photo = showing === 'video' ? photosRef.current.find((x) => x.id === id) : undefined;
          const side = heldPhotoSide(shownPlan, id, sizeRef.current.height);
          if (!image || !photo || Math.max(image.width, image.height) >= side) return undefined;
          return sharpPhoto(photo, image, side);
        },
        onReady: () => {
          if (!p.isPlaying) void p.drawAt(p.time);
        },
      },
    );
    featuredRef.current = featured;
    setTemplateFailure(null);
    const p: PreviewPlayer = new PreviewPlayer(renderer, new WorldSimulator(shownPlan), {
      sounds: soundPlayer(),
      audio: audioRef.current && shownMusic ? audioRef.current : undefined,
      songLength: shownMusic?.buffer.duration,
      volume: (t) => musicGain(fadeRef.current, shownPlan.duration, t),
      beforeFrame: (t) => featured.prepare(t),
      onFrame: setTime,
      onEnded: () => {
        if (showing === 'template') void p.seek(0).then(() => p.play());
        else setPlaying(false);
      },
    });
    setPlayer(p);
    let left = false;
    const leave = () => {
      left = true;
      if (p.isPlaying) interrupted.current = { plan: shownPlan, at: p.time };
      p.dispose();
      featured.dispose();
      setPlaying(false);
    };
    if (before && before.plan === shownPlan) {
      // The same video with a new picture, such as a slide just edited: it goes on playing.
      setPlaying(true);
      void p.seek(before.at);
      void p.play().catch(() => undefined);
      return leave;
    }
    const there = showing === 'video' && peeking.current ? timeOf(peeking.current, shownPlan.duration) : undefined;
    void p.seek(there ?? (changedView ? 0 : Math.min(time, shownPlan.duration))).then(() => {
      // Template previews play by themselves, unless the user prefers less motion.
      if (left || addingRef.current || showing !== 'template' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      setPlaying(true);
      void p.play();
    });
    return leave;
    // `time` is read once to keep the position; it must not recreate the player.
  }, [renderer, shownPlan, shownImages, shownMusic, showing]);

  useEffect(() => {
    peeking.current = peek?.kind;
    if (!peek || !player || showing !== 'video') return;
    player.pause();
    setPlaying(false);
    void player.seek(timeOf(peek.kind, player.duration));
    // Once for each edit; a new player goes there by itself.
  }, [peek]);

  // Playback waits while photos are added. A template preview then goes on, if there is still no video to show.
  const waiting = useRef<PreviewPlayer | null>(null);
  useEffect(() => {
    if (!player) return;
    if (adding && player.isPlaying) {
      waiting.current = player;
      player.pause();
      setPlaying(false);
    } else if (!adding && waiting.current) {
      const resume = waiting.current === player && showing === 'template';
      waiting.current = null;
      if (!resume) return;
      setPlaying(true);
      void player.play();
    }
  }, [adding, player, showing]);

  // Follow the stage's size. Resizing clears the canvas, so draw again.
  useEffect(() => {
    if (!renderer) return;
    renderer.setSize(size.width, size.height);
    featuredRef.current?.renew(); // made for the size before
    if (player) void player.drawAt(player.time);
  }, [renderer, player, size.width, size.height]);

  const ready = !exportBlocker;
  // Which presets this device can encode, and how long the slow ones take.
  useEffect(() => {
    if (!plan || !renderer || !ready) return; // measured once the photos are there, not while they load
    let cancelled = false;
    speedPromise ??= (async () => {
      try {
        const canvas = document.createElement('canvas');
        const r = await KynepixRenderer.create({ canvas, width: 640, height: 360 });
        try {
          r.setPlan(plan, images);
          return await measureExportSpeed(r, new WorldSimulator(plan));
        } finally {
          r.dispose();
        }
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
  }, [aspect, plan?.duration, renderer, ready]);

  const preset = presets?.find((p) => p.resolution === project.export.resolution && p.frameRate === project.export.frameRate);
  const roll = rollStateOf(project);
  const currentMove = plan?.moves.find((m) => time < m.end) ?? plan?.moves.at(-1);

  const togglePlay = async () => {
    if (!player) return;
    peeking.current = undefined;
    if (player.isPlaying) {
      player.pause();
      setPlaying(false);
    } else {
      setPlaying(true);
      await player.play();
    }
  };

  const full = useFullScreen(viewerRef, playing, () => void togglePlay());

  const startExport = async () => {
    if (!plan || exportBlocker) return;
    player?.pause();
    setPlaying(false);
    setExportMessage(null);
    const destination = await bridge.export.chooseDestination(project.name, project.export.lastFolder);
    if (!destination) {
      setExportMessage({ kind: 'info', text: 'Export cancelled: no file was chosen.' });
      return;
    }
    if (bridge.host.kind === 'desktop') {
      const folder = destination.replace(/[\\/][^\\/]*$/, '');
      update((p) => ({ ...p, export: { ...p.export, lastFolder: folder } }));
    }
    const controller = new AbortController();
    setExporting({ controller });
    onExporting(true);
    try {
      const path = await runExport({
        project,
        plan,
        images,
        music: music?.buffer,
        sounds: { events: plan.sounds ?? [], sounds: await soundsOf(project.templateId), volume: soundsSetting.on ? soundsSetting.volume : 0 },
        destination,
        signal: controller.signal,
        onProgress: (progress) => setExporting({ controller, progress }),
      });
      const { text, action } = bridge.export.saved(path);
      setExportMessage({ kind: 'done', text, path, action });
    } catch (err) {
      if (err instanceof ExportCancelledError) setExportMessage({ kind: 'info', text: 'Export cancelled. No file was saved.' });
      else setExportMessage({ kind: 'error', text: `Export failed. ${messageOf(err)}` });
    } finally {
      setExporting(null);
      onExporting(false);
    }
  };

  if (graphicsError) {
    return (
      <section className="card">
        <p className="message error" role="alert" data-testid="graphics-error">
          {graphicsError} Kynepix needs a graphics card or driver that supports WebGPU or WebGL 2. Updating your graphics driver may help.
        </p>
      </section>
    );
  }

  const duration = shownPlan?.duration ?? 0;
  const warning = planResult && !planResult.ok ? planResult.warning : undefined;

  /** Shortens the time on each photo to what fits, or accepts holds below the minimum. */
  const shortenHolds = (w: NonNullable<typeof warning>) =>
    update((p) => {
      if (fitsMusic(p) || p.holdSeconds === undefined) return { ...p, allowShortHolds: true };
      const fits = Math.floor((p.holdSeconds - (w.needed - w.available) / p.photos.length) * 2) / 2;
      return fits >= MIN_HOLD_SECONDS ? { ...p, holdSeconds: fits } : { ...p, holdSeconds: MIN_HOLD_SECONDS, allowShortHolds: true };
    });

  return (
    <section className="card stage-card" aria-label="Preview and export">
      <header className="stage-head">
        <div className="segmented" role="group" aria-label="What to preview">
          <button aria-pressed={showing === 'video'} disabled={!!exporting || (!!blocker && !project.music)} onClick={() => onShow('video')}>
            Your video
          </button>
          <button aria-pressed={showing === 'template'} disabled={!!exporting} onClick={() => onShow('template')}>
            Template preview
          </button>
        </div>
        {showing === 'video' && (
          <div className="rolls">
            <button
              className="small"
              disabled={!plan || !!exporting}
              title="Make a new video from the same photos"
              onClick={() => update((p) => withRollState(p, rerollVideo(rollStateOf(p), randomSeed())))}
            >
              <Icon name="shuffle" size={15} /> Re-roll video
            </button>
            <button
              className="small"
              disabled={!currentMove || !!exporting}
              title="Make a new camera move between these two photos"
              onClick={() => currentMove && update((p) => withRollState(p, rerollMove(rollStateOf(p), currentMove.index, randomSeed())))}
            >
              Re-roll this move
            </button>
            <button
              className="small"
              aria-label="Undo"
              title="Undo the last re-roll"
              disabled={roll.history.length === 0 || !!exporting}
              onClick={() => update((p) => withRollState(p, undoReroll(rollStateOf(p))))}
            >
              <Icon name="undo" size={15} />
            </button>
          </div>
        )}
      </header>

      <div className={`viewer${full.on ? ' full' : ''}${full.idle ? ' idle' : ''}`} ref={viewerRef} data-testid="viewer">
        <div className="stage-area" ref={areaRef}>
          <div className="stage" style={size.css} onDoubleClick={() => !exporting && shownPlan && full.toggle()}>
            <canvas ref={canvasRef} data-testid="preview" data-seed={project.roll.seed} data-showing={showing} />
            {showing === 'video' && (blocker || warning) && <div className="stage-overlay" />}
            {showing === 'template' && template && <span className="stage-label">{template.name} · placeholder pictures</span>}
          </div>
      </div>
      {music && <audio ref={audioRef} src={music.url} preload="auto" />}

      <div className="transport">
        <button className="play" onClick={() => void togglePlay()} disabled={!player || !shownPlan || adding || !!exporting} aria-label={playing ? 'Pause' : 'Play'}>
          <Icon name={playing ? 'pause' : 'play'} size={20} />
        </button>
        <input
          type="range"
          aria-label="Timeline"
          min={0}
          max={duration}
          step={0.01}
          value={Math.min(time, duration)}
          style={{ '--fill': `${duration ? (Math.min(time, duration) / duration) * 100 : 0}%` } as CSSProperties}
          disabled={!player || !shownPlan || !!exporting}
          onChange={(e) => {
            const t = Number(e.target.value);
            peeking.current = undefined;
            setTime(t);
            void player?.seek(t);
          }}
        />
        <span className="time" data-testid="time">
          {formatTime(time)} / {formatTime(duration)}
        </span>
        <button className="full-screen" onClick={full.toggle} disabled={!shownPlan || !!exporting} aria-label={full.on ? 'Leave full screen' : 'Full screen'} title={full.on ? 'Leave full screen (Esc)' : 'Full screen'}>
          <Icon name={full.on ? 'shrink' : 'expand'} size={18} />
        </button>
      </div>
      </div>

      {blocker && (
        <p className="message warn" data-testid="preview-blocker">
          {blocker}
        </p>
      )}
      {warning && (
        <div className="message warn" role="alert" data-testid="timing-warning">
          <p>
            {fitsMusic(project) ? 'The song is too short for all photos' : 'The video is too short for all photos'}: they need at least {Math.ceil(warning.needed)} seconds in total
            {project.holdSeconds !== undefined && !fitsMusic(project) ? ` at ${project.holdSeconds} s each` : ''}, and there are {Math.floor(warning.available)}.
          </p>
          <div className="toolbar">
            {warning.options.includes('shorter-holds') && <button onClick={() => shortenHolds(warning)}>Show photos for less time</button>}
            {warning.options.includes('longer-length') && warning.needed <= MAX_LENGTH && (
              <button onClick={() => update((p) => ({ ...p, length: Math.min(MAX_LENGTH, Math.ceil(warning.needed / 5) * 5) }))}>Make the video longer</button>
            )}
            {fitsMusic(project) && <button onClick={() => update((p) => ({ ...p, fitMusic: false, allowShortHolds: false }))}>Use my own timing and repeat the song</button>}
            {warning.options.includes('different-music') && <button onClick={() => onGoTo('pace')}>Choose different music</button>}
            {warning.options.includes('remove-photos') && <button onClick={() => onGoTo('photos')}>Remove some photos</button>}
          </div>
        </div>
      )}

      <div className="export-panel" role="group" aria-label="Export">
        <div className="export-fields">
          <label>
            Shape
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
                    {f} fps
                    {st && !st.available ? ' · not available' : st?.available && st.slow ? ' · slow' : ''}
                  </option>
                );
              })}
            </select>
          </label>
          {exporting ? (
            <button className="danger" onClick={() => exporting.controller.abort()}>
              Cancel export
            </button>
          ) : (
            <button className="primary" disabled={!plan || !!exportBlocker || (preset && !preset.available)} onClick={() => void startExport()}>
              <Icon name="export" /> Export video…
            </button>
          )}
        </div>
        {exporting ? (
          <div className="progress" role="status" data-testid="export-progress">
            <progress max={1} value={exporting.progress?.fraction ?? 0} />
            <p>
              Exporting… {Math.floor((exporting.progress?.fraction ?? 0) * 100)}%
              {exporting.progress?.remainingMs !== undefined ? ` · ${describeDuration(exporting.progress.remainingMs / 1000)} left` : ''}
            </p>
          </div>
        ) : (
          plan &&
          ready && (
            <p className="hint" data-testid="preset-status">
              {!presets
                ? 'Checking what this device can export…'
                : !preset
                  ? ''
                  : !preset.available
                    ? preset.reason
                    : `MP4${preset.estimateSeconds !== undefined ? ` · ${preset.slow ? 'slow on this device, ' : ''}takes ${describeDuration(preset.estimateSeconds)}` : ' · ready'}`}
            </p>
          )
        )}
        {!blocker && exportBlocker && (
          <p className="message warn" data-testid="export-blocker">
            {exportBlocker}
          </p>
        )}
        {templateFailure && (
          <p className="message warn" role="alert" data-testid="template-failure">
            The template’s own code stopped, so its moves are not shown: {templateFailure}
          </p>
        )}
        {exportMessage && (
          <div className={`message ${exportMessage.kind === 'error' ? 'error' : ''}`} data-testid="export-message" role={exportMessage.kind === 'error' ? 'alert' : 'status'}>
            <p>{exportMessage.text}</p>
            {exportMessage.path && exportMessage.action && <button onClick={() => void bridge.export.reveal(exportMessage.path!)}>{exportMessage.action}</button>}
          </div>
        )}
      </div>
    </section>
  );
}
