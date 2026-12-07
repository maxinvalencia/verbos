// Собирает native/www — веб-часть магазинной сборки (Capacitor): те же файлы, что у PWA, без сборки.
// Копируется только то, что загружает приложение: index.html, manifest, css, js, icons.
// Не копируются sw.js (в магазинной сборке service worker не регистрируется), data-src, tests, tools.
// В index.html точка входа js/app.js заменяется на js/native/boot.js: он до запуска приложения
// возвращает прогресс из нативной копии, если WebView потерял localStorage (js/native/mirror.js).
// Запуск: node tools/build-native.mjs (или npm run build:web в native/)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(ROOT, 'native', 'www');
// Что входит в сборку (пути от корня); каталоги копируются целиком
export const ENTRIES = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons'];
export const WEB_ENTRY = '<script type="module" src="js/app.js"></script>';
export const NATIVE_ENTRY = '<script type="module" src="js/native/boot.js"></script>';

/** index.html магазинной сборки: другая точка входа. Ошибка, если в index.html её не нашлось. */
export function nativeIndex(html) {
  if (!html.includes(WEB_ENTRY)) throw new Error(`index.html: ${WEB_ENTRY} not found`);
  return html.replace(WEB_ENTRY, NATIVE_ENTRY);
}

export function buildNative(out = OUT) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const e of ENTRIES) {
    const src = join(ROOT, e);
    if (!existsSync(src)) throw new Error(`${e} not found`);
    if (e === 'index.html') writeFileSync(join(out, e), nativeIndex(readFileSync(src, 'utf8')));
    else cpSync(src, join(out, e), { recursive: true, filter: (f) => !/(^|\/)\.DS_Store$/.test(f) });
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = buildNative();
  console.log(`native web assets → ${relative(ROOT, out)}`);
}
