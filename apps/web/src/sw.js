// Keeps the app's own files for offline use (specs/web-app: Works offline).
// The build fills in the version and the files. A new version is used once
// every open page of the old one is closed.
const CACHE = `kynepix-${__VERSION__}`;
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  // 'reload': never store a copy the browser kept from an earlier version.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

// The page asks for the new version to take over now, rather than once every old page is closed.
self.addEventListener('message', (e) => {
  if (e.data === 'use-new-version') void self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('kynepix-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // The AI kit is for reading as it is on the server, never the app.
  if (/\/(kit\/|kit$|llms\.txt$)/.test(new URL(request.url).pathname)) return;
  const key = request.mode === 'navigate' ? './' : request;
  e.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(key, { ignoreSearch: true, ignoreVary: true }))
      .then((hit) => hit ?? fetch(request)),
  );
});
