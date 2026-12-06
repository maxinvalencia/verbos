// Проверка ответов и диагностика ошибок.
import { conjugate, conjugateRegular, conjugateNaive, stripAccents, PERSONS, TENSE_IDS } from './engine/conjugate.js';
import { TENSE } from './data/tenses.js';

export function normalize(s) {
  return (s || '')
    .toLowerCase()
    .replace(/[¡!¿?.,;:"«»()…]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SUBJ_RE = /^(yo|t[uú]|[eé]l|ella|usted|ud|nosotr[oa]s|vosotr[oa]s|ell[oa]s|ustedes|uds)\s+/;
export const stripSubject = (s) => s.replace(SUBJ_RE, '');
export const fold = (s) => stripAccents(s).replace(/ü/g, 'u');

function variants(cell, tense) {
  const out = new Set();
  for (const f of cell) {
    out.add(f);
    if (tense === 'impneg') out.add(f.replace(/^no /, ''));
  }
  return [...out];
}

export function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// Где ещё в таблице глагола встречается эта строка
function findInTable(inf, s, cmp) {
  const T = conjugate(inf).T;
  const hits = [];
  for (const t of TENSE_IDS) {
    T[t].forEach((cell, p) => {
      if (cell && variants(cell, t).some((f) => cmp(f, s))) hits.push({ t, p });
    });
  }
  return hits;
}

const tName = (t) => TENSE[t].es;
const pName = (p) => PERSONS[p];

function orthNote(expected, naive) {
  if (/qu[eé]/.test(expected) && /c[eé]/.test(naive)) return 'c → qu перед e, чтобы сохранить звук [к]: busqué, busque.';
  if (/gu[eé]/.test(expected) && /g[eé]/.test(naive)) return 'g → gu перед e, чтобы сохранить звук [г]: llegué, llegue.';
  if (/c[eé]/.test(expected) && /z[eé]/.test(naive)) return 'z → c перед e: empecé, empiece.';
  if (/j[oa]/.test(expected) && /g[oa]/.test(naive)) return 'g → j перед o/a, чтобы сохранить звук [х]: cojo, elija.';
  if (/z[oa]/.test(expected) && /c[oa]/.test(naive)) return 'c → z перед o/a: venzo, venza.';
  if (/y/.test(expected) && !/y/.test(naive)) return 'Безударное i между гласными пишется как y: leyó, cayeron, construyendo.';
  if (/gü/.test(expected)) return 'gu → gü перед e, чтобы u читалась: averigüé.';
  if (/í/.test(expected)) return 'Ударение на í разбивает дифтонг: leíste, oído.';
  return 'Орфографическое изменение основы.';
}

/**
 * Проверка ответа на конкретную ячейку.
 * Возвращает { status: 'correct' | 'accent' | 'wrong', expected, note, typo }
 */
export function checkForm(input, { inf, tense, p, accentMode = 'lenient' }) {
  const cell = conjugate(inf).T[tense][p];
  const expected = cell[0];
  const a = stripSubject(normalize(input));
  const cands = variants(cell, tense);
  const res = { expected, all: cell, input: a };
  if (!a) return { ...res, status: 'wrong', note: 'Пустой ответ.' };
  if (cands.includes(a)) {
    const note = cell.length > 1 && tense === 'subjimp' ? `Обе формы верны: ${cell.join(' / ')}.` : '';
    return { ...res, status: 'correct', note };
  }

  // Совпадает без учёта ударений
  const accentMatch = cands.find((f) => fold(f) === fold(a));
  if (accentMatch) {
    const other = findInTable(inf, a, (f, s) => f === s);
    if (other.length) {
      const o = other[0];
      return { ...res, status: 'wrong', note: `«${a}» — это ${tName(o.t)}, ${pName(o.p)}. Ударение меняет смысл: нужно «${accentMatch}».` };
    }
    if (accentMode === 'lenient') {
      return { ...res, status: 'accent', note: `Почти! Проверьте ударение: «${accentMatch}».` };
    }
    return { ...res, status: 'wrong', note: `Ошибка в ударении: правильно «${accentMatch}».` };
  }

  // Другая форма этого же глагола
  const hits = findInTable(inf, a, (f, s) => fold(f) === fold(s));
  if (hits.length) {
    const sameT = hits.find((h) => h.t === tense);
    const sameP = hits.find((h) => h.p === p);
    if (sameT) return { ...res, status: 'wrong', note: `Это форма для «${pName(sameT.p)}». Нужна форма для «${pName(p)}».` };
    if (sameP) return { ...res, status: 'wrong', note: `Это ${tName(sameP.t)}. Нужно ${tName(tense)}.` };
    return { ...res, status: 'wrong', note: `Это ${tName(hits[0].t)}, ${pName(hits[0].p)}.` };
  }

  // Перерегуляризация
  const reg = conjugateRegular(inf).T[tense][p];
  if (reg && reg.some((f) => fold(f) === fold(a)) && reg[0] !== expected) {
    return { ...res, status: 'wrong', note: `Вы образовали форму по общему правилу, но ${inf} здесь неправильный: «${expected}».` };
  }
  // Орфография
  const nv = conjugateNaive(inf).T[tense][p];
  if (nv && nv.some((f) => fold(f) === fold(a)) && nv[0] !== expected) {
    return { ...res, status: 'wrong', note: 'Орфография: ' + orthNote(expected, nv[0]) };
  }
  // Пропущено местоимение у возвратного
  if (/^(me|te|se|nos|os) /.test(expected) && cands.some((f) => fold(f.replace(/^(me|te|se|nos|os) /, '')) === fold(a))) {
    return { ...res, status: 'wrong', note: 'Возвратный глагол: не забудьте местоимение (me, te, se, nos, os).' };
  }
  if (tense === 'impneg' && cands.some((f) => fold(f.replace(/^no (me |te |se |nos |os )?/, '')) === fold(a.replace(/^no /, '')))) {
    return { ...res, status: 'wrong', note: 'В отрицательном императиве местоимение стоит перед глаголом: «no te levantes».' };
  }
  const dist = Math.min(...cands.map((f) => levenshtein(fold(f), fold(a))));
  if (dist <= 1 || (dist === 2 && expected.length > 7)) {
    return { ...res, status: 'wrong', typo: true, note: 'Похоже на опечатку.' };
  }
  return { ...res, status: 'wrong', note: '' };
}

// Проверка перевода (рус → исп): ввод инфинитива
export function checkInfinitive(input, inf) {
  const a = normalize(input);
  if (a === inf) return { status: 'correct', expected: inf };
  if (fold(a) === fold(inf)) return { status: 'accent', expected: inf, note: `Проверьте ударение: «${inf}».` };
  if (inf.endsWith('se') && a === inf.slice(0, -2)) return { status: 'accent', expected: inf, note: `Это возвратный глагол: «${inf}».` };
  const d = levenshtein(fold(a), fold(inf));
  return { status: 'wrong', expected: inf, typo: d <= 1, note: d <= 1 ? 'Похоже на опечатку.' : '' };
}

// ---------- речь ----------

// Сравнение распознанного текста с ожидаемым: пословное выравнивание (LCS)
/**
 * Пословное сравнение произнесённой фразы с образцом.
 * strict — слова, которые должны совпасть точно, с ударением (сама форма глагола:
 * comieran ≠ comieron, habló ≠ hablo). Остальные слова сравниваются мягче.
 * Берём лучший из первых трёх вариантов распознавания.
 */
export function compareSpeech(alternatives, expected, strict = '') {
  const exp = normalize(expected).split(' ').filter(Boolean);
  const strictSet = new Set(normalize(strict).split(' ').filter(Boolean));
  const expF = exp.map(fold);
  const isStrict = exp.map((w) => strictSet.has(w));
  let best = null;
  for (const alt of alternatives.slice(0, 3)) {
    const raw = normalize(alt).split(' ').filter(Boolean);
    const got = raw.map(fold);
    const same = (i, j) => (isStrict[i]
      ? exp[i] === raw[j]
      : expF[i] === got[j] || (expF[i].length > 4 && levenshtein(expF[i], got[j]) <= 1));
    const m = expF.length;
    const n = got.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = same(i, j) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const ok = new Array(m).fill(false);
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (same(i, j)) { ok[i] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
    }
    // Ошибка в самой форме глагола весит вдвое больше
    let total = 0;
    let got1 = 0;
    for (let k = 0; k < m; k++) {
      const w = isStrict[k] ? 2 : 1;
      total += w;
      if (ok[k]) got1 += w;
    }
    const score = total ? got1 / total : 0;
    if (!best || score > best.score) best = { score, heard: alt, words: exp.map((w, k) => ({ w, ok: ok[k], verb: isStrict[k] })) };
  }
  return best || { score: 0, heard: '', words: exp.map((w) => ({ w, ok: false })) };
}

// ---------- произнесённая форма ----------
export const hasWords = (text, w) => (' ' + text + ' ').includes(' ' + w + ' ');
const formIdx = new Map();
// Все формы глагола → время и лицо, длинные первыми (he hablado раньше he)
export function formIndex(inf) {
  if (formIdx.has(inf)) return formIdx.get(inf);
  const T = conjugate(inf).T;
  const out = [];
  for (const t of TENSE_IDS) {
    for (let q = 0; q < 6; q++) for (const f of T[t][q] || []) out.push({ f: f.replace(/^no /, ''), t, q });
  }
  out.sort((a, b) => b.f.length - a.f.length);
  formIdx.set(inf, out);
  return out;
}

/**
 * Сравнение распознанной речи с нужной формой. Ударение и окончание различают формы
 * (hablo ≠ habló), поэтому проверка строже, чем при вводе:
 *  - ok     — лучший вариант распознавания содержит форму точно; либо её содержит один из
 *             следующих двух, а лучший вариант — не какая-то другая форма этого глагола;
 *  - other  — распознана другая форма этого же глагола ({ other: { f, t, q } });
 *  - accent — совпадает только без учёта ударений (например, este вместо esté);
 *  - no     — не похоже.
 */
export function matchSpokenForm(alts, forms, inf = null) {
  const top = alts.slice(0, 3).map((a) => normalize(a));
  const vars = forms.flatMap((f) => [f, f.replace(/^no /, '')]);
  const exact = (a) => vars.some((x) => hasWords(a, x));
  if (top[0] && exact(top[0])) return { status: 'ok' };
  const other = inf && top[0] ? formIndex(inf).find((x) => !vars.includes(x.f) && hasWords(top[0], x.f)) : null;
  if (other) return { status: 'other', other };
  if (top.slice(1).some(exact)) return { status: 'ok' };
  if (top[0] && vars.some((x) => hasWords(fold(top[0]), fold(x)))) return { status: 'accent' };
  return { status: 'no' };
}
