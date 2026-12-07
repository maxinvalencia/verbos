// Переносит в проекты iOS и Android то, что задаётся в одном месте:
//   идентификатор приложения — appId в native/capacitor.config.json;
//   версия — APP_VERSION в js/version.js (та же, что у PWA): 1.13.0 → сборка 11300.
// Android читает их сам (android/app/build.gradle); здесь — Xcode-проект и strings.xml.
// Запускается из npm run sync / ios / android; `--check` — только проверить, что всё совпадает.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NATIVE = join(dirname(fileURLToPath(import.meta.url)), '..');
const PBX = join(NATIVE, 'ios/App/App.xcodeproj/project.pbxproj');
const STRINGS = join(NATIVE, 'android/app/src/main/res/values/strings.xml');

export const appId = () => JSON.parse(readFileSync(join(NATIVE, 'capacitor.config.json'), 'utf8')).appId;
export const appVersion = () => readFileSync(join(NATIVE, '../js/version.js'), 'utf8').match(/APP_VERSION = '([\d.]+)'/)[1];
/** 1.13.0 → 11300 (то же правило в android/app/build.gradle) */
export const buildNumber = (v) => v.split('.').map(Number).reduce((n, x, i) => n + x * [10000, 100, 1][i], 0);

export function patched() {
  const id = appId();
  const v = appVersion();
  const pbx = readFileSync(PBX, 'utf8')
    .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${id};`)
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${v};`)
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${buildNumber(v)};`);
  const strings = readFileSync(STRINGS, 'utf8')
    .replace(/(<string name="(?:package_name|custom_url_scheme)">)[^<]*(<\/string>)/g, `$1${id}$2`);
  return { [PBX]: pbx, [STRINGS]: strings };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [f, text] of Object.entries(patched())) {
    if (readFileSync(f, 'utf8') === text) continue;
    stale++;
    if (!check) writeFileSync(f, text);
    console.log(`${check ? 'stale' : 'updated'}: ${f.slice(NATIVE.length + 1)}`);
  }
  console.log(`app id ${appId()}, version ${appVersion()} (${buildNumber(appVersion())})`);
  if (check && stale) process.exit(1);
}
