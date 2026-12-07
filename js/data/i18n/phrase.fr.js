// Правило перевода фраз (js/phrase.js) для французских переводов примеров.
// По-французски «vous» — это и usted, и vosotros, и ustedes: по переводу примера их не различить
// (vous parlez — habla, habláis, hablan; parlez ! — hable, hablad, hablen). «Tu» — только tú.
// Обращение в переводе не ищется (youRe нет): лица 1 и 4 — всегда обращение, лица 2 и 5 — когда испанская фраза
// называет usted / ustedes, и в повелительном наклонении.
export default {
  // Группы лиц, которые перевод на этот язык не различает (1 — tú, 2 — usted, 4 — vosotros, 5 — ustedes)
  youGroups: [[2, 4, 5]],
};
