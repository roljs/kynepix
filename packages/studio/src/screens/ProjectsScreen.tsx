import { useEffect, useRef, useState } from 'react';
import type { ProjectSummary } from '../bridge';
import { Icon } from '../components/icons';
import { Shell } from '../components/Shell';
import { bridge, messageOf } from '../lib/bridge';
import { formatDate } from '../lib/format';

interface Props {
  /** A project could not be opened or created. */
  error: string | null;
  onOpen: (id: string) => void;
  onCreate: () => void;
}

/** The project list (specs/project-storage: Project list). No account is needed for anything here. */
export function ProjectsScreen({ error: openError, onOpen, onCreate }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Lists can arrive out of order: an older one must not bring back a deleted project.
  const asked = useRef(0);
  const refresh = () => {
    const turn = ++asked.current;
    return bridge.projects
      .list()
      .then((list) => turn === asked.current && setProjects(list))
      .catch((e: unknown) => setError(messageOf(e)));
  };
  useEffect(() => void refresh(), []);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
    await refresh();
  };

  return (
    <Shell current="projects" onNew={onCreate}>
      <main className="page projects">
        <header className="page-head">
          <div>
            <p className="eyebrow">Photo studio</p>
            <h2 className="page-title">My projects</h2>
          </div>
        </header>
        {(error ?? openError) && <p className="message error">{error ?? openError}</p>}
        {projects?.length === 0 && (
          <section className="empty">
            <h3>Make your first video</h3>
            <p>Choose some photos, pick a template and Kynepix flies a camera through them. Everything stays on this {bridge.host.kind === 'web' ? 'device' : 'computer'}.</p>
            <button className="primary" onClick={onCreate}>
              <Icon name="plus" /> Start a project
            </button>
          </section>
        )}
        <ul className="project-list" aria-label="Projects">
          {projects?.map((p) => (
            <li key={p.id} className="project-card" data-project-id={p.id}>
              <button className="thumb" onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
                {p.thumbnail ? <img src={p.thumbnail} alt="" /> : <span className="no-thumb">No photos yet</span>}
              </button>
              {renaming?.id === p.id ? (
                <form
                  className="rename"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = renaming.name.trim();
                    setRenaming(null);
                    if (name) void act(() => bridge.projects.rename(p.id, name));
                  }}
                >
                  <input aria-label="Project name" autoFocus value={renaming.name} maxLength={120} onChange={(e) => setRenaming({ id: p.id, name: e.target.value })} />
                  <button type="submit">Save</button>
                </form>
              ) : (
                <h3 className="project-name">{p.name}</h3>
              )}
              <p className="meta">
                {p.photoCount} photos · changed {formatDate(p.updatedAt)}
              </p>
              {confirmDelete === p.id ? (
                <div className="confirm" role="alert">
                  <p>Delete “{p.name}”? {bridge.host.kind === 'web' ? 'Your own photos and music files are not touched.' : 'Its photos and music stay where they are.'}</p>
                  <button className="danger" onClick={() => void act(() => bridge.projects.remove(p.id)).then(() => setConfirmDelete((open) => (open === p.id ? null : open)))}>
                    Delete project
                  </button>
                  <button onClick={() => setConfirmDelete(null)}>Keep</button>
                </div>
              ) : (
                <div className="actions">
                  <button onClick={() => onOpen(p.id)}>Open</button>
                  <button onClick={() => setRenaming({ id: p.id, name: p.name })}>Rename</button>
                  <button onClick={() => void act(() => bridge.projects.duplicate(p.id))}>Duplicate</button>
                  <button onClick={() => setConfirmDelete(p.id)}>Delete</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </main>
    </Shell>
  );
}
