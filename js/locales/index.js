// Доступные языки интерфейса: код → самоназвание и локаль для Intl (числа, даты, плюрализация).
// Словарь языка лежит в js/locales/<код>.js, данные на этом языке (значения глаголов, переводы примеров, теория) —
// в js/data/i18n/*.<код>.js. Язык добавляется сюда, только когда готово всё (node tools/validate-i18n.mjs);
// sw.js кэширует файлы выбранного языка сам. zeroOther: ноль берёт форму other, а не one, как в CLDR (pt-BR).
export const LOCALES = {
  ru: { name: 'Русский', intl: 'ru-RU' },
  en: { name: 'English', intl: 'en-US' },
  uk: { name: 'Українська', intl: 'uk-UA' },
  de: { name: 'Deutsch', intl: 'de-DE' },
  fr: { name: 'Français', intl: 'fr-FR' },
  it: { name: 'Italiano', intl: 'it-IT' },
  pl: { name: 'Polski', intl: 'pl-PL' },
  'pt-BR': { name: 'Português (Brasil)', intl: 'pt-BR', zeroOther: true },
};
