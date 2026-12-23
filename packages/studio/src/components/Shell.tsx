// The frame around every screen: title bar, sidebar, content
// (specs/studio-interface: Navigation).
import type { ReactNode } from 'react';
import { CORE_VERSION } from '@kynepix/core';
import { Icon } from './icons';
import { Logo } from './Logo';

interface Props {
  current: 'studio' | 'projects';
  /** Shown in the middle of the title bar. */
  title?: ReactNode;
  /** An export is running: stay here. */
  locked?: boolean;
  onProjects?: () => void;
  onNew: () => void;
  children: ReactNode;
}

export function Shell({ current, title, locked, onProjects, onNew, children }: Props) {
  const why = locked ? 'Available when the export is finished' : undefined;
  return (
    <div className="shell">
      <header className="titlebar">
        <h1 className="brand">
          <span className="brand-mark">
            <Logo size={24} />
          </span>
          Kynepix
        </h1>
        <div className="titlebar-title">{title}</div>
        <span className="pill">
          <span className="dot" /> Stays on this device
        </span>
      </header>
      <nav className="sidebar" aria-label="Main">
        {current === 'studio' && (
          <button className="nav-item active" aria-current="page">
            <Icon name="studio" /> Studio
          </button>
        )}
        <button className={`nav-item ${current === 'projects' ? 'active' : ''}`} aria-current={current === 'projects' ? 'page' : undefined} disabled={locked} title={why} onClick={onProjects}>
          <Icon name="folder" /> My projects
        </button>
        <button className="nav-item" disabled={locked} title={why} onClick={onNew}>
          <Icon name="plus" /> New project
        </button>
        <footer className="version" data-testid="core-version">
          Kynepix · Core {CORE_VERSION}
        </footer>
      </nav>
      <div className="content">{children}</div>
    </div>
  );
}
