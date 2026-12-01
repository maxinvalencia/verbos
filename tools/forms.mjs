// Печатает таблицу спряжения глаголов: node tools/forms.mjs hablar tener ...
import { conjugate, TENSE_IDS, PERSONS_SHORT, personsFor } from '../js/engine/conjugate.js';
for (const inf of process.argv.slice(2)) {
  const c = conjugate(inf);
  console.log(`\n=== ${inf} (pp: ${c.pp}, ger: ${c.ger}) ===`);
  for (const t of TENSE_IDS) {
    const ps = personsFor(inf, t, true);
    if (!ps.length) continue;
    console.log(`${t.padEnd(9)} ` + ps.map((p) => `${p}:${c.T[t][p].join('/')}`).join(' | '));
  }
}
