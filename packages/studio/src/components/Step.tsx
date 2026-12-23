// A section of the panel beside the preview. Its heading opens and closes it,
// and the device remembers which ones are closed (specs/studio-interface: Sections that close).
import { useSyncExternalStore, type ReactNode } from 'react';
import { Icon } from './icons';

const KEY = 'kynepix.closedSections';

function read(): ReadonlySet<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set(); // no storage: everything starts open
  }
}

let closed = read();
const listeners = new Set<() => void>();

function setOpen(id: string, open: boolean) {
  if (closed.has(id) !== open) return;
  const next = new Set(closed);
  if (open) next.delete(id);
  else next.add(id);
  closed = next;
  try {
    localStorage.setItem(KEY, JSON.stringify([...closed]));
  } catch {
    // Not remembered, then.
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Opens a section and scrolls to it. */
export function goToStep(id: string) {
  setOpen(id, true);
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }));
}

interface Props {
  id: string;
  /** Spoken name of the section. */
  name: string;
  number: string;
  title: string;
  /** Beside the heading. */
  aside?: ReactNode;
  /** Beside the heading while the section is closed: what is chosen in it. */
  summary?: ReactNode;
  children: ReactNode;
}

export function Step({ id, name, number, title, aside, summary, children }: Props) {
  const open = !useSyncExternalStore(subscribe, () => closed).has(id);
  return (
    <section className="step" aria-label={name} id={id}>
      <header className="step-head">
        <h2 className="eyebrow">
          <button className="step-toggle" aria-expanded={open} aria-controls={`${id}-content`} onClick={() => setOpen(id, !open)}>
            <Icon name="chevron" size={14} />
            <span>
              <b>{number}</b> {title}
            </span>
          </button>
        </h2>
        {open ? aside : summary !== undefined && <span className="hint step-summary">{summary}</span>}
      </header>
      <div className="step-content" id={`${id}-content`} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
