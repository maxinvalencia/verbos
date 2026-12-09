// Service worker: офлайн-кэш. При изменении файлов увеличьте VERSION.
const VERSION = 'v1.20.0';
const CACHE = 'verbos-' + VERSION;
// Аватары (эмодзи Noto с fonts.gstatic.com): отдельный кэш, переживает обновления
const MEDIA = 'verbos-media';
const MEDIA_HOST = 'fonts.gstatic.com';
// Общие файлы: всё, кроме данных языка ученика (их список — LANG_FILES)
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/version.js',
  'js/i18n.js',
  'js/typography.js',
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
  'js/streak-goal.js',
  'js/achievements.js',
  'js/weekly.js',
  'js/pro.js',
  'js/move.js',
  'js/theme.js',
  'js/platform.js',
  'js/haptics.js',
  'js/engine/conjugate.js',
  'js/data/verbs.js',
  'js/data/tenses.js',
  'js/data/examples.js',
  'js/data/lang.js',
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
  'js/ui/pro.js',
  'js/ui/reminders.js',
  'js/ui/achievements.js',
  'js/ui/weekly.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

// Данные и словарь одного языка (js/data/lang.js, DATA_FILES). В кэше — только язык, выбранный на устройстве:
// страница сообщает его при запуске и после смены языка (сообщение { lang }), новая версия берёт язык прежней.
// Русский словарь — в FILES: на нём i18n.js берёт недостающие строки.
const LANG_FILES = (code) => [
  `js/locales/${code}.js`,
  ...['verbs', 'tenses', 'examples', 'phrase'].map((f) => `js/data/i18n/${f}.${code}.js`),
];
// Код языка — как в js/data/lang.js: uk, de, pt-BR; js/locales/index.js под него не подходит
const LANG_RE = /\/js\/(?:locales\/|data\/i18n\/\w+\.)([a-z]{2,3}(?:-[A-Z]{2})?)\.js$/;
const SHARED_DICT = '/js/locales/ru.js';
const reload = (f) => new Request(f, { cache: 'reload' });
// Файл данных или словаря другого языка
const otherLang = (url, code) => {
  const l = (url.match(LANG_RE) || [])[1];
  return !!l && l !== code && !url.endsWith(SHARED_DICT);
};

// Языки в кэшах прежней версии. До 1.8 данные языка не делились, и язык был один — русский.
async function previousLangs() {
  const langs = new Set();
  let upgrade = false;
  for (const k of await caches.keys()) {
    if (!k.startsWith('verbos-') || k === MEDIA || k === CACHE) continue;
    upgrade = true;
    for (const r of await (await caches.open(k)).keys()) {
      const l = r.url.includes('/js/data/i18n/') && (r.url.match(LANG_RE) || [])[1];
      if (l) langs.add(l);
    }
  }
  if (upgrade && !langs.size) langs.add('ru');
  return [...langs];
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FILES.map(reload));
    // Без сети приложение должно открыться и после обновления; язык, которого в новой версии нет, обновлению не мешает
    for (const code of await previousLangs()) await c.addAll(LANG_FILES(code).map(reload)).catch(() => {});
  })());
});

// Выбран язык: его файлы — в кэш, файлы других языков — из кэша
async function cacheLang(code) {
  const c = await caches.open(CACHE);
  const have = (await c.keys()).map((r) => r.url);
  const missing = LANG_FILES(code).filter((f) => !have.includes(new URL(f, location.href).href));
  if (missing.length) await c.addAll(missing.map(reload));
  await Promise.all(have.filter((url) => otherLang(url, code)).map((url) => c.delete(url)));
}

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('verbos-') && k !== CACHE && k !== MEDIA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
  else if (typeof e.data?.lang === 'string' && /^[a-z]{2,3}(-[A-Z]{2})?$/.test(e.data.lang)) e.waitUntil(cacheLang(e.data.lang));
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
