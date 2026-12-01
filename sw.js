// Service worker: офлайн-кэш. При изменении файлов увеличьте VERSION.
const VERSION = 'v1.2.0';
const CACHE = 'verbos-' + VERSION;
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/router.js',
  'js/store.js',
  'js/fsrs.js',
  'js/check.js',
  'js/speech.js',
  'js/scheduler.js',
  'js/theme.js',
  'js/engine/conjugate.js',
  'js/data/verbs.js',
  'js/data/tenses.js',
  'js/data/examples.js',
  'js/ui/dom.js',
  'js/ui/common.js',
  'js/ui/session.js',
  'js/ui/today.js',
  'js/ui/verbs.js',
  'js/ui/tenses.js',
  'js/ui/practice.js',
  'js/ui/more.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('verbos-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

// Сначала кэш, затем сеть (всё приложение статическое и версионируется целиком)
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()));
    }),
  );
});
