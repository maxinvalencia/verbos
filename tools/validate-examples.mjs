// Проверка файла примеров: node tools/validate-examples.mjs data-src/examples/batch-1.json
import { readFileSync } from 'node:fs';
import { conjugate, personsFor, VERBS, TENSE_IDS } from '../js/engine/conjugate.js';

const file = process.argv[2];
const data = JSON.parse(readFileSync(file, 'utf8'));
const G1 = ['pres', 'prog'];
const G2 = ['indef', 'imperf', 'perf', 'plusc'];
let errors = 0;
const err = (m) => { errors++; console.log('ERROR', m); };
const known = new Set(VERBS.map((v) => v.inf));
const tenseCount = {};

for (const [inf, list] of Object.entries(data)) {
  if (!known.has(inf)) { err(`${inf}: глагола нет в базе`); continue; }
  if (!Array.isArray(list) || list.length !== 3) err(`${inf}: нужно ровно 3 примера, сейчас ${list?.length}`);
  const c = conjugate(inf);
  const seen = new Set();
  (list || []).forEach((ex, i) => {
    const where = `${inf} #${i + 1}`;
    if (!ex || typeof ex.es !== 'string' || typeof ex.ru !== 'string') return err(`${where}: нужны поля es и ru`);
    if (!TENSE_IDS.includes(ex.t)) return err(`${where}: неизвестное время ${ex.t}`);
    tenseCount[ex.t] = (tenseCount[ex.t] || 0) + 1;
    if (seen.has(ex.t)) err(`${where}: время ${ex.t} уже использовано в другом примере этого глагола`);
    seen.add(ex.t);
    if (i === 0 && !G1.includes(ex.t)) err(`${where}: 1-й пример должен быть pres или prog`);
    if (i === 1 && !G2.includes(ex.t)) err(`${where}: 2-й пример должен быть indef/imperf/perf/plusc`);
    if (i === 2 && (G1.includes(ex.t) || G2.includes(ex.t))) err(`${where}: 3-й пример — fut/cond/subj/imp/impneg/subjimp/subjperf/futperf/condperf/subjplusc`);
    const ps = personsFor(inf, ex.t, true);
    if (!ps.includes(ex.p)) return err(`${where}: лицо ${ex.p} недопустимо для ${ex.t} (можно: ${ps.join(',')})`);
    const m = ex.es.match(/\[([^\]]+)\]/g);
    if (!m || m.length !== 1) return err(`${where}: должна быть ровно одна [форма] в скобках`);
    const inside = m[0].slice(1, -1).toLowerCase().trim();
    const cell = c.T[ex.t][ex.p];
    const ok = cell.some((f) => f === inside || (ex.t === 'impneg' && f.replace(/^no /, '') === inside));
    if (!ok) err(`${where}: "[${inside}]" ≠ форма движка для ${ex.t}/${ex.p}: ${cell.join(' / ')}`);
    if (!/[а-яё]/i.test(ex.ru)) err(`${where}: перевод ru должен быть на русском`);
    if (/\[|\]/.test(ex.ru)) err(`${where}: в ru не должно быть скобок []`);
    if (ex.es.length > 110) err(`${where}: предложение слишком длинное (${ex.es.length} > 110)`);
  });
}
console.log(`\nГлаголов: ${Object.keys(data).length}, ошибок: ${errors}`);
console.log('Распределение времён:', JSON.stringify(tenseCount));
process.exit(errors ? 1 : 0);
