// Правило перевода фраз (js/phrase.js) для английских переводов примеров.
// По-английски «you» — это и tú, и usted, и vosotros, и ustedes: по переводу примера их не различить,
// а глагол лица не показывает (you speak — hablas, habla, habláis, hablan).
// Касается только обращений (you, your, повелительное наклонение): he, she, we, they различаются и так.
export default {
  // Группы лиц, которые перевод на этот язык не различает (1 — tú, 2 — usted, 4 — vosotros, 5 — ustedes)
  youGroups: [[1, 2, 4, 5]],
  // Обращение в переводе примера: you, your, yours, yourself, yourselves, y’all (и you’re, you’ll…)
  youRe: /(^|[^a-z])(you|your|yours|yourself|yourselves|y['’]all)(?![a-z])/i,
};
