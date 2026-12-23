// The studio: an open project on one screen (specs/studio-interface).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cachedAnalysis, fitsMusic, generatePlan, planInputsFor, reactsToMusic, SLIDE_IDS, type Project, type ProjectPhoto, type SlideKind } from '@kynepix/core';
import type { PhotoImage } from '@kynepix/renderer-three';
import { fileName, generationBlocker, isAudioPath, MAX_PHOTOS, planAdditions } from '../importRules';
import { Shell } from '../components/Shell';
import { goToStep } from '../components/Step';
import { bridge, messageOf, QUALITY } from '../lib/bridge';
import { analyse, decodeMusic, MusicDecodeError, type LoadedMusic } from '../lib/music';
import { decodePhoto, PhotoDecodeError, projectThumbnail, type DecodedPhoto } from '../lib/photos';
import { useAutosavedProject } from '../lib/session';
import { plainSlide, SLIDE_KINDS, slidePictures } from '../lib/slides';
import { importedTemplate, templateById, useTemplateVersion } from '../lib/templates';
import { PacePanel } from './PacePanel';
import { PhotosPanel } from './PhotosPanel';
import { PreviewExportScreen, type Showing } from './PreviewExportScreen';
import { SlidesPanel } from './SlidesPanel';
import { TemplatePanel } from './TemplatePanel';

export type PhotoEntry = { status: 'loading' } | { status: 'ready'; photo: DecodedPhoto } | { status: 'missing' } | { status: 'error'; message: string };

export type MusicState =
  | { status: 'none' }
  | { status: 'loading'; name: string }
  | { status: 'analysing'; name: string; loaded: LoadedMusic }
  | { status: 'ready'; name: string; loaded: LoadedMusic }
  | { status: 'missing'; name: string }
  | { status: 'error'; name: string; message: string };

interface Props {
  initial: Project;
  onClose: () => void;
  onNew: () => void;
}

export function Editor({ initial, onClose, onNew }: Props) {
  const { project, update, flush } = useAutosavedProject(initial);
  const [showing, setShowing] = useState<Showing>('video');
  const [photos, setPhotos] = useState<ReadonlyMap<string, PhotoEntry>>(new Map());
  const [music, setMusic] = useState<MusicState>({ status: 'none' });
  const [photoMessages, setPhotoMessages] = useState<string[]>([]);
  const [musicMessage, setMusicMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  /** The slides as pictures. */
  const [slides, setSlides] = useState<ReadonlyMap<string, PhotoImage>>(new Map());
  /** The slide being edited: the preview goes there. A new object for every edit. */
  const [peek, setPeek] = useState<{ kind: SlideKind } | null>(null);
  /** The latest music load; older ones must not overwrite its result. */
  const musicLoad = useRef(0);
  const projectRef = useRef(project);
  projectRef.current = project;

  const setEntry = useCallback((id: string, entry: PhotoEntry) => setPhotos((m) => new Map(m).set(id, entry)), []);

  const loadPhoto = useCallback(
    async (p: ProjectPhoto) => {
      setEntry(p.id, { status: 'loading' });
      try {
        setEntry(p.id, { status: 'ready', photo: await decodePhoto(p.path, await bridge.readFile(p.path), projectRef.current.photos.length) });
      } catch (err) {
        setEntry(p.id, { status: 'error', message: err instanceof PhotoDecodeError ? err.message : `${fileName(p.path)}: ${messageOf(err)}` });
      }
    },
    [setEntry],
  );

  const loadMusic = useCallback(
    async (path: string, reuseAnalysis: boolean) => {
      const name = fileName(path);
      const load = ++musicLoad.current;
      setMusic({ status: 'loading', name });
      const loaded = await decodeMusic(path, await bridge.readFile(path));
      const fingerprint = await bridge.fingerprint(path);
      if (load !== musicLoad.current) return;
      const current = projectRef.current;
      const same = current.music?.path === path && JSON.stringify(current.music.fingerprint) === JSON.stringify(fingerprint);
      if (reuseAnalysis && same && cachedAnalysis(current)) {
        // specs/music-sync: Analysis reused.
        setMusic({ status: 'ready', name, loaded });
        return;
      }
      setMusic({ status: 'analysing', name, loaded });
      const analysis = await analyse(loaded.buffer);
      if (load !== musicLoad.current) return;
      update((p) => ({ ...p, music: { path, fingerprint, analysis } }));
      setMusic({ status: 'ready', name, loaded });
    },
    [update],
  );

  /** Loads the project's own track; if it cannot be read, says so and leaves the user free to replace it. */
  const reloadMusic = useCallback((path: string) => loadMusic(path, true).catch((e: unknown) => setMusic({ status: 'error', name: fileName(path), message: messageOf(e) })), [loadMusic]);

  // Opening the project: find missing files, then decode what is there.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const p = projectRef.current;
      const present = await bridge.exists(p.photos.map((x) => x.path));
      if (cancelled) return;
      const queue: ProjectPhoto[] = [];
      p.photos.forEach((x, i) => (present[i] ? queue.push(x) : setEntry(x.id, { status: 'missing' })));
      if (p.music) {
        const [musicThere] = await bridge.exists([p.music.path]);
        if (cancelled) return;
        if (!musicThere) {
          setMusic({ status: 'missing', name: fileName(p.music.path) });
        } else void reloadMusic(p.music.path);
      }
      const workers = Array.from({ length: 4 }, async () => {
        for (let x = queue.shift(); x && !cancelled; x = queue.shift()) await loadPhoto(x);
      });
      await Promise.all(workers);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadMusic, loadPhoto, setEntry]);

  // Keep the project list thumbnail current: the first photo.
  const first = project.photos[0];
  const firstEntry = first ? photos.get(first.id) : undefined;
  useEffect(() => {
    if (firstEntry?.status !== 'ready') return;
    void projectThumbnail(firstEntry.photo).then((jpeg) => bridge.projects.saveThumbnail(project.id, jpeg));
  }, [firstEntry, project.id]);

  const addPhotos = useCallback(
    async (paths: string[], ignored = 0) => {
      const plan = planAdditions(
        projectRef.current.photos.map((p) => p.path),
        paths,
      );
      const added: ProjectPhoto[] = [];
      const skipped: string[] = [];
      setBusy(`Adding ${plan.accepted.length} photos…`);
      for (const path of plan.accepted) {
        try {
          const fingerprint = await bridge.fingerprint(path);
          const decoded = await decodePhoto(path, await bridge.readFile(path), projectRef.current.photos.length + plan.accepted.length);
          const id = crypto.randomUUID();
          setEntry(id, { status: 'ready', photo: decoded });
          added.push({ id, path, fingerprint, width: decoded.width, height: decoded.height, takenAt: decoded.takenAt });
        } catch (err) {
          skipped.push(err instanceof PhotoDecodeError ? `Skipped ${err.message}.` : `Skipped ${fileName(path)}: ${messageOf(err)}.`);
        }
      }
      setBusy(null);
      if (added.length) {
        update((p) => ({ ...p, photos: [...p.photos, ...added] }));
        void flush(); // now: making the first video can keep a slow computer busy for a while
      }
      const notes: string[] = [];
      notes.push(`Added ${added.length} photo${added.length === 1 ? '' : 's'}.`);
      for (const u of plan.unsupported) notes.push(`Skipped ${fileName(u)}: only JPEG, PNG and HEIC photos can be used.`);
      notes.push(...skipped);
      if (plan.overLimit) notes.push(`${plan.overLimit} photo${plan.overLimit === 1 ? ' was' : 's were'} not added: the limit is ${MAX_PHOTOS} photos per project.`);
      if (plan.duplicates.length) notes.push(`${plan.duplicates.length} photo${plan.duplicates.length === 1 ? ' is' : 's are'} already in the project.`);
      if (ignored) notes.push(`Ignored ${ignored} file${ignored === 1 ? '' : 's'} in the folder that ${ignored === 1 ? 'is not a photo' : 'are not photos'}.`);
      setPhotoMessages(notes);
    },
    [flush, setEntry, update],
  );

  // Projects made before photo dates were read get them once their photos are loaded.
  useEffect(() => {
    const entries = project.photos.map((p) => photos.get(p.id));
    if (entries.some((e) => !e || e.status === 'loading')) return;
    const taken = new Map<string, number>();
    project.photos.forEach((p, i) => {
      const e = entries[i]!;
      if (e.status === 'ready' && e.photo.takenAt !== undefined && e.photo.takenAt !== p.takenAt) taken.set(p.id, e.photo.takenAt);
    });
    if (taken.size) update((p) => ({ ...p, photos: p.photos.map((x) => (taken.has(x.id) ? { ...x, takenAt: taken.get(x.id) } : x)) }));
  }, [photos, project.photos, update]);

  const removePhotos = (ids: string[]) => {
    const gone = new Set(ids);
    update((p) => ({
      ...p,
      photos: p.photos.filter((x) => !gone.has(x.id)),
      pinnedFirst: p.pinnedFirst && gone.has(p.pinnedFirst) ? undefined : p.pinnedFirst,
      pinnedLast: p.pinnedLast && gone.has(p.pinnedLast) ? undefined : p.pinnedLast,
    }));
    setPhotos((m) => {
      const n = new Map(m);
      ids.forEach((id) => n.delete(id));
      return n;
    });
  };

  const missing = project.photos.filter((p) => photos.get(p.id)?.status === 'missing');

  const relink = async () => {
    const wanted = missing.map((p) => ({ id: p.id, fingerprint: p.fingerprint }));
    const musicMissing = music.status === 'missing' && project.music;
    if (musicMissing && project.music) wanted.push({ id: '__music__', fingerprint: project.music.fingerprint });
    const r = await bridge.relink(wanted);
    if (!r) return;
    const found = r.found;
    const count = Object.keys(found).filter((k) => k !== '__music__').length;
    update((p) => ({
      ...p,
      photos: p.photos.map((x) => (found[x.id] ? { ...x, path: found[x.id]! } : x)),
      music: p.music && found.__music__ ? { ...p.music, path: found.__music__ } : p.music,
    }));
    for (const p of missing) if (found[p.id]) void loadPhoto({ ...p, path: found[p.id]! });
    if (found.__music__) void reloadMusic(found.__music__);
    setPhotoMessages([`Found ${count} of ${missing.length} missing photos${r.folder ? ` in ${r.folder}` : ''}.`]);
  };

  const addMusic = async () => {
    const path = await bridge.pickMusic();
    if (!path) return;
    setMusicMessage(null);
    if (!isAudioPath(path)) {
      setMusicMessage(new MusicDecodeError(fileName(path)).message);
      return;
    }
    const previous = music;
    try {
      await loadMusic(path, false);
    } catch (err) {
      setMusic(previous);
      setMusicMessage(err instanceof MusicDecodeError ? err.message : `${fileName(path)} could not be read: ${messageOf(err)}`);
    }
  };

  const removeMusic = () => {
    musicLoad.current++;
    update((p) => ({ ...p, music: undefined }));
    setMusic({ status: 'none' });
    setMusicMessage(null);
  };

  useTemplateVersion();
  const template = templateById(project.templateId);
  // Templates with code of their own start lighter on a phone (specs/template-packages: Import).
  const quality = bridge.host.smallDevice && importedTemplate(project.templateId)?.pkg.code ? 'low' : QUALITY;
  const analysis = project.music ? cachedAnalysis(project) : undefined;
  const blocker = generationBlocker(project.photos.length);
  const settings = template && project.templateSettings?.[template.id];
  const [fits, reacts] = [fitsMusic(project), reactsToMusic(project)];
  const needsAnalysis = (fits || reacts) && !analysis;
  const planResult = useMemo(() => {
    if (!template || blocker || needsAnalysis) return undefined;
    return generatePlan(template, planInputsFor(project, analysis, quality), settings);
    // The plan depends only on these parts of the project.
  }, [
    template,
    quality,
    settings,
    blocker,
    analysis,
    project.photoOrder,
    project.photos,
    project.roll,
    project.aspect,
    project.length,
    project.holdSeconds,
    project.pinnedFirst,
    project.pinnedLast,
    project.allowShortHolds,
    fits,
    reacts,
    project.musicFade,
    project.reaction,
    project.slides?.opening?.on,
    project.slides?.closing?.on,
  ]);

  // Drawn once the user pauses typing or dragging: a new picture restarts the preview.
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => void slidePictures(project.slides, project.aspect).then((m) => !left && setSlides(m)), 250);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [project.slides, project.aspect]);

  // The same map as before unless one of the project's images changed: a new map restarts the preview.
  const imagesRef = useRef<ReadonlyMap<string, PhotoImage>>(new Map());
  const images = useMemo(() => {
    const m = new Map<string, PhotoImage>();
    for (const { id } of project.photos) {
      const e = photos.get(id);
      if (e?.status === 'ready') m.set(id, e.photo.image);
    }
    for (const kind of SLIDE_KINDS) {
      // A slide just switched on shows its background until its text is drawn.
      const slide = project.slides?.[kind];
      if (slide?.on) m.set(SLIDE_IDS[kind], slides.get(SLIDE_IDS[kind]) ?? plainSlide(slide.background));
    }
    const old = imagesRef.current;
    if (m.size === old.size && [...m].every(([id, image]) => old.get(id) === image)) return old;
    return (imagesRef.current = m);
  }, [photos, project.photos, slides, project.slides?.opening?.on, project.slides?.closing?.on]);

  // A video made now would show blank tiles or have no sound: wait, or say what to fix.
  const exportBlocker = (() => {
    const count = (s: PhotoEntry['status']) => project.photos.filter((p) => (photos.get(p.id)?.status ?? 'loading') === s).length;
    const n = (k: number) => `${k} photo${k === 1 ? '' : 's'}`;
    if (count('missing')) return `${n(count('missing'))} can't be found. Locate or remove them before exporting.`;
    if (count('error')) return `${n(count('error'))} can't be read. Remove them before exporting.`;
    if (count('loading')) return 'Loading photos…';
    if (project.music && music.status === 'missing') return `${music.name} can't be found. Locate, replace or remove it before exporting.`;
    if (project.music && music.status === 'error') return `${music.name} can't be read. Replace or remove it before exporting.`;
    if (project.music && music.status !== 'ready') return 'Loading the music…';
    return null;
  })();

  /** Changes the video and shows it. */
  const change = (fn: (p: Project) => Project) => {
    setShowing('video');
    update(fn);
  };
  const leave = (then: () => void) => void flush().then(then);

  return (
    <Shell
      current="studio"
      locked={exporting}
      onProjects={() => leave(onClose)}
      onNew={() => leave(onNew)}
      title={<input className="title" aria-label="Project name" value={project.name} maxLength={120} onChange={(e) => update((p) => ({ ...p, name: e.target.value || 'Untitled' }))} />}
    >
      <main className="studio">
        <PreviewExportScreen
          project={project}
          template={template}
          adding={busy !== null}
          showing={showing}
          onShow={setShowing}
          update={update}
          planResult={planResult}
          blocker={blocker ?? (!template ? 'This project’s template is not on this device. Add it, or choose another.' : needsAnalysis ? 'Analysing the music…' : null)}
          exportBlocker={exportBlocker}
          onExporting={setExporting}
          images={images}
          peek={peek}
          music={music.status === 'ready' ? music.loaded : undefined}
          onGoTo={goToStep}
        />
        <aside className="card steps" aria-label="Make your video">
          <PhotosPanel
            project={project}
            photos={photos}
            messages={photoMessages}
            missing={missing}
            busy={busy}
            locked={exporting}
            onAddFiles={async () => {
              const paths = await bridge.pickPhotos();
              if (paths.length) await addPhotos(paths);
            }}
            onAddFolder={async () => {
              const r = await bridge.pickPhotoFolder();
              if (r) await addPhotos(r.photos, r.ignored);
            }}
            onRemove={removePhotos}
            onPin={(which, id) => change((p) => ({ ...p, [which]: p[which] === id ? undefined : id }))}
            onRelink={() => void relink()}
            onOrder={(photoOrder) => change((p) => ({ ...p, photoOrder }))}
          />
          <TemplatePanel
            project={project}
            locked={exporting}
            onSelect={(t) => {
              if (t.id !== project.templateId) {
                const entry = importedTemplate(t.id);
                const from = entry && { name: entry.pkg.manifest.name, author: entry.pkg.manifest.author.name };
                update((p) => ({ ...p, templateId: t.id, templateVersion: t.version, templateHash: entry?.hash || undefined, templateFrom: from || undefined }));
              }
              setShowing('template');
            }}
            onSettings={(t, values) =>
              update((p) => {
                const templateSettings = { ...p.templateSettings };
                if (values) templateSettings[t.id] = { ...values };
                else delete templateSettings[t.id];
                return { ...p, templateSettings };
              })
            }
            onSounds={(templateSounds) => update((p) => ({ ...p, templateSounds }))}
          />
          <SlidesPanel
            project={project}
            locked={exporting}
            onChange={(kind, slide) => {
              change((p) => ({ ...p, slides: { ...p.slides, [kind]: slide } }));
              setPeek(slide.on ? { kind } : null);
            }}
          />
          <PacePanel
            project={project}
            music={music}
            musicMessage={musicMessage}
            analysis={analysis}
            plan={planResult?.ok ? planResult.plan : undefined}
            locked={exporting}
            onAddMusic={() => void addMusic()}
            onRemoveMusic={removeMusic}
            onRelinkMusic={() => void relink()}
            onHold={(holdSeconds) => change((p) => ({ ...p, holdSeconds, allowShortHolds: false }))}
            onFade={(musicFade) => change((p) => ({ ...p, musicFade }))}
            onFit={(fitMusic) => change((p) => ({ ...p, fitMusic, allowShortHolds: false }))}
            onReactive={(audioReactive) => change((p) => ({ ...p, audioReactive, fitMusic: fitsMusic(p) }))}
            onReaction={(reaction) => change((p) => ({ ...p, reaction }))}
            onLength={(length) => change((p) => ({ ...p, length }))}
          />
        </aside>
      </main>
    </Shell>
  );
}
