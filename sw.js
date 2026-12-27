// Keeps the app opening with no signal. Bump CACHE when any file in SHELL changes.
const CACHE = 'rrc-0.2';
const SHELL = ['./', 'index.html', 'css/styles.css', 'js/app.js', 'js/scoring.js', 'js/formats.js', 'js/log.js', 'js/store.js', 'manifest.webmanifest', 'version.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((hit) => hit || fetch(event.request))
  );
});
