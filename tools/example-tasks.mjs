// Задания на дополнительные примеры: какие времена и лица нужны каждому глаголу.
//   node tools/example-tasks.mjs --plan 7 5        — разбить: частотные глаголы на 7 частей, остальные на 5
//   node tools/example-tasks.mjs --chunk 3 7 5     — текст задания для части 3 при том же разбиении
//   node tools/example-tasks.mjs tener poner       — задание для конкретных глаголов
import { conjugate, personsFor, irregularPersons, PERSONS_SHORT, getVerb, VERBS } from '../js/engine/conjugate.js';
import { BATCH_RE, EXTRA_RE, TOP, listFiles, loadFiles, needs } from './examples-plan.mjs';
import { setDataLang, meaning } from '../js/data/lang.js';

await setDataLang('ru');

const base = loadFiles(listFiles(BATCH_RE));
const done = loadFiles(listFiles(EXTRA_RE));
const total = (inf) => needs(inf, base).reduce((s, x) => s + x.n, 0);

function split(list, k) {
  const sum = list.reduce((s, v) => s + total(v), 0);
  const out = [];
  let cur = [];
  let acc = 0;
  for (const v of list) {
    cur.push(v);
    acc += total(v);
    if (acc >= (sum * (out.length + 1)) / k && out.length < k - 1) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

function chunks(kTop, kRest) {
  const todo = VERBS.map((v) => v.inf).filter((inf) => total(inf) > 0);
  return [...split(todo.filter((v) => TOP.has(v)), kTop), ...split(todo.filter((v) => !TOP.has(v)), kRest)];
}

function describe(inf) {
  const v = getVerb(inf);
  const c = conjugate(inf);
  const t = v.tags || {};
  const lines = [`## ${inf} — ${meaning(inf)} (${v.lvl}, частотность №${v.rank})`];
  const notes = [];
  if (v.refl) notes.push('возвратный: местоимение входит в форму в скобках ([me levanto], [se ha levantado], [levántate])');
  if (t.p3) notes.push('только 3-е лицо (p2 и p5), как gustar: «A mí me [gusta]…»');
  if (t.aux) notes.push('haber: в простых временах — безличное p2 (hay, había, hubo, habrá, habría, haya, hubiera) или вспомогательный глагол, причастие вне скобок: «Cuando llegué, ellos ya [habían] salido»; «hay que». В сложных временах только безличное p2 (ha habido). Лица в паре могут совпадать');
  if (notes.length) lines.push(...notes.map((n) => `Особенности: ${n}`));
  const have = base[inf] || [];
  if (have.length) {
    lines.push('Уже есть (не повторять ситуацию и лексику):');
    for (const e of have) lines.push(`- ${e.t} p${e.p}: ${e.es}`);
  }
  lines.push('Нужно добавить:');
  for (const { t, n } of needs(inf, base)) {
    const ps = personsFor(inf, t, true);
    const irr = irregularPersons(inf, t);
    const taken = have.filter((e) => e.t === t).map((e) => e.p);
    const forms = ps.map((p) => `${p}${irr.includes(p) ? '*' : ''} ${PERSONS_SHORT[p]}: ${c.T[t][p].join(' / ')}`).join(' · ');
    lines.push(`- ${t} ×${n}${taken.length ? ` (лицо p${taken.join(',')} уже занято)` : ''} — ${forms}`);
  }
  return lines.join('\n');
}

const args = process.argv.slice(2);
if (args[0] === '--plan') {
  const cs = chunks(+args[1], +args[2]);
  cs.forEach((c, i) => console.log(`${i + 1}: ${c.length} глаголов, примеров ${c.reduce((s, v) => s + total(v), 0)} — ${c[0]} … ${c.at(-1)}${c.some((v) => done[v]) ? ' (часть уже сделана)' : ''}`));
} else if (args[0] === '--chunk') {
  const cs = chunks(+args[2], +args[3]);
  const c = cs[+args[1] - 1];
  console.log(`Глаголов: ${c.length}, примеров: ${c.reduce((s, v) => s + total(v), 0)}\n`);
  console.log(c.map(describe).join('\n\n'));
} else {
  console.log(args.map(describe).join('\n\n'));
}
