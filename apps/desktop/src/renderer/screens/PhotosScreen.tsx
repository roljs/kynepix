import type { Project, ProjectPhoto } from '@kynepix/core';
import { fileName, generationBlocker, MAX_PHOTOS } from '../../shared/importRules';
import type { PhotoEntry } from './Editor';

interface Props {
  project: Project;
  photos: ReadonlyMap<string, PhotoEntry>;
  messages: string[];
  missing: ProjectPhoto[];
  onAddFiles: () => Promise<void>;
  onAddFolder: () => Promise<void>;
  onRemove: (ids: string[]) => void;
  onPin: (which: 'pinnedFirst' | 'pinnedLast', id: string) => void;
  onRelink: () => void;
}

export function PhotosScreen({ project, photos, messages, missing, onAddFiles, onAddFolder, onRemove, onPin, onRelink }: Props) {
  const blocker = generationBlocker(project.photos.length);
  const full = project.photos.length >= MAX_PHOTOS;
  return (
    <section className="screen photos-screen" aria-label="Photos">
      <div className="toolbar">
        <button className="primary" disabled={full} onClick={() => void onAddFiles()}>
          Add photos…
        </button>
        <button disabled={full} onClick={() => void onAddFolder()}>
          Add a folder…
        </button>
        <span className="count" data-testid="photo-count">
          {project.photos.length} photos
        </span>
        <span className="hint">JPEG, PNG or HEIC · 5 to {MAX_PHOTOS} photos · your originals are never changed</span>
      </div>
      {blocker && (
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
            {missing.length} photo{missing.length === 1 ? ' is' : 's are'} missing from {missing.length === 1 ? 'its' : 'their'} original place:
          </p>
          <ul>
            {missing.map((p) => (
              <li key={p.id}>{fileName(p.path)}</li>
            ))}
          </ul>
          <button className="primary" onClick={onRelink}>
            Locate folder…
          </button>
          <button onClick={() => onRemove(missing.map((p) => p.id))}>Remove missing photos</button>
        </div>
      )}
      <ul className="photo-grid" aria-label="Photos in this project">
        {project.photos.map((p) => {
          const e = photos.get(p.id);
          return (
            <li key={p.id} className={`photo ${e?.status ?? 'loading'}`} data-width={p.width} data-height={p.height} data-name={fileName(p.path)}>
              {e?.status === 'ready' ? <img src={e.photo.thumbUrl} alt={fileName(p.path)} /> : <span className="placeholder">{e?.status === 'missing' ? 'Missing' : e?.status === 'error' ? 'Unreadable' : '…'}</span>}
              <div className="photo-actions">
                <button title="Show this photo first" aria-pressed={project.pinnedFirst === p.id} onClick={() => onPin('pinnedFirst', p.id)}>
                  First
                </button>
                <button title="Show this photo last" aria-pressed={project.pinnedLast === p.id} onClick={() => onPin('pinnedLast', p.id)}>
                  Last
                </button>
                <button title="Remove from the project" aria-label={`Remove ${fileName(p.path)}`} onClick={() => onRemove([p.id])}>
                  ✕
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
