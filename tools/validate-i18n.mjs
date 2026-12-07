// Проверка данных на языке ученика: js/data/i18n/<файл>.<язык>.js для каждого языка.
//   node tools/validate-i18n.mjs          — все языки (из js/locales/index.js и найденные в js/data/i18n)
//   node tools/validate-i18n.mjs en       — один язык
// Язык можно предлагать, только если здесь нет ошибок: запасного языка для недостающих данных нет.
// Эталон формы — русский: у теории те же времена и столько же объяснений, маркеров, советов и подсказок.
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VERBS } from '../js/data/verbs.js';
import { TENSES } from '../js/data/tenses.js';
import { EXAMPLES, EXAMPLE_COUNT, EXAMPLES_HASH } from '../js/data/examples.js';
import { DATA_FILES } from '../js/data/lang.js';
import { LOCALES } from '../js/locales/index.js';
import { examplesHash } from './examples-plan.mjs';

const DIR = new URL('../js/data/i18n/', import.meta.url);
export const REFERENCE = 'ru';
// Языки на кириллице; остальные — на латинице, и кириллицы в них быть не должно
const CYRILLIC = new Set(['ru', 'uk']);
const CYR = /[Ѐ-ӿ]/;
// Длина перевода примера относительно испанского предложения (в символах); у русского 0,46–1,85
const RATIO = [0.25, 3];

/** Языки, для которых есть хотя бы один файл данных, и языки интерфейса. */
export function dataLangs() {
  const found = existsSync(DIR) ? readdirSync(DIR).map((f) => f.match(/^\w+\.([\w-]+)\.js$/)?.[1]).filter(Boolean) : [];
  return [...new Set([...Object.keys(LOCALES), ...found])].sort();
}

const load = async (name, code) => import(pathToFileURL(fileURLToPath(new URL(`${name}.${code}.js`, DIR))).href);

/** Ошибки в данных языка (пустой массив — всё в порядке). */
export async function validateLang(code) {
  const errors = [];
  const err = (m) => errors.push(`${code}: ${m}`);
  // Файла нет — ошибка, но остальные файлы языка всё равно проверяются
  const missingFiles = DATA_FILES.filter((f) => !existsSync(new URL(`${f}.${code}.js`, DIR)));
  if (missingFiles.length) err(`нет файлов ${missingFiles.map((f) => `js/data/i18n/${f}.${code}.js`).join(', ')}`);
  const [verbs, tenses, examples, phrase] = await Promise.all(DATA_FILES.map((f) => (missingFiles.includes(f) ? null : load(f, code))));
  const ref = (await load('tenses', REFERENCE)).default;

  // Текст на языке ученика: не пустой, без лишних пробелов; в языке на латинице — без кириллицы.
  // own — текст целиком на языке ученика (перевод примера, значение глагола): в языке на кириллице она в нём есть.
  // В теории строка может состоять из одних испанских слов («-ar → é, aste, ó…»).
  const text = (where, s, own = false) => {
    if (typeof s !== 'string' || !s.trim()) return err(`${where}: пустой текст`);
    if (s !== s.trim() || /\s{2}/.test(s)) err(`${where}: лишние пробелы: «${s}»`);
    if (!CYRILLIC.has(code) && CYR.test(s)) err(`${where}: кириллица: «${s}»`);
    if (own && CYRILLIC.has(code) && !CYR.test(s)) err(`${where}: нет кириллицы: «${s}»`);
  };

  // ---------- значения глаголов ----------
  const meanings = new Map();
  for (const line of verbs ? String(verbs.default).trim().split('\n') : []) {
    const parts = line.split('|');
    if (parts.length !== 2) { err(`verbs: строка должна быть «инфинитив|значение»: ${line}`); continue; }
    const [inf, m] = parts;
    if (meanings.has(inf)) err(`verbs: ${inf} повторяется`);
    meanings.set(inf, m);
  }
  const known = new Set(VERBS.map((v) => v.inf));
  for (const v of verbs ? VERBS : []) {
    if (!meanings.has(v.inf)) err(`verbs: нет значения у ${v.inf}`);
    else text(`verbs: ${v.inf}`, meanings.get(v.inf), true);
  }
  for (const inf of meanings.keys()) if (!known.has(inf)) err(`verbs: лишний глагол ${inf}`);

  // ---------- переводы примеров ----------
  const all = Object.values(EXAMPLES).flat();
  if (all.length !== EXAMPLE_COUNT) err(`examples: в js/data/examples.js ${all.length} примеров, а EXAMPLE_COUNT = ${EXAMPLE_COUNT}`);
  if (examplesHash(EXAMPLES) !== EXAMPLES_HASH) err('examples: EXAMPLES_HASH не совпадает с предложениями js/data/examples.js — пересоберите: node tools/build-examples.mjs');
  if (examples && examples.HASH !== EXAMPLES_HASH) err(`examples: переводы сделаны для другого набора примеров (HASH ${examples.HASH} ≠ ${EXAMPLES_HASH}) — пересоберите: node tools/build-examples.mjs`);
  const tr = examples ? String(examples.default).split('\n') : [];
  if (examples && tr.length !== all.length) err(`examples: переводов ${tr.length}, примеров ${all.length}`);
  (examples ? all : []).forEach((ex, i) => {
    const s = tr[i];
    const where = `examples: «${ex.es}»`;
    if (s === undefined) return;
    text(where, s, true);
    if (/[[\]]/.test(s)) err(`${where}: квадратные скобки в переводе`);
    const r = s.length / ex.es.replace(/[[\]]/g, '').length;
    if (r < RATIO[0] || r > RATIO[1]) err(`${where}: длина перевода — ${r.toFixed(2)} от испанского: «${s}»`);
  });

  // ---------- теория ----------
  const T = tenses?.default || {};
  const ids = TENSES.map((x) => x.id);
  for (const id of Object.keys(T)) if (!ids.includes(id)) err(`tenses: лишнее время ${id}`);
  for (const S of tenses ? TENSES : []) {
    const x = T[S.id];
    const R = ref[S.id];
    const at = `tenses: ${S.id}`;
    if (!x) { err(`${at}: нет времени`); continue; }
    const extra = Object.keys(x).filter((k) => !['name', 'what', 'use', 'form', 'irr', 'markers', 'tips', 'why'].includes(k));
    if (extra.length) err(`${at}: лишние поля ${extra.join(', ')}`);
    text(`${at}.name`, x.name);
    text(`${at}.what`, x.what);
    text(`${at}.form`, x.form);
    const list = (name, want) => {
      if (!Array.isArray(x[name])) { err(`${at}.${name}: нужен список`); return []; }
      if (x[name].length !== want) err(`${at}.${name}: ${x[name].length} вместо ${want}`);
      return x[name];
    };
    list('use', S.use.length).forEach((u, i) => {
      if (!u || typeof u !== 'object') return err(`${at}.use[${i}]: нужен { t, tr }`);
      text(`${at}.use[${i}].t`, u.t);
      text(`${at}.use[${i}].tr`, u.tr);
      if (u.tr && /[[\]]/.test(u.tr)) err(`${at}.use[${i}].tr: квадратные скобки`);
    });
    list('irr', R ? R.irr.length : 0).forEach((s, i) => text(`${at}.irr[${i}]`, s));
    list('markers', S.markers.length).forEach((m, i) => {
      if (typeof m === 'string') return text(`${at}.markers[${i}]`, m);
      if (!m || typeof m !== 'object' || Object.keys(m).sort().join() !== 'note,tr') return err(`${at}.markers[${i}]: строка или { note, tr }`);
      text(`${at}.markers[${i}].note`, m.note);
      text(`${at}.markers[${i}].tr`, m.tr);
    });
    list('tips', R ? R.tips.length : 0).forEach((s, i) => text(`${at}.tips[${i}]`, s));
    list('why', S.frames.length).forEach((s, i) => text(`${at}.why[${i}]`, s));
  }

  // ---------- правило перевода фраз ----------
  const rule = phrase?.default;
  if (!phrase) return errors; // файла нет — ошибка уже есть
  if (!rule || !Array.isArray(rule.youPersons) || !(rule.youRe instanceof RegExp)) err('phrase: нужен { youPersons: [лица], youRe: /…/ }');
  else {
    const ps = rule.youPersons;
    if (!ps.every((p) => Number.isInteger(p) && p >= 0 && p <= 5) || new Set(ps).size !== ps.length) err(`phrase: youPersons — разные лица от 0 до 5: ${ps}`);
    if (rule.youRe.global || rule.youRe.sticky) err('phrase: youRe без флагов g и y (test() не должен помнить позицию)');
  }
  return errors;
}

export async function validateAll(codes = dataLangs()) {
  const errors = [];
  for (const code of codes) errors.push(...await validateLang(code));
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const codes = process.argv.length > 2 ? process.argv.slice(2) : dataLangs();
  const errors = await validateAll(codes);
  for (const e of errors.slice(0, 200)) console.log('ERROR', e);
  if (errors.length > 200) console.log(`… и ещё ${errors.length - 200}`);
  console.log(`\nЯзыков: ${codes.length} (${codes.join(', ')}), ошибок: ${errors.length}`);
  for (const code of codes) if (!LOCALES[code]) console.log(`${code}: данных языка нет в js/locales/index.js — язык не предлагается`);
  process.exit(errors.length ? 1 : 0);
}
