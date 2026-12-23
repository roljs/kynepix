import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bridge } from './lib/bridge';
import { loadImported } from './lib/templates';
import './fonts.css';
import './styles.css';

/** Shows the studio. The host app has put its bridge at `window.kynepix` before this module is loaded. */
export function startStudio(element: HTMLElement) {
  // Imported templates first, so a project that uses one opens with it.
  void loadImported(bridge)
    .catch((err: unknown) => console.error('Imported templates could not be loaded:', err))
    .finally(() => render(element));
}

function render(element: HTMLElement) {
  createRoot(element).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
