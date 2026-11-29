// Kin service worker: the app works offline after the first visit.
const VERSION = 'kin-v5';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'data.js', 'manifest.webmanifest',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'assets/coast.webp', 'assets/coast-fg.webp', 'assets/desert.webp', 'assets/desert-fg.webp', 'assets/night.webp', 'assets/night-fg.webp',
  'assets/ridge.webp', 'assets/ridge-fg.webp', 'assets/grain.png', 'assets/avatar-a.webp', 'assets/avatar-b.webp',
  ...['energy', 'steps', 'heart', 'sleep', 'stress', 'im', 'hrv', 'cal', 'vitals', 'activity'].map((n) => `assets/icons/${n}.png`)];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // network first for our own files (so updates show up), cache as fallback; cache first for fonts
  const own = new URL(req.url).origin === location.origin;
  if (own) {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((r) => r || caches.match('index.html'))));
  } else if (/fonts\.(googleapis|gstatic)\.com/.test(req.url)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })));
  }
});
