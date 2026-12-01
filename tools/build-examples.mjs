// Собирает data-src/examples/batch-*.json и extra-*.json в js/data/examples.js
// Запуск: node tools/build-examples.mjs          (--base — только batch-*.json)
import { writeFileSync } from 'node:fs';
import { VERBS, TENSE_IDS } from '../js/engine/conjugate.js';
import { BATCH_RE, EXTRA_RE, listFiles, loadFiles, target } from './examples-plan.mjs';

const files = [...listFiles(BATCH_RE), ...(process.argv.includes('--base') ? [] : listFiles(EXTRA_RE))];
const all = loadFiles(files);

const out = {};
const missing = [];
let n = 0;
let short = 0;
for (const v of VERBS) {
  const list = (all[v.inf] || []).map((e, i) => ({ ...e, i }));
  if (!list.length) { missing.push(v.inf); continue; }
  // Порядок: по временам (как в учебной последовательности), внутри времени — как в исходниках
  list.sort((a, b) => TENSE_IDS.indexOf(a.t) - TENSE_IDS.indexOf(b.t) || a.i - b.i);
  out[v.inf] = list.map(({ es, ru, t, p }) => [es, ru, t, p]);
  n += list.length;
  for (const t of TENSE_IDS) if (list.filter((e) => e.t === t).length < target(v.inf, t)) short++;
}

// Компактный формат: [es, ru, t, p] → { es, ru, t, p } при загрузке
const body = Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
writeFileSync(
  new URL('../js/data/examples.js', import.meta.url),
  `// Сгенерировано tools/build-examples.mjs — не редактировать вручную.
// Исходники: data-src/examples/*.json. Формат: { инфинитив: [{ es: 'предложение с [формой]', ru, t: время, p: лицо }] }
const RAW = {
${body}
};
export const EXAMPLES = {};
for (const inf in RAW) EXAMPLES[inf] = RAW[inf].map(([es, ru, t, p]) => ({ es, ru, t, p }));
export const EXAMPLE_COUNT = ${n};
`,
);
console.log(`Файлов: ${files.length}, примеров: ${n}, глаголов с примерами: ${Object.keys(out).length}/${VERBS.length}`);
if (missing.length) console.log(`Без примеров (${missing.length}): ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? '…' : ''}`);
if (short) console.log(`Пар «глагол + время» ниже цели: ${short} (node tools/validate-extra.mjs --all)`);
