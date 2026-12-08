// Перевод фразы целиком (с языка ученика на испанский) на примерах из базы: сборка из слов и ввод с клавиатуры.
//
// Карточка по-прежнему про форму глагола, поэтому оценка зависит от неё:
// остальная часть фразы сравнивается с образцом и показывается как подсказка, но ошибкой не считается —
// один и тот же смысл можно выразить другими словами и в другом порядке.
// Пояснения (note), как и в js/check.js, — ключ словаря интерфейса с подстановками: { key, params } или null.
import { conjugate, conjugateRegular, conjugateNaive, hasRegularStem } from './engine/conjugate.js';
import { EXAMPLES } from './data/examples.js';
import { IMPERATIVE } from './data/tenses.js';
import { normalize, checkForm, compareSpeech, levenshtein, fold, formIndex } from './check.js';
// Перевод примера и правило про «вы» — из данных языка ученика (js/data/lang.js)
import { exampleTr, phraseRule } from './data/lang.js';

const PUNCT = /[¡!¿?.,;:"«»()…—–]/g;
export const phraseText = (ex) => ex.es.replace(/[[\]]/g, '');
export const phraseForm = (ex) => (ex.es.match(/\[(.+?)\]/) || [])[1] || '';
export const phraseWords = (text) => text.replace(PUNCT, ' ').split(/\s+/).filter(Boolean);
const lc = (w) => w.toLowerCase();

/** Больше слов — плиток слишком много для экрана телефона. */
export const BUILD_MAX_WORDS = 12;
export const canBuild = (ex) => phraseWords(phraseText(ex)).length <= BUILD_MAX_WORDS;

// По переводу не всегда видно, какое обращение в оригинале: по-русски «вы» — это и usted, и vosotros, и ustedes,
// по-английски «you» — ещё и tú, по-немецки «Sie» — usted и ustedes, по-итальянски «voi» — vosotros и ustedes.
// Касается только обращений (лица 1, 2, 4, 5): «она» и «они», she и they различаются и так.
// Правило — данные языка перевода (js/data/i18n/phrase.<язык>.js):
//   youGroups — группы лиц, которые перевод на этот язык не различает: [[2, 4, 5]] у русского,
//               [[1, 2], [4, 5]] у бразильского португальского. Лицо — не больше чем в одной группе;
//               альтернативы лица — остальные лица его группы, лица вне групп перевод различает.
//   youRe     — необязательно: обращение в переводе примера («вы», «you»). Если оно есть, пример не в повелительном
//               наклонении считается обращением, только когда перевод его находит. Языкам, где подлежащее
//               опускается (итальянский, польский, украинский), оно не годится; без youRe перевод не читается.
//   formalRe  — необязательно: слово, без которого в переводе нет вежливой просьбы («Sie» по-немецки).
//               В Испании детям и друзьям говорят vosotros, в Латинской Америке — ustedes: «Niños, no jueguen…».
//               Немец скажет детям «ihr» («Kinder, spielt nicht…»), а не «Sie», и по такому переводу это vosotros.
//               Поэтому повелительное ustedes, в переводе которого formalRe не находится, допускает форму vosotros.
//
// Лица 2 и 5 — это и usted / ustedes, и él, ella / ellos, ellas. «You», «вы» в переводе ещё не значат, что глагол
// в скобках — обращение: «Baja la música, que tu hermana [está estudiando]» — «…your sister is studying».
// Поэтому вне повелительного наклонения пример лица 2 или 5 считается обращением, только если
// испанское предложение само называет usted / ustedes (Ud., Uds.). Обращение «Señor, …» без usted сюда не входит:
// вежливое обращение и его число видны и в переводе («Sir, …», «Сеньор, …»), а подлежащим может быть другое
// («Señor, su perro [está molestando]…»). Лица 1 и 4 (tú, vosotros) — всегда обращение.
const THIRD = new Set([2, 5]);
const FORMAL_RE = /(^|[^\p{L}])(usted|ustedes|uds?)(?![\p{L}])/iu;
const outside = (ex) => ex.es.replace(/\[.*?\]/g, ' ');
/** Группа лица p в правиле языка: [] — перевод это лицо различает. */
export const youGroup = (rule, p) => rule.youGroups.find((g) => g.includes(p)) || [];
/**
 * Лица, которые по переводу примера не отличить от лица самого примера; [] — перевод лицо различает.
 * rule и text — правило и перевод (по умолчанию — из данных языка ученика), чтобы проверить правило любого языка;
 * text нужен, только если в правиле есть youRe или formalRe.
 */
export function youAlternatives(ex, { rule = phraseRule(), text } = {}) {
  const tr = () => text ?? exampleTr(ex);
  // Просьба к нескольким людям на «ты»: перевод читается как vosotros
  if (ex.p === 5 && IMPERATIVE.has(ex.t) && rule.formalRe && !rule.formalRe.test(tr())) return [4];
  const group = youGroup(rule, ex.p);
  if (!group.length) return [];
  if (!IMPERATIVE.has(ex.t)) {
    if (THIRD.has(ex.p) && !FORMAL_RE.test(outside(ex))) return [];
    if (rule.youRe && !rule.youRe.test(tr())) return [];
  }
  return group.filter((q) => q !== ex.p);
}
const msg = (key, params) => (params ? { key, params } : { key });
// В отрицательном императиве «no» — часть формы в таблице, а в примере стоит перед скобками
const core = (f) => f.replace(/^no /, '');
/**
 * Перевод считается неполным, если он заметно короче образца (в словах).
 * Именно короче, а не «непохож»: тот же смысл можно передать другими словами.
 */
export const PHRASE_MIN_LENGTH = 0.6;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Слова, которые в примерах встречаются со строчной буквы не в начале фразы.
// Заглавная у такого слова — только из-за начала предложения, а у имён (Carlos, Madrid) она своя.
let common = null;
function commonWords() {
  if (common) return common;
  common = new Set();
  for (const list of Object.values(EXAMPLES)) {
    for (const e of list) {
      const w = phraseWords(phraseText(e));
      for (let i = 1; i < w.length; i++) if (w[i] === lc(w[i])) common.add(w[i]);
    }
  }
  return common;
}

// Где в списке слов стоит последовательность seq (без учёта регистра); -1 — нет
function indexOfSeq(list, seq) {
  for (let i = 0; i + seq.length <= list.length; i++) {
    if (seq.every((w, k) => lc(list[i + k]) === w)) return i;
  }
  return -1;
}

// Форма, которую показываем как правильную: та, что в примере (у subjuntivo их две: -ra и -se)
function shownForm(ex, inf) {
  const cell = conjugate(inf).T[ex.t][ex.p] || [];
  const f = lc(phraseForm(ex));
  return cell.includes(f) ? f : cell[0] || f;
}

/**
 * Плитки для сборки фразы: слова образца и до трёх лишних — слова из неверных форм того же глагола.
 * Лишние формы подобраны так, чтобы по переводу они были точно неверны:
 * форма «по правилу» у неправильного глагола, орфографическая ошибка, другое лицо.
 * Соседние времена не берём: «я поговорил» — это и hablé, и he hablado.
 */
export function phraseBank(ex, inf, { vosotros = true } = {}) {
  const form = phraseWords(phraseForm(ex)).map(lc);
  const raw = phraseWords(phraseText(ex));
  const at = indexOfSeq(raw, form);
  const known = commonWords();
  // Заглавная буква не должна подсказывать первое слово и выдавать форму глагола среди лишних
  const answer = raw.map((w, i) => ((at >= 0 && i >= at && i < at + form.length) || known.has(lc(w)) ? lc(w) : w));

  const T = conjugate(inf).T;
  // Обращения, которые по переводу не различить: их формы — тоже не ошибка, даже если совпадают с формой
  // другого лица (tenga — и yo, и usted; по-английски «you» — ещё и tú)
  const same = youAlternatives(ex);
  const fits = new Set([ex.p, ...same].flatMap((q) => T[ex.t][q] || []));
  const wrong = [];
  const add = (f) => {
    if (f && !fits.has(f) && !wrong.includes(f)) wrong.push(f);
  };
  if (hasRegularStem(inf)) {
    add(conjugateRegular(inf).T[ex.t]?.[ex.p]?.[0]);
    add(conjugateNaive(inf).T[ex.t]?.[ex.p]?.[0]);
  }
  for (const q of shuffle([0, 1, 2, 3, 4, 5])) {
    if (q === ex.p || same.includes(q) || (q === 4 && !vosotros)) continue;
    add(T[ex.t][q]?.[0]);
  }
  const have = new Set(answer.map(lc));
  const extra = [];
  for (const f of wrong) {
    for (const w of phraseWords(f)) {
      if (extra.length < 3 && !have.has(w) && !extra.includes(w)) extra.push(w);
    }
  }
  return { answer, form, extra, expected: shownForm(ex, inf), tiles: shuffle([...answer, ...extra]) };
}

/** Проверка собранной фразы. chosen — слова в выбранном порядке. */
export function checkBuilt(chosen, bank, ex, inf) {
  const got = chosen.map(lc);
  const ref = bank.answer.map(lc);
  const base = { expected: bank.expected, note: null };
  if (got.join(' ') === ref.join(' ')) return { ...base, status: 'correct' };
  const formOk = indexOfSeq(got, bank.form) >= 0 && !got.some((w) => bank.extra.includes(w));
  if (formOk) {
    const sameWords = [...got].sort().join(' ') === [...ref].sort().join(' ');
    return { ...base, status: 'accent', note: msg(sameWords ? 'phrase.order' : 'phrase.incomplete') };
  }
  // Какую форму глагола собрали вместо нужной
  const verbWords = new Set([...bank.form, ...bank.extra]);
  const tried = got.filter((w) => verbWords.has(w)).join(' ');
  const r = tried ? checkForm(tried, { inf, tense: ex.t, p: ex.p }) : null;
  return { ...base, status: 'wrong', note: r?.note || (tried ? null : msg('phrase.noVerb')) };
}

// Какую форму глагола человек написал во фразе: точное совпадение с нужной, затем любая
// известная форма этого глагола (самая длинная: «he hablado» раньше «he»), затем самое похожее слово.
function findAttempt(words, inf, cell) {
  cell = [...new Set([...cell, ...cell.map(core)])];
  const forms = new Map(formIndex(inf).map((x) => [x.f, x]));
  let best = null;
  const take = (text, rank, n) => {
    if (!best || rank < best.rank || (rank === best.rank && n > best.n)) best = { text, rank, n };
  };
  for (let n = 1; n <= 4; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const g = words.slice(i, i + n).join(' ');
      if (cell.includes(g)) take(g, 0, n);
      else if (forms.has(g)) take(g, 1, n);
      else {
        for (const f of cell) {
          if (f.split(' ').length !== n) continue;
          const d = levenshtein(fold(f), fold(g));
          if (d <= Math.max(2, Math.floor(f.length / 3))) take(g, 2 + d, n);
        }
      }
    }
  }
  return best?.text || '';
}

/**
 * Проверка перевода, набранного целиком.
 * status: correct | accent | wrong — как у checkForm, по форме глагола;
 *         person — фраза-обращение, время верное, а лицо другое, которое по переводу не различить
 *                  (одна группа youGroups: по-русски «вы» — usted / vosotros / ustedes), в поле person.
 * score — насколько фраза совпала с образцом (0…1), words — слова образца с отметкой, найдено ли слово;
 * formExact — форма глагола написана точно; partial — форма верная, но переведена только часть фразы.
 */
export function checkPhrase(input, ex, inf, { accentMode = 'lenient' } = {}) {
  const { t: tense, p } = ex;
  const T = conjugate(inf).T;
  const cell = T[tense][p] || [];
  const shown = shownForm(ex, inf);
  const a = normalize(input);
  const ref = normalize(phraseText(ex));
  const none = { expected: shown, attempted: '', typo: false, score: 0, exact: false, formExact: false, partial: false };
  if (!a) return { ...none, status: 'wrong', note: msg('check.empty'), words: compareSpeech([''], ref, shown).words };

  const attempted = findAttempt(a.split(' '), inf, cell);
  if (!attempted) {
    const cmp = compareSpeech([a], ref, shown);
    return { ...none, status: 'wrong', note: msg('phrase.noForm', { inf }), score: cmp.score, words: cmp.words };
  }
  const fr = checkForm(attempted, { inf, tense, p, accentMode });
  const okForm = fr.status !== 'wrong';
  // Форма засчитана, но отличается от образца (другой верный вариант или без ударения) —
  // остальную фразу сравниваем так, будто в образце стоит она
  const refForm = core(normalize(phraseForm(ex)));
  const att = core(attempted);
  const target = okForm && att !== refForm ? (' ' + ref + ' ').replace(' ' + refForm + ' ', ' ' + att + ' ').trim() : ref;
  const cmp = compareSpeech([a], target, okForm ? att : refForm);
  const own = cell.find((f) => core(f) === att);
  const out = {
    expected: okForm && own ? own : shown,
    attempted,
    typo: !!fr.typo,
    score: cmp.score,
    words: cmp.words,
    exact: cmp.score === 1,
    formExact: fr.status === 'correct',
    partial: false,
    note: fr.note || null,
  };
  if (!okForm) {
    const q = youAlternatives(ex).find((x) => T[tense][x]?.some((f) => core(f) === att));
    return { ...out, status: q != null ? 'person' : 'wrong', person: q };
  }
  if (fr.status === 'correct' && a.split(' ').length < PHRASE_MIN_LENGTH * target.split(' ').length) {
    return { ...out, status: 'accent', partial: true, note: msg('phrase.partial') };
  }
  return { ...out, status: fr.status };
}

// Обращение, названное в самом испанском предложении (tú, usted, vosotros, vuestro…): тогда лицо видно и без перевода
const ADDRESS_RE = /(^|[^\p{L}])(tú|usted|ustedes|uds?|vosotr[oa]s|vuestr[oa]s?)(?![\p{L}])/iu;

/**
 * Пример с пропуском (испанская фраза видна, глагол — нет): ответ неверен для лица примера,
 * но это верная форма другого обращения, которое по переводу не различить (та же группа youGroups), а в испанской фразе
 * обращение не названо. Тогда это не ошибка: экран один раз просит нужное лицо. Возвращает это лицо или null.
 */
export function clozeYouPerson(input, ex, inf, { accentMode = 'lenient' } = {}) {
  if (ADDRESS_RE.test(outside(ex))) return null;
  const T = conjugate(inf).T;
  if (checkForm(input, { inf, tense: ex.t, p: ex.p, accentMode }).status !== 'wrong') return null;
  return youAlternatives(ex).find((q) => T[ex.t][q] && checkForm(input, { inf, tense: ex.t, p: q, accentMode }).status !== 'wrong') ?? null;
}
