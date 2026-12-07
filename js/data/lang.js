// Данные на языке ученика: значения глаголов, переводы примеров, теория по временам, правило перевода фраз.
//
// Испанская часть общая для всех языков и импортируется как обычно (js/data/verbs.js, tenses.js, examples.js).
// Часть на языке ученика лежит в js/data/i18n/<файл>.<код>.js (файлы — DATA_FILES) и загружается через import()
// только для выбранного языка: в браузере — setLang() из js/i18n.js перед первой отрисовкой и при смене языка
// (язык данных = язык интерфейса), в Node — await setDataLang('ru') в тестах и скриптах.
// Запасного языка нет: язык предлагается, только если его данные полные (node tools/validate-i18n.mjs).
//
// Модуль без DOM и без i18n.js: его используют phrase.js и планировщик, а в Node — тесты и tools/.
import { TENSES } from './tenses.js';
import { EXAMPLE_COUNT, EXAMPLES_HASH, exampleIndex } from './examples.js';
// Типографика языка (французские неразрывные пробелы): переводы примеров её уже содержат (tools/build-examples.mjs),
// значения глаголов и теория получают её при загрузке
import { typeset, typesetDeep } from '../typography.js';

/** Файлы данных одного языка: js/data/i18n/<имя>.<код>.js. Тот же список — в sw.js (LANG_FILES). */
export const DATA_FILES = ['verbs', 'tenses', 'examples', 'phrase'];
export const dataFiles = (code) => DATA_FILES.map((f) => `js/data/i18n/${f}.${code}.js`);

const loading = new Map(); // код → Promise<данные языка>
let cur = null;

// Маркер времени так, как его видит ученик: «siempre — всегда», «cuando (о будущем) — когда»
const markerText = (es, m) => (typeof m === 'string' ? `${es} — ${m}` : `${es} (${m.note}) — ${m.tr}`);

function build(code, [verbs, tenses, examples, phrase]) {
  const meanings = {};
  for (const line of verbs.default.trim().split('\n')) {
    const i = line.indexOf('|');
    meanings[line.slice(0, i)] = typeset(code, line.slice(i + 1));
  }
  // Переводы идут по порядку предложений: другой отпечаток — перевод сделан для другого набора примеров
  if (examples.HASH !== EXAMPLES_HASH) throw new Error(`examples.${code}.js: built for other examples (${examples.HASH} ≠ ${EXAMPLES_HASH})`);
  const tr = examples.default.split('\n');
  if (tr.length !== EXAMPLE_COUNT) throw new Error(`examples.${code}.js: ${tr.length} translations for ${EXAMPLE_COUNT} examples`);
  const text = {};
  for (const T of TENSES) {
    const x = typesetDeep(code, tenses.default[T.id]);
    text[T.id] = {
      name: x.name,
      what: x.what,
      use: T.use.map((es, i) => ({ t: x.use[i].t, es, tr: x.use[i].tr })),
      form: x.form,
      irr: x.irr,
      markers: T.markers.map((es, i) => markerText(es, x.markers[i])),
      tips: x.tips,
      why: x.why,
    };
  }
  return { code, meanings, examples: tr, tenses: text, phrase: phrase.default };
}

/** Загрузить данные языка (без переключения); повторный вызов берёт уже загруженные. */
export function loadDataLang(code) {
  if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(code)) return Promise.reject(new Error(`Bad language code: ${code}`));
  if (!loading.has(code)) {
    const p = Promise.all(DATA_FILES.map((f) => import(`./i18n/${f}.${code}.js`))).then((mods) => build(code, mods));
    // Не загрузилось (например, без сети) — следующая попытка начнётся заново
    p.catch(() => loading.delete(code));
    loading.set(code, p);
  }
  return loading.get(code);
}

/** Загрузить данные языка и переключиться на них. */
export async function setDataLang(code) {
  cur = await loadDataLang(code);
  return code;
}

const data = () => {
  if (!cur) throw new Error('Data language is not loaded: await setDataLang(code) first');
  return cur;
};

/** Код языка данных; null — ещё не загружен. */
export const dataLang = () => cur?.code ?? null;
/** Значение глагола на языке ученика: «быть (суть, характеристика)». */
export const meaning = (inf) => data().meanings[inf];
/** Перевод примера из js/data/examples.js. */
export const exampleTr = (ex) => data().examples[exampleIndex(ex)];
/** Теория по времени на языке ученика: { name, what, use: [{ t, es, tr }], form, irr, markers, tips, why }. */
export const tenseText = (id) => data().tenses[id];
/** Правило перевода фраз: { youGroups, youRe?, formalRe? } — какие лица по переводу не различить (см. js/phrase.js). */
export const phraseRule = () => data().phrase;
