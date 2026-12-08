// Типографика языка ученика: пробелы, которые переводчик пишет обычными, а показывать надо неразрывными,
// и апостроф внутри слова.
//
// Французский: перед ? ! ; и внутри « » — узкий неразрывный пробел (U+202F), перед двоеточием — неразрывный
// (U+00A0). Переводчики пишут обычный пробел («Vous parlez anglais ?»): иначе знак переносится на новую строку
// один. Пробела нет — не добавляем (10:30, URL); уже неразрывный — приводим к нужному.
//
// Применяется при сборке переводов примеров (tools/build-examples.mjs) и при загрузке словаря и теории
// (js/i18n.js, js/data/lang.js), поэтому в исходниках языка достаточно обычных пробелов.
// Модуль без DOM: его используют и браузер, и Node.
export const NNBSP = ' ';
export const NBSP = ' ';
const SP = '[ \\u00A0\\u202F]+';
const FR = [
  [new RegExp(`${SP}([?!;])`, 'g'), `${NNBSP}$1`],
  [new RegExp(`${SP}:`, 'g'), `${NBSP}:`],
  [new RegExp(`«${SP}`, 'g'), `«${NNBSP}`],
  [new RegExp(`${SP}»`, 'g'), `${NNBSP}»`],
];
const frenchSpaces = (s) => FR.reduce((t, [re, to]) => t.replace(re, to), s);

// Апостроф внутри слова — типографский: don’t, j’ai, l’acqua, пам’ятати. Переводчики пишут прямой ('),
// а словарь интерфейса набран типографским; без этого на одном экране стояли бы оба.
// Только между буквами: кавычки, 'rock 'n' roll' и атрибуты HTML (href='…') не затрагиваются.
const apostrophe = (s) => s.replace(/(\p{L})'(?=\p{L})/gu, '$1’');

/** Правила по языкам: код → функция строка → строка. Языка нет — текст не меняется. */
const RULES = {
  fr: (s) => apostrophe(frenchSpaces(s)),
  en: apostrophe, uk: apostrophe, it: apostrophe, de: apostrophe, pl: apostrophe, 'pt-BR': apostrophe,
};

/** Текст на языке code с типографикой этого языка. */
export const typeset = (code, s) => (RULES[code] && typeof s === 'string' ? RULES[code](s) : s);
/** Есть ли у языка свои правила (иначе текст можно не обходить). */
export const hasTypography = (code) => !!RULES[code];
/** Значения объекта (словаря, теории) с типографикой языка: строки, массивы и вложенные объекты. */
export function typesetDeep(code, v) {
  if (!hasTypography(code)) return v;
  if (typeof v === 'string') return typeset(code, v);
  if (Array.isArray(v)) return v.map((x) => typesetDeep(code, x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typesetDeep(code, x)]));
  return v;
}
