// Творческие картинки для App Store (iOS 27) из tools/store-screens/header.html в headless Chrome:
// шапка страницы приложения (3840×1646) и картинка для поисковой выдачи (3840×2560). PNG без альфа-канала.
//
//   node tools/store-header.mjs --out docs/store/creative
//
// Ключи: --only header|search, --guides (рядом сохранить снимок с рамкой безопасной зоны),
// --chrome <путь к Chrome>.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decodePng, encodePng } from './store-screens/png.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const CHROME = opt('chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const OUT = resolve(opt('out', 'docs/store/creative'));
const ONLY = opt('only', '');
const GUIDES = args.includes('--guides');

const PAGE = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'store-screens', 'header.html')).href;
const KINDS = [
  { kind: 'header', width: 3840, height: 1646, file: 'header-3840x1646.png' },
  { kind: 'search', width: 3840, height: 2560, file: 'search-3840x2560.png' },
].filter((k) => !ONLY || k.kind === ONLY);

function shot({ kind, width, height }, guides) {
  const dir = mkdtempSync(join(tmpdir(), 'verbos-header-'));
  const raw = join(dir, 'shot.png');
  try {
    const res = spawnSync(CHROME, [
      '--headless=new', `--user-data-dir=${join(dir, 'profile')}`, '--no-first-run', '--no-default-browser-check',
      '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${width},${height}`,
      `--screenshot=${raw}`, `${PAGE}?kind=${kind}${guides ? '&guides=1' : ''}`,
    ], { timeout: 60000 });
    if (res.status !== 0) throw new Error(`Chrome: ${res.stderr?.toString().slice(-400) || res.error}`);
    const img = decodePng(readFileSync(raw));
    if (img.width !== width || img.height !== height) throw new Error(`Снимок ${img.width}×${img.height}, нужен ${width}×${height}`);
    return encodePng(img);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

mkdirSync(OUT, { recursive: true });
for (const k of KINDS) {
  writeFileSync(join(OUT, k.file), shot(k, false));
  console.log(`${k.kind}: ${join(OUT, k.file)}`);
  if (GUIDES) {
    const file = k.file.replace('.png', '-guides.png');
    writeFileSync(join(OUT, file), shot(k, true));
    console.log(`${k.kind}: ${join(OUT, file)}`);
  }
}
