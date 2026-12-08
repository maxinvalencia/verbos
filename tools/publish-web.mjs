// Выкладывает веб-версию на сайт студии: копирует файлы приложения в папку public сайта
// (репозиторий Relax-Games-Studio/rgs-website), откуда Cloudflare Pages раздаёт их по адресу
// https://relaxgames.studio/verbos/app/. Сборки нет: те же файлы, что у PWA, плюс sw.js.
// Заголовки для этой папки (CSP с service worker, микрофон) — в site/public/_headers сайта.
//
// Запуск: node tools/publish-web.mjs <папка сайта>   (например ../rgs-website — корень репозитория сайта)
// Потом в репозитории сайта: коммит и push в main (Cloudflare Pages выкладывает main сам).
import { cpSync, mkdirSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ENTRIES } from './build-native.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE_PATH = ['site', 'public', 'verbos', 'app'];
export const WEB_ENTRIES = [...ENTRIES, 'sw.js'];

export function publishWeb(siteRoot) {
  const out = join(resolve(siteRoot), ...SITE_PATH);
  if (!existsSync(join(resolve(siteRoot), 'site', 'public'))) throw new Error(`${siteRoot}: site/public not found`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const e of WEB_ENTRIES) {
    const src = join(ROOT, e);
    if (!existsSync(src)) throw new Error(`${e} not found`);
    cpSync(src, join(out, e), { recursive: true, filter: (f) => !/(^|\/)\.DS_Store$/.test(f) });
  }
  return out;
}

const count = (dir) => readdirSync(dir).reduce((n, f) => n + (statSync(join(dir, f)).isDirectory() ? count(join(dir, f)) : 1), 0);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) {
    console.error('Usage: node tools/publish-web.mjs <site repository>');
    process.exit(1);
  }
  const out = publishWeb(process.argv[2]);
  console.log(`web app → ${out} (${count(out)} files)`);
}
