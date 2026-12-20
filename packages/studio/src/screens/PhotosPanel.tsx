import { useState } from 'react';
import type { PhotoOrder, Project, ProjectPhoto } from '@kynepix/core';
import { fileName, generationBlocker, MAX_PHOTOS, MIN_PHOTOS } from '../importRules';
import { Icon } from '../components/icons';
import { bridge } from '../lib/bridge';
import type { PhotoEntry } from './Editor';

interface Props {
  project: Project;
  photos: ReadonlyMap<string, PhotoEntry>;
  messages: string[];
  missing: ProjectPhoto[];
  /** What is being added right now. */
  busy: string | null;
  locked: boolean;
  onAddFiles: () => Promise<void>;
  onAddFolder: () => Promise<void>;
  onRemove: (ids: string[]) => void;
  onPin: (which: 'pinnedFirst' | 'pinnedLast', id: string) => void;
  onRelink: () => void;
  onOrder: (order: ChosenOrder) => void;
}

export type ChosenOrder = Exclude<PhotoOrder, 'sequence'>;

export function PhotosPanel({ project, photos, messages, missing, busy, locked, onAddFiles, onAddFolder, onRemove, onPin, onRelink, onOrder }: Props) {
  /** The photo whose buttons are shown by a tap. */
  const [tapped, setTapped] = useState<string | null>(null);
  const undated = project.photoOrder === 'date-taken' && !busy ? project.photos.filter((p) => p.takenAt === undefined && photos.get(p.id)?.status === 'ready').length : 0;
  const blocker = generationBlocker(project.photos.length);
  const cannotAdd = locked || !!busy || project.photos.length >= MAX_PHOTOS;
  return (
    <section className="step" aria-label="Photos" id="photos">
      <header className="step-head">
        <h2 className="eyebrow">
          <b>01</b> Your photos
        </h2>
        <span className="count" data-testid="photo-count">
          {project.photos.length} photos
        </span>
      </header>
      <div className="add-row">
        <button className="add" disabled={cannotAdd} onClick={() => void onAddFiles()}>
          <Icon name="plus" /> Add photos…
        </button>
        {bridge.host.folders && (
          <button disabled={cannotAdd} onClick={() => void onAddFolder()}>
            <Icon name="folder" /> Add a folder…
          </button>
        )}
      </div>
      <p className="hint">
        JPEG, PNG or HEIC, {MIN_PHOTOS} to {MAX_PHOTOS} photos. Your originals are never changed.
      </p>
      {busy && (
        <p className="message" role="status">
          {busy}
        </p>
      )}
      {blocker && project.photos.length > 0 && (
        <p className="message warn" data-testid="generation-blocker">
          {blocker}
        </p>
      )}
      {messages.length > 0 && (
        <ul className="message import-report" data-testid="import-report">
          {messages.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <div className="message error" data-testid="missing-files" role="alert">
          <p>
            {missing.length} photo{missing.length === 1 ? ' is' : 's are'}{' '}
            {bridge.host.kind === 'web' ? 'no longer in the browser’s storage' : `missing from ${missing.length === 1 ? 'its' : 'their'} original place`}:
          </p>
          <ul>
            {missing.map((p) => (
              <li key={p.id}>{fileName(p.path)}</li>
            ))}
          </ul>
          <div className="toolbar">
            <button className="primary" onClick={onRelink}>
              {bridge.host.folders ? 'Locate folder…' : 'Choose them again…'}
            </button>
            <button onClick={() => onRemove(missing.map((p) => p.id))}>Remove missing photos</button>
          </div>
        </div>
      )}
      {project.photos.length > 0 && (
        <>
          <label className="field">
            <span>Show them</span>
            <select value={project.photoOrder ?? 'shuffle'} disabled={locked} aria-label="Order of the photos" onChange={(e) => onOrder(e.target.value as ChosenOrder)}>
              <option value="shuffle">Shuffled</option>
              <option value="date-taken">By date taken</option>
              <option value="date-modified">By date modified</option>
            </select>
          </label>
          {undated > 0 && (
            <p className="hint" data-testid="undated">
              {undated === project.photos.length
                ? 'None of these photos say when they were taken'
                : `${undated} photo${undated === 1 ? " doesn't" : "s don't"} say when ${undated === 1 ? 'it was' : 'they were'} taken`}
              , so the date {undated === 1 ? 'its file was' : 'their files were'} modified is used.
            </p>
          )}
        </>
      )}
      {project.photos.length > 0 && (
        <ul className="photo-grid" aria-label="Photos in this project">
          {project.photos.map((p) => {
            const e = photos.get(p.id);
            const name = fileName(p.path);
            return (
              <li key={p.id} className={`photo ${e?.status ?? 'loading'}`} title={name} data-width={p.width} data-height={p.height} data-name={name} data-tapped={tapped === p.id} onClick={() => setTapped(tapped === p.id ? null : p.id)}>
                {e?.status === 'ready' ? (
                  <img src={e.photo.thumbUrl} alt={name} />
                ) : (
                  <span className="placeholder">{e?.status === 'missing' ? 'Missing' : e?.status === 'error' ? 'Unreadable' : '…'}</span>
                )}
                {(project.pinnedFirst === p.id || project.pinnedLast === p.id) && <span className="pin">{project.pinnedFirst === p.id ? 'First' : 'Last'}</span>}
                {!locked && (
                  <div className="photo-actions">
                    <button title="Show this photo first" aria-pressed={project.pinnedFirst === p.id} onClick={() => onPin('pinnedFirst', p.id)}>
                      First
                    </button>
                    <button title="Show this photo last" aria-pressed={project.pinnedLast === p.id} onClick={() => onPin('pinnedLast', p.id)}>
                      Last
                    </button>
                    <button title="Remove from the project" aria-label={`Remove ${name}`} onClick={() => onRemove([p.id])}>
                      <Icon name="close" size={12} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
