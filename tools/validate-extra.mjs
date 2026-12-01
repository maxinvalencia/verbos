// Проверка дополнительных примеров.
//   node tools/validate-extra.mjs data-src/examples/extra-01-1.json   — один файл (глаголы в нём должны быть закрыты полностью)
//   node tools/validate-extra.mjs --all                                — все extra-файлы + полнота покрытия
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { conjugate, personsFor, getVerb, VERBS, TENSE_IDS } from '../js/engine/conjugate.js';
import { BATCH_RE, EXTRA_RE, listFiles, loadFiles, needs, norm, target } from './examples-plan.mjs';

const arg = process.argv[2];
if (!arg) {
  console.log('Использование: node tools/validate-extra.mjs <файл.json> | --all');
  process.exit(2);
}
const all = arg === '--all';
const base = loadFiles(listFiles(BATCH_RE));
const extraNames = all ? listFiles(EXTRA_RE) : [basename(arg)];
let data;
if (all) data = loadFiles(extraNames);
else {
  try {
    data = JSON.parse(readFileSync(arg, 'utf8'));
  } catch (e) {
    console.log('ERROR JSON не читается:', e.message);
    process.exit(1);
  }
}

let errors = 0;
const err = (m) => { errors++; console.log('ERROR', m); };
const known = new Set(VERBS.map((v) => v.inf));

// Все предложения, кроме проверяемых, — для поиска дублей
const seenEs = new Map();
for (const list of Object.values(base)) for (const e of list) seenEs.set(norm(e.es), 'базовый пример');
if (!all) {
  const others = loadFiles(listFiles(EXTRA_RE).filter((f) => f !== basename(arg)));
  for (const list of Object.values(others)) for (const e of list) seenEs.set(norm(e.es), e.file);
}

let count = 0;
for (const [inf, list] of Object.entries(data)) {
  if (!known.has(inf)) { err(`${inf}: глагола нет в базе`); continue; }
  if (!Array.isArray(list)) { err(`${inf}: нужен массив`); continue; }
  const c = conjugate(inf);
  list.forEach((ex, i) => {
    const where = `${inf} #${i + 1}`;
    if (!ex || typeof ex.es !== 'string' || typeof ex.ru !== 'string') return err(`${where}: нужны поля es и ru`);
    const extraKeys = Object.keys(ex).filter((k) => !['es', 'ru', 't', 'p', 'file'].includes(k));
    if (extraKeys.length) err(`${where}: лишние поля ${extraKeys.join(', ')}`);
    count++;
    if (!TENSE_IDS.includes(ex.t)) return err(`${where}: неизвестное время ${ex.t}`);
    if (!target(inf, ex.t)) return err(`${where}: для ${ex.t} примеры этого глагола не нужны`);
    const ps = personsFor(inf, ex.t, true);
    if (!ps.includes(ex.p)) return err(`${where}: лицо ${ex.p} недопустимо для ${ex.t} (можно: ${ps.join(',')})`);
    const m = ex.es.match(/\[([^\]]+)\]/g);
    if (!m || m.length !== 1) return err(`${where}: должна быть ровно одна [форма] в скобках`);
    const inside = m[0].slice(1, -1).toLowerCase().trim();
    const cell = c.T[ex.t][ex.p];
    const ok = cell.some((f) => f === inside || (ex.t === 'impneg' && f.replace(/^no /, '') === inside));
    if (!ok) err(`${where}: "[${inside}]" ≠ форма движка для ${ex.t}/${ex.p}: ${cell.join(' / ')}`);
    if (ex.t === 'impneg' && !/\bno ((me|te|se|nos|os|le|les|lo|la|los|las) )*\[/i.test(ex.es)) err(`${where}: в impneg «no» ставится перед скобками: no [hables], no me [digas]`);
    const outside = ex.es.replace(/\[[^\]]+\]/, ' ').toLowerCase();
    if (new RegExp(`(^|[^\\p{L}])${inside.replace(/^no /, '')}([^\\p{L}]|$)`, 'u').test(outside)) err(`${where}: форма «${inside}» повторяется вне скобок — это подсказка`);
    if (!/[а-яё]/i.test(ex.ru)) err(`${where}: перевод ru должен быть на русском`);
    if (/[[\]]/.test(ex.ru)) err(`${where}: в ru не должно быть скобок []`);
    if (/[a-zñáéíóú]{4,}/i.test(ex.ru.replace(/[A-Z][a-zñáéíóú]+/g, ''))) err(`${where}: в переводе латиница: ${ex.ru}`);
    if (ex.es.length > 110) err(`${where}: предложение слишком длинное (${ex.es.length} > 110)`);
    if (!/^[¿¡«"A-ZÁÉÍÓÚÑ[]/.test(ex.es)) err(`${where}: es должно начинаться с заглавной буквы`);
    if (!/[.!?…»"]$/.test(ex.es)) err(`${where}: es должно заканчиваться знаком препинания`);
    if (!/[.!?…»"]$/.test(ex.ru)) err(`${where}: ru должно заканчиваться знаком препинания`);
    if (/\?/.test(ex.es) && !/¿/.test(ex.es)) err(`${where}: вопрос без ¿`);
    if (/!/.test(ex.es) && !/¡/.test(ex.es)) err(`${where}: восклицание без ¡`);
    if (/ {2}|\s[,.!?]/.test(ex.es) || / {2}|\s[,.!?]/.test(ex.ru)) err(`${where}: лишние пробелы`);
    const key = norm(ex.es);
    if (seenEs.has(key)) err(`${where}: такое предложение уже есть (${seenEs.get(key)})`);
    seenEs.set(key, where);
  });

  // Покрытие: базовые + новые = цель, разные лица, не только vosotros
  const need = Object.fromEntries(needs(inf, base).map((x) => [x.t, x.n]));
  for (const t of TENSE_IDS) {
    const got = list.filter((e) => e.t === t).length;
    const want = need[t] || 0;
    if (got !== want) err(`${inf} ${t}: нужно новых примеров ${want}, сейчас ${got}`);
    const group = [...(base[inf] || []), ...list].filter((e) => e.t === t);
    if (group.length > 1) {
      const ps = group.map((e) => e.p);
      if (personsFor(inf, t, true).length > 1 && !getVerb(inf).tags.aux && new Set(ps).size < ps.length) err(`${inf} ${t}: лица повторяются (${ps.join(',')}) — нужны разные`);
      if (ps.every((p) => p === 4)) err(`${inf} ${t}: все примеры на vosotros — нужен хотя бы один другой`);
    } else if (group.length === 1 && group[0].p === 4 && list.includes(group[0])) {
      err(`${inf} ${t}: единственный пример не должен быть на vosotros`);
    }
  }
}

if (all) {
  const missing = VERBS.filter((v) => needs(v.inf, base).length && !data[v.inf]).map((v) => v.inf);
  if (missing.length) err(`Не покрыты (${missing.length}): ${missing.join(', ')}`);
}
console.log(`\nФайлов: ${extraNames.length}, глаголов: ${Object.keys(data).length}, примеров: ${count}, ошибок: ${errors}`);
process.exit(errors ? 1 : 0);
