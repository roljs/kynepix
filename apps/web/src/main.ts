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
  navigator.serviceWorker
    .register('./sw.js')
    .then(offerUpdates)
    .catch((err: unknown) => console.warn('Offline use is not available:', err));
}

/**
 * A new version is downloaded in the background, and used once every page of
 * the old one is closed. A phone rarely closes them, so the app says when a
 * new version is ready and switches to it when asked (specs/web-app: Updates).
 */
function offerUpdates(registration: ServiceWorkerRegistration) {
  const offer = (worker: ServiceWorker) => {
    if (!navigator.serviceWorker.controller || document.getElementById('update-ready')) return;
    const bar = document.createElement('div');
    bar.id = 'update-ready';
    bar.setAttribute('role', 'status');
    bar.style.cssText =
      'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:1000;display:flex;gap:12px;align-items:center;max-width:calc(100vw - 32px);padding:10px 12px 10px 16px;border-radius:12px;background:#1d2733;color:#eef3f8;box-shadow:0 6px 24px rgba(0,0,0,.4);font:15px/1.4 system-ui,sans-serif';
    const text = document.createElement('span');
    text.textContent = 'A new version of Kynepix is ready.';
    const use = document.createElement('button');
    use.textContent = 'Use it now';
    use.style.cssText = 'border:0;border-radius:8px;padding:6px 12px;background:#7ee0b4;color:#0b1410;font:inherit;font-weight:600;cursor:pointer';
    const later = document.createElement('button');
    later.textContent = 'Later';
    later.style.cssText = 'border:0;background:none;color:inherit;font:inherit;cursor:pointer;opacity:.75';
    use.onclick = () => {
      // Projects are saved as they change; the new version takes over and the page opens again.
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      worker.postMessage('use-new-version');
      use.disabled = true;
    };
    later.onclick = () => bar.remove();
    bar.append(text, use, later);
    document.body.append(bar);
  };
  if (registration.waiting) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => worker.state === 'installed' && offer(worker));
  });
  // Look for a new version whenever the app comes back to the screen.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void registration.update().catch(() => undefined);
  });
}
