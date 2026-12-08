// Правило перевода фраз (js/phrase.js) для польских переводов примеров.
// Вежливая просьба «Proszę + инфинитив» (Proszę mówić wolniej) годится и для usted, и для ustedes:
// число по переводу не видно. «Ty» — только tú, «wy» — только vosotros: они различаются.
// Подлежащее обычно опускается, поэтому обращение в переводе не ищется (youRe нет): лица 2 и 5 — обращение,
// когда испанская фраза называет usted / ustedes, и в повелительном наклонении.
export default {
  // Группы лиц, которые перевод на этот язык не различает (1 — tú, 2 — usted, 4 — vosotros, 5 — ustedes)
  youGroups: [[2, 5]],
  // Вежливая просьба по-польски — «Proszę…» или «Niech pan / pani / państwo…», в объявлениях «Szanowni…, prosimy…». Без этих слов просьба к нескольким
  // людям — это «wy»: так переведено ustedes, сказанное детям и друзьям («Dzieci, nie wychodźcie…»),
  // и тогда годится и форма vosotros.
  formalRe: /(^|[^\p{L}])(proszę|prosimy|niech|pan|pani|panie|panowie|państwo|państwa|państwu|szanowni|szanowne|szanownych)(?![\p{L}])/iu,
};
