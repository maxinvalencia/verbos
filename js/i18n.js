// Локализация интерфейса.
//
// Словарь языка — js/locales/<код>.js: плоский объект «ключ → строка». Ключи — устойчивые
// идентификаторы по экрану или модулю (more.sync.title), а не сам текст.
//   t('verbs.found', { verbs: '5 глаголов' })   → строка; {имя} — подстановка
//   tn('verb.examples.legend', { irr: (c) => h('span.irr', c) }) → массив строк и DOM-узлов:
//     подстановкой может быть узел, а <тег>…</тег> оборачивает часть фразы (функцией из params
//     с тем же именем, а <b>, <i>, <small>, <strong>, <em> — одноимённым элементом)
//   Множественное число: значение — объект { one, few, many, other, … } (категории Intl.PluralRules
//   языка), форма выбирается по params.n.
// Каждое предложение — одна запись со своими подстановками: порядок слов в языках разный,
// поэтому фразы не склеиваются из переведённых кусков.
//
// Модули без DOM (движок, проверка ответов, хранилище, синхронизация) этот файл не импортируют:
// они возвращают ключи словаря ({ key, params }), а текст получает интерфейс через tr().
import { LOCALES } from './locales/index.js';
import ru from './locales/ru.js';
import { loadDataLang, setDataLang } from './data/lang.js';
import { typesetDeep } from './typography.js';

export { LOCALES };
/** Эталонный язык: его словарь полный, недостающие в других словарях строки берутся из него. */
export const REFERENCE = 'ru';
/**
 * Коды языков в порядке списка выбора (первый экран, настройки): по самоназванию, как в магазинах приложений —
 * Deutsch, English, Français, Italiano, Polski, Português (Brasil), затем кириллица: Русский, Українська.
 * Порядок записей в js/locales/index.js на список не влияет.
 */
const COLLATOR = new Intl.Collator('und');
export const sortLocales = (locales) => Object.keys(locales).sort((a, b) => COLLATOR.compare(locales[a].name, locales[b].name) || (a < b ? -1 : 1));
export const localeCodes = () => sortLocales(LOCALES);

const dicts = { ru };
let lang = REFERENCE;
let dict = ru;
let rules = null;
const listeners = new Set();

export const getLang = () => lang;
/** Локаль для Intl: числа, даты, плюрализация. */
export const intlLocale = () => LOCALES[lang].intl;

/**
 * Язык по списку предпочтений браузера (navigator.languages): первый доступный —
 * точное совпадение кода или того же языка без региона (pt, pt-PT → pt-BR; uk-UA → uk). Иначе en, если он есть,
 * иначе ru. Код страны вместо кода языка (ua) не угадывается: в navigator.languages его не бывает.
 */
export function detectLang(prefs = [], available = localeCodes()) {
  const codes = available.map((c) => c.toLowerCase());
  const base = (tag) => tag.split('-')[0];
  for (const p of prefs) {
    const tag = String(p || '').toLowerCase().replace('_', '-');
    if (!tag) continue;
    let i = codes.indexOf(tag);
    if (i < 0) i = codes.findIndex((c) => base(c) === base(tag));
    if (i >= 0) return available[i];
  }
  return available.includes('en') ? 'en' : REFERENCE;
}

/**
 * Загрузить словарь языка (из js/locales/<код>.js). Типографика языка (французские неразрывные пробелы
 * перед ? ! : ; и внутри « », js/typography.js) добавляется здесь: в словаре достаточно обычных пробелов.
 */
export async function loadLocale(code) {
  if (!LOCALES[code]) throw new Error(`Unknown locale: ${code}`);
  if (!dicts[code]) dicts[code] = typesetDeep(code, (await import(`./locales/${code}.js`)).default);
  return dicts[code];
}

/**
 * Сменить язык интерфейса. Данные на языке ученика (значения глаголов, переводы примеров, теория —
 * js/data/lang.js) — на том же языке: они загружаются вместе со словарём, и язык меняется, только когда готово всё.
 * Подписчики onLangChange перерисовывают экран.
 */
export async function setLang(code) {
  const [d] = await Promise.all([loadLocale(code), loadDataLang(code)]);
  await setDataLang(code);
  const changed = code !== lang;
  lang = code;
  dict = d;
  rules = null;
  if (changed) for (const fn of [...listeners]) fn(code);
  return code;
}
export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Категория множественного числа для n в текущем языке: one, few, many, other…
 * Для языков с zeroOther в LOCALES ноль — other: по-бразильски «0 verbos», хотя CLDR относит 0 к one.
 */
export function pluralCategory(n) {
  if (n === 0 && LOCALES[lang]?.zeroOther) return 'other';
  rules ||= new Intl.PluralRules(intlLocale());
  return rules.select(n);
}

function entry(key, params) {
  let v = dict[key] ?? ru[key];
  if (v === undefined) {
    console.warn(`i18n: missing key ${key}`);
    return key;
  }
  if (typeof v === 'object') v = v[pluralCategory(Number(params?.n))] ?? v.other;
  return v;
}

/** Строка из словаря с подстановками {имя}. */
export function t(key, params) {
  const s = entry(key, params);
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] == null ? m : String(params[k])));
}

const TAGS = new Set(['b', 'i', 'small', 'strong', 'em']);
const PART = /<(\w+)>([\s\S]*?)<\/\1>|\{(\w+)\}/g;

function parts(str, params) {
  const out = [];
  const push = (v) => {
    if (v == null || v === false) return;
    if (Array.isArray(v)) v.forEach(push);
    else if (typeof v === 'object') out.push(v);
    else if (typeof out[out.length - 1] === 'string') out[out.length - 1] += String(v);
    else if (String(v)) out.push(String(v));
  };
  let last = 0;
  for (const m of str.matchAll(PART)) {
    push(str.slice(last, m.index));
    if (m[1]) {
      const inner = parts(m[2], params);
      const wrap = params[m[1]];
      if (typeof wrap === 'function') push(wrap(inner));
      else if (TAGS.has(m[1])) {
        const el = document.createElement(m[1]);
        el.append(...inner);
        push(el);
      } else push(inner);
    } else push(m[3] in params ? params[m[3]] : m[0]);
    last = m.index + m[0].length;
  }
  push(str.slice(last));
  return out;
}

/** Фраза из словаря с DOM-узлами: массив строк и узлов для h() или append(). */
export function tn(key, params = {}) {
  return parts(entry(key, params), params);
}

/** Текст сообщения от модуля без DOM: { key, params } → строка; строка — как есть; пусто — ''. */
export const tr = (msg) => (!msg ? '' : typeof msg === 'string' ? msg : t(msg.key, msg.params));

// ---------- числа и даты ----------
export const fmtNumber = (n) => Number(n).toLocaleString(intlLocale());
export const fmtDate = (ts, opts) => new Date(ts).toLocaleDateString(intlLocale(), opts);
export const fmtDateTime = (ts, opts) => new Date(ts).toLocaleString(intlLocale(), opts);
