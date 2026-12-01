// Общие правила для примеров: сколько нужно на каждую пару «глагол + время» и загрузка исходников.
// Базовые примеры: data-src/examples/batch-*.json (3 на глагол).
// Дополнительные: data-src/examples/extra-*.json — до цели TARGET (см. target()).
import { readFileSync, readdirSync } from 'node:fs';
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
