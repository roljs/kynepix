// An open project: its photos, template and music, preview and export.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cachedAnalysis, generatePlan, planInputsFor, type Project, type ProjectPhoto } from '@kynepix/core';
import type { PhotoImage } from '@kynepix/renderer-three';
import { fileName, generationBlocker, isAudioPath, planAdditions } from '../../shared/importRules';
import { bridge, messageOf } from '../lib/bridge';
import { analyse, decodeMusic, MusicDecodeError, type LoadedMusic } from '../lib/music';
import { decodePhoto, PhotoDecodeError, projectThumbnail, type DecodedPhoto } from '../lib/photos';
import { useAutosavedProject } from '../lib/session';
import { templateById } from '../lib/templates';
import { PhotosScreen } from './PhotosScreen';
import { PreviewExportScreen } from './PreviewExportScreen';
import { TemplateMusicScreen } from './TemplateMusicScreen';

export type PhotoEntry = { status: 'loading' } | { status: 'ready'; photo: DecodedPhoto } | { status: 'missing' } | { status: 'error'; message: string };

export type MusicState =
  | { status: 'none' }
  | { status: 'loading'; name: string }
  | { status: 'analysing'; name: string; loaded: LoadedMusic }
  | { status: 'ready'; name: string; loaded: LoadedMusic }
  | { status: 'missing'; name: string };

type Tab = 'photos' | 'template' | 'preview';

interface Props {
  initial: Project;
  onClose: () => void;
}

export function Editor({ initial, onClose }: Props) {
  const { project, update, flush } = useAutosavedProject(initial);
  const [tab, setTab] = useState<Tab>(initial.photos.length >= 5 ? 'preview' : 'photos');
  const [photos, setPhotos] = useState<ReadonlyMap<string, PhotoEntry>>(new Map());
  const [music, setMusic] = useState<MusicState>({ status: 'none' });
  const [photoMessages, setPhotoMessages] = useState<string[]>([]);
  const [musicMessage, setMusicMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

  const setEntry = useCallback((id: string, entry: PhotoEntry) => setPhotos((m) => new Map(m).set(id, entry)), []);

  const loadPhoto = useCallback(
    async (p: ProjectPhoto) => {
      setEntry(p.id, { status: 'loading' });
      try {
        setEntry(p.id, { status: 'ready', photo: await decodePhoto(p.path, await bridge.readFile(p.path)) });
      } catch (err) {
        setEntry(p.id, { status: 'error', message: err instanceof PhotoDecodeError ? err.message : `${fileName(p.path)}: ${messageOf(err)}` });
      }
    },
    [setEntry],
  );

  const loadMusic = useCallback(
    async (path: string, reuseAnalysis: boolean) => {
      const name = fileName(path);
      setMusic({ status: 'loading', name });
      const loaded = await decodeMusic(path, await bridge.readFile(path));
      const fingerprint = await bridge.fingerprint(path);
      const current = projectRef.current;
      const same = current.music?.path === path && JSON.stringify(current.music.fingerprint) === JSON.stringify(fingerprint);
      if (reuseAnalysis && same && cachedAnalysis(current)) {
        // specs/music-sync: Analysis reused.
        setMusic({ status: 'ready', name, loaded });
        return;
      }
      setMusic({ status: 'analysing', name, loaded });
      const analysis = await analyse(loaded.buffer);
      update((p) => ({ ...p, music: { path, fingerprint, analysis } }));
      setMusic({ status: 'ready', name, loaded });
    },
    [update],
  );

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
        if (!musicThere) setMusic({ status: 'missing', name: fileName(p.music.path) });
        else void loadMusic(p.music.path, true).catch((e: unknown) => setMusicMessage(messageOf(e)));
      }
      const workers = Array.from({ length: 4 }, async () => {
        for (let x = queue.shift(); x && !cancelled; x = queue.shift()) await loadPhoto(x);
      });
      await Promise.all(workers);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadMusic, loadPhoto, setEntry]);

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
          const decoded = await decodePhoto(path, await bridge.readFile(path));
          const id = crypto.randomUUID();
          setEntry(id, { status: 'ready', photo: decoded });
          added.push({ id, path, fingerprint, width: decoded.width, height: decoded.height });
        } catch (err) {
          skipped.push(err instanceof PhotoDecodeError ? `Skipped ${err.message}.` : `Skipped ${fileName(path)}: ${messageOf(err)}.`);
        }
      }
      setBusy(null);
      if (added.length) update((p) => ({ ...p, photos: [...p.photos, ...added] }));
      const notes: string[] = [];
      notes.push(`Added ${added.length} photo${added.length === 1 ? '' : 's'}.`);
      for (const u of plan.unsupported) notes.push(`Skipped ${fileName(u)}: only JPEG, PNG and HEIC photos can be used.`);
      notes.push(...skipped);
      if (plan.overLimit) notes.push(`${plan.overLimit} photo${plan.overLimit === 1 ? ' was' : 's were'} not added: the limit is 100 photos per project.`);
      if (plan.duplicates.length) notes.push(`${plan.duplicates.length} photo${plan.duplicates.length === 1 ? ' is' : 's are'} already in the project.`);
      if (ignored) notes.push(`Ignored ${ignored} file${ignored === 1 ? '' : 's'} in the folder that ${ignored === 1 ? 'is not a photo' : 'are not photos'}.`);
      setPhotoMessages(notes);
    },
    [setEntry, update],
  );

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
    if (found.__music__) void loadMusic(found.__music__, true);
    setPhotoMessages([`Found ${count} of ${missing.length} missing photos in ${r.folder}.`]);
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
    update((p) => ({ ...p, music: undefined }));
    setMusic({ status: 'none' });
    setMusicMessage(null);
  };

  const template = templateById(project.templateId);
  const analysis = project.music ? cachedAnalysis(project) : undefined;
  const blocker = generationBlocker(project.photos.length);
  const planResult = useMemo(() => {
    if (!template || blocker || (project.music && !analysis)) return undefined;
    return generatePlan(template, planInputsFor(project, analysis));
    // The plan depends only on these parts of the project.
  }, [template, blocker, analysis, project.photos, project.roll, project.aspect, project.length, project.pinnedFirst, project.pinnedLast, project.allowShortHolds, project.music]);

  const images = useMemo(() => {
    const m = new Map<string, PhotoImage>();
    for (const [id, e] of photos) if (e.status === 'ready') m.set(id, e.photo.image);
    return m;
  }, [photos]);

  return (
    <main className="editor">
      <header className="bar">
        <button
          onClick={() => {
            void flush().then(onClose);
          }}
        >
          ← Projects
        </button>
        <input className="title" aria-label="Project name" value={project.name} maxLength={120} onChange={(e) => update((p) => ({ ...p, name: e.target.value || 'Untitled' }))} />
        <nav className="tabs" role="tablist">
          {(
            [
              ['photos', `Photos (${project.photos.length})`],
              ['template', 'Template & Music'],
              ['preview', 'Preview & Export'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      {busy && (
        <p className="message" role="status">
          {busy}
        </p>
      )}
      {tab === 'photos' && (
        <PhotosScreen
          project={project}
          photos={photos}
          messages={photoMessages}
          missing={missing}
          onAddFiles={async () => {
            const paths = await bridge.pickPhotos();
            if (paths.length) await addPhotos(paths);
          }}
          onAddFolder={async () => {
            const r = await bridge.pickPhotoFolder();
            if (r) await addPhotos(r.photos, r.ignored);
          }}
          onRemove={removePhotos}
          onPin={(which, id) => update((p) => ({ ...p, [which]: p[which] === id ? undefined : id }))}
          onRelink={() => void relink()}
        />
      )}
      {tab === 'template' && (
        <TemplateMusicScreen
          project={project}
          music={music}
          musicMessage={musicMessage}
          analysis={analysis}
          planDuration={planResult?.ok ? planResult.plan.duration : undefined}
          onTemplate={(t) => update((p) => ({ ...p, templateId: t.id, templateVersion: t.version }))}
          onAddMusic={() => void addMusic()}
          onRemoveMusic={removeMusic}
          onRelinkMusic={() => void relink()}
          onLength={(length) => update((p) => ({ ...p, length }))}
        />
      )}
      {tab === 'preview' && (
        <PreviewExportScreen
          project={project}
          update={update}
          planResult={planResult}
          blocker={blocker ?? (!template ? 'Choose a template.' : project.music && !analysis ? 'Analysing the music…' : null)}
          images={images}
          music={music.status === 'ready' ? music.loaded : undefined}
          onGoTo={setTab}
        />
      )}
    </main>
  );
}
