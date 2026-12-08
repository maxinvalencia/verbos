// Общие правила для примеров: сколько нужно на каждую пару «глагол + время» и загрузка исходников.
// Базовые примеры: data-src/examples/batch-*.json (3 на глагол).
// Дополнительные: data-src/examples/extra-*.json — до цели TARGET (см. target()).
// Переводы на другие языки: data-src/i18n/<язык>/*.json (см. loadTranslations()).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { VERBS, TENSE_IDS, personsFor } from '../js/engine/conjugate.js';

export const DIR = new URL('../data-src/examples/', import.meta.url);
export const TOP_N = 100;
export const TOP = new Set([...VERBS].sort((a, b) => a.rank - b.rank).slice(0, TOP_N).map((v) => v.inf));
// Основные времена для остальных глаголов: по одному примеру
export const MAIN = ['pres', 'prog', 'perf', 'indef', 'imperf', 'fut', 'imp', 'cond', 'subj', 'subjimp'];

// Формы, которые в речи почти не встречаются: примеры не нужны (карточки при этом остаются).
// Если неестественны обе формы императива или estar + gerundio — это тег noimp / noprog в verbs.js.
export const SKIP = new Set([
  'cansarse:imp', 'aburrirse:imp', 'odiar:imp', 'faltar:imp', 'morir:imp', 'parecer:imp', 'depender:imp',
  'parecerse:imp', 'herir:imp', 'rogar:imp', 'tropezar:imp', 'arrepentirse:imp',
  'saber:impneg', 'oír:impneg', 'comprender:impneg', 'deber:futperf',
]);

// Сколько примеров должно быть у пары (не считая лишних базовых)
export function target(inf, t) {
  if (!personsFor(inf, t, true).length || SKIP.has(`${inf}:${t}`)) return 0;
  if (TOP.has(inf)) return 2;
  return MAIN.includes(t) ? 1 : 0;
}

export const listFiles = (re) => readdirSync(DIR).filter((f) => re.test(f)).sort();
export const BATCH_RE = /^batch-\d+\.json$/;
export const EXTRA_RE = /^extra-[\w-]+\.json$/;

export function loadFiles(names) {
  const all = {};
  for (const f of names) {
    const data = JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
    for (const [inf, list] of Object.entries(data)) (all[inf] ||= []).push(...list.map((e) => ({ ...e, file: f })));
  }
  return all;
}

// Сколько примеров нужно добавить к базовым
export function needs(inf, base) {
  const have = base[inf] || [];
  const out = [];
  for (const t of TENSE_IDS) {
    const n = target(inf, t) - have.filter((e) => e.t === t).length;
    if (n > 0) out.push({ t, n });
  }
  return out;
}

// Нормализация предложения для поиска дублей
export const norm = (s) => s.toLowerCase().replace(/[[\]]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

/**
 * Отпечаток испанских предложений в том порядке, в каком они лежат в js/data/examples.js ({ инфинитив: [{ es }] }).
 * Он записывается и в общий файл (EXAMPLES_HASH), и в каждый файл переводов (HASH): переводы идут по порядку,
 * и разные отпечатки значат, что перевод сделан для другого набора предложений.
 */
export function examplesHash(examples) {
  const h = createHash('sha256');
  for (const [inf, list] of Object.entries(examples)) for (const e of list) h.update(`${inf}\t${e.es}\n`);
  return h.digest('hex').slice(0, 16);
}

// Переводы примеров на другие языки (не русский): data-src/i18n/<язык>/*.json,
// в каждом файле { "испанское предложение с [формой]": "перевод" }. Ключ — предложение целиком,
// поэтому порядок примеров в исходниках на переводы не влияет.
export const I18N_DIR = new URL('../data-src/i18n/', import.meta.url);
export const translationLangs = () => (existsSync(I18N_DIR)
  ? readdirSync(I18N_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  : []);

/** Все переводы языка: Map «предложение → перевод» и ошибки (разные переводы одного предложения, не строки). */
export function loadTranslations(lang) {
  const dir = new URL(`${lang}/`, I18N_DIR);
  const map = new Map();
  const errors = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    let data;
    try {
      data = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    } catch (e) {
      errors.push(`${lang}/${f}: JSON не читается: ${e.message}`);
      continue;
    }
    for (const [es, tr] of Object.entries(data)) {
      if (typeof tr !== 'string') errors.push(`${lang}/${f}: перевод не строка: ${es}`);
      else if (map.has(es) && map.get(es) !== tr) errors.push(`${lang}/${f}: другой перевод уже есть: ${es}`);
      else map.set(es, tr);
    }
  }
  return { map, errors };
}
