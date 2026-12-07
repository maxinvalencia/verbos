// Service worker: офлайн-кэш. При изменении файлов увеличьте VERSION.
const VERSION = 'v1.7.0';
const CACHE = 'verbos-' + VERSION;
// Аватары (эмодзи Noto с fonts.gstatic.com): отдельный кэш, переживает обновления
const MEDIA = 'verbos-media';
const MEDIA_HOST = 'fonts.gstatic.com';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/version.js',
  'js/i18n.js',
  'js/locales/index.js',
  'js/locales/ru.js',
  'js/backup.js',
  'js/recorder.js',
  'js/router.js',
  'js/store.js',
  'js/log.js',
  'js/phrase.js',
  'js/sync.js',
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
  'js/ui/voice.js',
  'js/ui/avatar.js',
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
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('verbos-') && k !== CACHE && k !== MEDIA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

// Сначала кэш, затем сеть (всё приложение статическое и версионируется целиком)
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === 'GET' && url.host === MEDIA_HOST && url.pathname.includes('/notoemoji/')) {
    e.respondWith(media(req));
    return;
  }
  if (req.method !== 'GET' || url.origin !== location.origin) return;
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

// Картинки аватаров: сначала кэш; храним все статичные и 3 последние анимации
async function media(req) {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === 'cors') {
    await cache.put(req, res.clone());
    const anim = (await cache.keys()).filter((r) => r.url.endsWith('.webp'));
    await Promise.all(anim.slice(0, -3).map((r) => cache.delete(r)));
  }
  return res;
}
