import { createWebBridge, UnsupportedBrowserError } from './bridge';

const root = document.getElementById('root')!;

try {
  window.kynepix = await createWebBridge();
  // Loaded afterwards: the studio expects its bridge to be there.
  const { startStudio } = await import('@kynepix/studio');
  startStudio(root);
} catch (err) {
  const p = document.createElement('p');
  p.setAttribute('role', 'alert');
  p.dataset.testid = 'unsupported';
  p.style.cssText = 'max-width: 34em; margin: 20vh auto; padding: 0 24px; font: 17px/1.5 system-ui, sans-serif';
  p.textContent = err instanceof UnsupportedBrowserError ? err.message : `Kynepix could not start: ${err instanceof Error ? err.message : String(err)}`;
  root.replaceChildren(p);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Without it the app still works, but only with a connection.
  navigator.serviceWorker.register('./sw.js').catch((err: unknown) => console.warn('Offline use is not available:', err));
}
