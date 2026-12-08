// Собирает примеры из data-src/examples/batch-*.json и extra-*.json:
//   js/data/examples.js             — испанская часть, общая для всех языков: предложение, время, лицо;
//   js/data/i18n/examples.<язык>.js — переводы, по одному на каждое предложение в том же порядке.
// Русский перевод — поле ru в тех же исходниках. Другие языки — data-src/i18n/<язык>/*.json
// ({ "предложение с [формой]": "перевод" }); файл языка собирается, только если переведены все примеры.
// Типографика языка — при сборке (js/typography.js): во французском обычный пробел перед ? ! ; и внутри « »
// становится узким неразрывным (U+202F), перед двоеточием — неразрывным (U+00A0).
// Запуск: node tools/build-examples.mjs          (--base — только batch-*.json; коды языков — только эти языки)
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { typeset } from '../js/typography.js';
import { VERBS, TENSE_IDS } from '../js/engine/conjugate.js';
import {
  BATCH_RE, EXTRA_RE, listFiles, loadFiles, target, examplesHash, translationLangs, loadTranslations,
} from './examples-plan.mjs';

// Перевод — одна строка шаблонного литерала: экранируем \, ` и ${
const literal = (s) => s.replace(/[\\`]/g, '\\$&').replace(/\$\{/g, '\\${');

/**
 * Содержимое файлов без записи на диск: { files: { путь от корня: текст }, log: [строки], errors: [строки] }.
 * Тест сравнивает его с файлами в репозитории — так видно, что они собраны из текущих исходников.
 * langs — какие языки из data-src/i18n собирать (по умолчанию все): тест берёт только языки интерфейса,
 * чтобы недоделанный язык в дереве ему не мешал.
 */
export function buildExamples({ base = false, langs = null } = {}) {
  const log = [];
  const errors = [];
  const files = {};
  const sources = [...listFiles(BATCH_RE), ...(base ? [] : listFiles(EXTRA_RE))];
  const all = loadFiles(sources);

  const out = {};
  const missing = [];
  let n = 0;
  let short = 0;
  for (const v of VERBS) {
    const list = (all[v.inf] || []).map((e, i) => ({ ...e, i }));
    if (!list.length) { missing.push(v.inf); continue; }
    // Порядок: по временам (как в учебной последовательности), внутри времени — как в исходниках
    list.sort((a, b) => TENSE_IDS.indexOf(a.t) - TENSE_IDS.indexOf(b.t) || a.i - b.i);
    out[v.inf] = list;
    n += list.length;
    for (const t of TENSE_IDS) if (list.filter((e) => e.t === t).length < target(v.inf, t)) short++;
  }
  const flat = Object.values(out).flat();
  const hash = examplesHash(out);

  // Компактный формат: [es, t, p] → { es, t, p } при загрузке
  const body = Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v.map(({ es, t, p }) => [es, t, p]))}`).join(',\n');
  files['js/data/examples.js'] = `// Сгенерировано tools/build-examples.mjs из data-src/examples/*.json — не редактировать вручную.
// { инфинитив: [{ es: 'предложение с [формой]', t: время, p: лицо }] }; переводы — js/data/i18n/examples.<язык>.js.
const RAW = {
${body}
};
export const EXAMPLES = {};
const ORDER = new WeakMap();
let n = 0;
for (const inf in RAW) {
  EXAMPLES[inf] = RAW[inf].map(([es, t, p]) => {
    const ex = { es, t, p };
    ORDER.set(ex, n++);
    return ex;
  });
}
// Номер примера = строка его перевода; EXAMPLES_HASH — отпечаток предложений по порядку
export const exampleIndex = (ex) => ORDER.get(ex);
export const EXAMPLE_COUNT = ${n};
export const EXAMPLES_HASH = '${hash}';
`;
  log.push(`Файлов: ${sources.length}, примеров: ${n}, глаголов с примерами: ${Object.keys(out).length}/${VERBS.length}`);
  if (missing.length) log.push(`Без примеров (${missing.length}): ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? '…' : ''}`);
  if (short) log.push(`Пар «глагол + время» ниже цели: ${short} (node tools/validate-extra.mjs --all)`);

  // ---------- переводы ----------
  const addLang = (lang, list, source) => {
    const bad = list.findIndex((s) => typeof s !== 'string' || !s.trim() || /[\r\n]/.test(s));
    if (bad >= 0) return errors.push(`${lang}: пустой или многострочный перевод у «${flat[bad].es}»`);
    files[`js/data/i18n/examples.${lang}.js`] = `// Сгенерировано tools/build-examples.mjs из ${source} — не редактировать вручную.
// Строка N — перевод N-го примера js/data/examples.js; HASH должен совпасть с EXAMPLES_HASH.
export const HASH = '${hash}';
export default \`${list.map((s) => literal(typeset(lang, s))).join('\n')}\`;
`;
    return log.push(`${lang}: переводов ${list.length} → js/data/i18n/examples.${lang}.js`);
  };

  addLang('ru', flat.map((e) => e.ru), 'data-src/examples/*.json, поле ru');

  for (const lang of translationLangs().filter((l) => !langs || langs.includes(l))) {
    if (lang === 'ru') { errors.push('data-src/i18n/ru: русские переводы — в data-src/examples/*.json (поле ru)'); continue; }
    const { map, errors: errs } = loadTranslations(lang);
    errors.push(...errs);
    if (errs.length) continue;
    const todo = flat.filter((e) => !map.has(e.es));
    const known = new Set(flat.map((e) => e.es));
    const unused = [...map.keys()].filter((es) => !known.has(es));
    if (unused.length) log.push(`${lang}: переводы предложений, которых нет в примерах (${unused.length}), не используются: ${unused.slice(0, 3).join(' | ')}${unused.length > 3 ? '…' : ''}`);
    if (todo.length) {
      log.push(`${lang}: не переведено ${todo.length} из ${n} — файл не собран. Первые: ${todo.slice(0, 3).map((e) => e.es).join(' | ')}`);
      continue;
    }
    addLang(lang, flat.map((e) => map.get(e.es)), `data-src/i18n/${lang}/*.json`);
  }
  return { files, log, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const codes = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const { files, log, errors } = buildExamples({ base: process.argv.includes('--base'), langs: codes.length ? codes : null });
  for (const [path, text] of Object.entries(files)) writeFileSync(new URL(`../${path}`, import.meta.url), text);
  log.forEach((l) => console.log(l));
  errors.forEach((e) => console.log('ERROR', e));
  if (errors.length) process.exit(1);
}
