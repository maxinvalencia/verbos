// Проверка языка ученика: данные js/data/i18n/<файл>.<язык>.js и словарь интерфейса js/locales/<язык>.js.
//   node tools/validate-i18n.mjs          — языки из js/locales/index.js (LOCALES): ошибка в них — код выхода 1;
//                                           языки, которых там ещё нет, — сводка «в работе», на код выхода не влияет
//   node tools/validate-i18n.mjs uk       — один язык (или несколько), полностью: ошибки — код выхода 1
// Язык добавляется в LOCALES, только когда здесь нет ошибок: запасного языка для недостающих данных нет.
// После этого его проверяют и тесты (npm test); недоделанный язык, которого нет в LOCALES, тестам не мешает.
// Эталон формы — русский: у теории те же времена и столько же объяснений, маркеров, советов и подсказок,
// у словаря — те же ключи и подстановки.
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VERBS } from '../js/data/verbs.js';
import { TENSES } from '../js/data/tenses.js';
import { EXAMPLES, EXAMPLE_COUNT, EXAMPLES_HASH } from '../js/data/examples.js';
import { DATA_FILES } from '../js/data/lang.js';
import { LOCALES } from '../js/locales/index.js';
import { typeset } from '../js/typography.js';
import { examplesHash } from './examples-plan.mjs';

const ROOT = new URL('../', import.meta.url);
const DIR = new URL('js/data/i18n/', ROOT);
const LOCALE_DIR = new URL('js/locales/', ROOT);
const SRC_DIR = new URL('data-src/i18n/', ROOT);
export const REFERENCE = 'ru';
// Языки на кириллице; остальные — на латинице, и кириллицы в них быть не должно
export const CYRILLIC = new Set(['ru', 'uk']);
const CYR = /[Ѐ-ӿ]/;
// Буквы, которых нет в алфавите языка на кириллице: в украинском тексте это след русского
export const FOREIGN_LETTERS = { uk: /[ыэъёЫЭЪЁ]/ };
/** Что не так с алфавитом строки на языке code; null — всё в порядке. */
export function scriptProblem(code, s) {
  if (!CYRILLIC.has(code)) return CYR.test(s) ? 'кириллица' : null;
  const m = FOREIGN_LETTERS[code] && s.match(FOREIGN_LETTERS[code]);
  return m ? `буква «${m[0]}» не из алфавита языка` : null;
}
/** Категории множественного числа языка (Intl.PluralRules для его локали). */
export const pluralCategories = (code) => [...new Intl.PluralRules(LOCALES[code]?.intl || code).resolvedOptions().pluralCategories].sort();
// Длина перевода примера относительно испанского предложения (в символах); у русского 0,46–1,85
const RATIO = [0.25, 3];
// Лица-обращения: 1 — tú, 2 — usted, 4 — vosotros, 5 — ustedes
const YOU = [1, 2, 4, 5];

const codeOf = (re) => (f) => f.match(re)?.[1];
const list = (dir, fn) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).map(fn).filter(Boolean) : []);
/**
 * Языки интерфейса (LOCALES) и все языки, у которых в дереве есть хоть что-то: файл данных, словарь
 * или исходники переводов примеров (data-src/i18n/<язык>/).
 */
export function dataLangs() {
  const found = [
    ...list(DIR, (d) => codeOf(/^\w+\.([\w-]+)\.js$/)(d.name)),
    ...list(LOCALE_DIR, (d) => d.name !== 'index.js' && codeOf(/^([\w-]+)\.js$/)(d.name)),
    ...list(SRC_DIR, (d) => d.isDirectory() && d.name),
  ];
  return [...new Set([...Object.keys(LOCALES), ...found])].sort();
}
/** Языки, которые уже предлагаются: они обязаны быть полными. */
export const registeredLangs = () => Object.keys(LOCALES).sort();
/** Языки в работе: что-то в дереве есть, но в LOCALES их ещё нет. */
export const pendingLangs = () => dataLangs().filter((c) => !LOCALES[c]);

// Модуль, который не читается (файл недописан, синтаксическая ошибка), — ошибка, а не падение проверки
async function load(url, err) {
  try {
    return await import(pathToFileURL(fileURLToPath(url)).href);
  } catch (e) {
    err(`${fileURLToPath(url).slice(fileURLToPath(ROOT).length)}: не читается: ${e.message.split('\n')[0]}`);
    return null;
  }
}
const names = (v) => [...new Set([...JSON.stringify(v).matchAll(/\{(\w+)\}|<(\w+)>/g)].map((m) => m[0]))].sort();

/** Ошибки в данных языка (пустой массив — всё в порядке). */
export async function validateLang(code) {
  const errors = [];
  const err = (m) => errors.push(`${code}: ${m}`);
  // Файла нет — ошибка, но остальные файлы языка всё равно проверяются
  const missingFiles = DATA_FILES.filter((f) => !existsSync(new URL(`${f}.${code}.js`, DIR)));
  if (missingFiles.length) err(`нет файлов ${missingFiles.map((f) => `js/data/i18n/${f}.${code}.js`).join(', ')}`);
  const [verbs, tenses, examples, phrase] = await Promise.all(DATA_FILES.map((f) => (missingFiles.includes(f) ? null : load(new URL(`${f}.${code}.js`, DIR), err))));
  const ref = (await import(new URL(`tenses.${REFERENCE}.js`, DIR))).default;
  const refVerbs = new Map((await import(new URL(`verbs.${REFERENCE}.js`, DIR))).default.trim().split('\n').map((l) => l.split('|')));

  // Текст на языке ученика: не пустой, без лишних пробелов; в языке на латинице — без кириллицы,
  // в украинском — без русских букв (ы, э, ъ, ё). Неразрывные пробелы (французская типографика) — не лишние.
  // own — текст целиком на языке ученика (перевод примера, значение глагола): в языке на кириллице она в нём есть.
  // В теории строка может состоять из одних испанских слов («-ar → é, aste, ó…»).
  const text = (where, s, own = false) => {
    if (typeof s !== 'string' || !s.trim()) return err(`${where}: пустой текст`);
    if (s !== s.trim() || /\s{2}/.test(s)) err(`${where}: лишние пробелы: «${s}»`);
    const bad = scriptProblem(code, s);
    if (bad) err(`${where}: ${bad}: «${s}»`);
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
  if (verbs && [...meanings.keys()].join() !== [...refVerbs.keys()].join()) err('verbs: глаголы не в том порядке, что в verbs.ru.js');
  // Упражнение «значение: выбор» считает одинаковые значения одним ответом: иначе вариант-ловушка неотличим от верного.
  // Поэтому одно значение у разных глаголов — только там, где оно одно и в русском.
  const byMeaning = new Map();
  for (const [inf, m] of meanings) byMeaning.set(m, [...(byMeaning.get(m) || []), inf]);
  for (const [m, infs] of byMeaning) {
    if (infs.length > 1 && !infs.every((x) => refVerbs.get(x) === refVerbs.get(infs[0]))) err(`verbs: одно значение «${m}» у ${infs.join(', ')}, а по-русски они разные`);
  }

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
    if (typeset(code, s) !== s) err(`${where}: обычный пробел там, где нужен неразрывный (js/typography.js) — пересоберите: node tools/build-examples.mjs`);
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
  // { youGroups: [[лица], …], youRe?: /…/, formalRe?: /…/ } — см. js/phrase.js
  const rule = phrase?.default;
  if (phrase) {
    const groups = rule?.youGroups;
    const extraKeys = rule && typeof rule === 'object' ? Object.keys(rule).filter((k) => !['youGroups', 'youRe', 'formalRe'].includes(k)) : [];
    if (!rule || typeof rule !== 'object' || !Array.isArray(groups)) err('phrase: нужен { youGroups: [[лица], …], youRe?: /…/, formalRe?: /…/ }');
    else {
      if (extraKeys.length) err(`phrase: лишние поля ${extraKeys.join(', ')}`);
      const all = groups.flat();
      if (!groups.every((g) => Array.isArray(g) && g.length >= 2)) err(`phrase: youGroups — группы хотя бы из двух лиц: ${JSON.stringify(groups)}`);
      else if (!all.every((p) => YOU.includes(p))) err(`phrase: youGroups — только лица-обращения ${YOU.join(', ')}: ${JSON.stringify(groups)}`);
      else if (new Set(all).size !== all.length) err(`phrase: youGroups — лицо не больше чем в одной группе: ${JSON.stringify(groups)}`);
      for (const k of ['youRe', 'formalRe']) {
        if (!(k in rule)) continue;
        if (!(rule[k] instanceof RegExp)) err(`phrase: ${k} — регулярное выражение или нет поля`);
        else if (rule[k].global || rule[k].sticky) err(`phrase: ${k} без флагов g и y (test() не должен помнить позицию)`);
      }
    }
  }

  // ---------- словарь интерфейса ----------
  errors.push(...await validateLocale(code));
  return errors;
}

/** Ошибки в словаре интерфейса js/locales/<язык>.js: ключи и подстановки русского, множественное число, алфавит. */
export async function validateLocale(code) {
  const errors = [];
  const err = (m) => errors.push(`${code}: ${m}`);
  const file = new URL(`${code}.js`, LOCALE_DIR);
  if (!existsSync(file)) return [`${code}: нет словаря js/locales/${code}.js`];
  const mod = await load(file, err);
  if (!mod) return errors;
  const dict = mod.default;
  const ru = (await import(new URL(`${REFERENCE}.js`, LOCALE_DIR))).default;
  if (!dict || typeof dict !== 'object') return [...errors, `${code}: словарь — export default { ключ: строка }`];
  const missing = Object.keys(ru).filter((k) => !(k in dict));
  if (missing.length) err(`словарь: нет ${missing.length} ключей: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}`);
  const cats = pluralCategories(code);
  for (const [k, v] of Object.entries(dict)) {
    if (!(k in ru)) { err(`словарь: лишний ключ ${k}`); continue; }
    if (JSON.stringify(names(v)) !== JSON.stringify(names(ru[k]))) err(`словарь: подстановки в ${k}: ${names(v).join(' ')} вместо ${names(ru[k]).join(' ')}`);
    if (v && typeof v === 'object') {
      if (Object.keys(v).sort().join() !== cats.join()) err(`словарь: ${k} — формы ${Object.keys(v).join(', ')}, а у языка ${cats.join(', ')}`);
    } else if (typeof v !== 'string') err(`словарь: ${k} — строка или формы множественного числа`);
    for (const s of v && typeof v === 'object' ? Object.values(v) : [v]) {
      if (typeof s !== 'string' || !s.trim()) { err(`словарь: ${k} — пустой текст`); continue; }
      const bad = scriptProblem(code, s);
      if (bad) err(`словарь: ${k} — ${bad}: «${s}»`);
    }
  }
  return errors;
}

/** Ошибки во всех языках из codes; по умолчанию — в языках интерфейса (LOCALES). */
export async function validateAll(codes = registeredLangs()) {
  const errors = [];
  for (const code of codes) errors.push(...await validateLang(code));
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const asked = process.argv.slice(2);
  const codes = asked.length ? asked : registeredLangs();
  const errors = await validateAll(codes);
  for (const e of errors.slice(0, 200)) console.log('ERROR', e);
  if (errors.length > 200) console.log(`… и ещё ${errors.length - 200}`);
  console.log(`\nЯзыков: ${codes.length} (${codes.join(', ')}), ошибок: ${errors.length}`);
  for (const code of codes) if (!LOCALES[code]) console.log(`${code}: языка нет в js/locales/index.js — он не предлагается`);
  // Без аргументов: языки в работе — только сводка, на результат не влияют
  if (!asked.length) {
    for (const code of pendingLangs()) {
      const left = await validateLang(code);
      const missing = [...DATA_FILES.map((f) => `js/data/i18n/${f}.${code}.js`), `js/locales/${code}.js`].filter((f) => !existsSync(new URL(f, ROOT)));
      console.log(`${code}: в работе — ${left.length ? `замечаний ${left.length}` : 'замечаний нет, можно добавлять в js/locales/index.js'}`
        + `${missing.length ? `, нет файлов: ${missing.map((f) => f.replace(/^js\//, '')).join(', ')}` : ''} (подробно: node tools/validate-i18n.mjs ${code})`);
    }
  }
  process.exit(errors.length ? 1 : 0);
}
