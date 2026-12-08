// Планировщик: какие карточки показывать сегодня, сколько новых, в каком порядке и каким упражнением.
//
// Карточки:
//   m:<inf>          — значение глагола (испанский ⇄ русский)
//   c:<inf>:<tense>  — спряжение глагола в конкретном времени (лицо выбирается при каждом показе)

import { VERBS, BY_INF, personsFor, irregularPersons, hasTense, getVerb } from './engine/conjugate.js';
import { TENSES, TENSE } from './data/tenses.js';
import { EXAMPLES } from './data/examples.js';
import { state, save, today, endOfToday, dayQuota, dayKey, dayCounted, deviceId } from './store.js';
import { review, currentR, DAY } from './fsrs.js';
import { canRecognize, canSpeak } from './speech.js';
import { logAnswer, F } from './log.js';
import { canBuild } from './phrase.js';
import { isLockedVerb, isLockedTense } from './pro.js';

export const LEECH_LAPSES = 6;
export const MASTERED_S = 21; // стабильность ≥ 21 дня — «выучено»

export const idM = (inf) => `m:${inf}`;
export const idC = (inf, t) => `c:${inf}:${t}`;
export function parseId(id) {
  const [kind, inf, tense] = id.split(':');
  return { kind, inf, tense };
}

const rand = (n) => Math.floor(Math.random() * n);
export const pick = (arr) => arr[rand(arr.length)];
export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function weighted(pairs) {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of pairs) {
    r -= w;
    if (r <= 0) return v;
  }
  return pairs[pairs.length - 1][0];
}

// ---------- состояние глаголов ----------
export const isIntroduced = (inf) => !!state.verbs[inf]?.intro;
export const isActive = (inf) => isIntroduced(inf) && !state.verbs[inf].susp;
export const unlockedTenses = () => TENSES.filter((t) => state.unlocked.includes(t.id)).map((t) => t.id);
// Pro: без него новое (глаголы, времена, карточки) берётся только из бесплатной части. Уже начатые карточки
// за границей повторяются как раньше (dueCards их не фильтрует) — прогресс прежних пользователей не пропадает.
const openTenses = () => unlockedTenses().filter((t) => !isLockedTense(t));

function cardActive(id) {
  const { kind, inf, tense } = parseId(id);
  if (!BY_INF[inf] || !isActive(inf)) return false;
  return kind === 'm' || (state.unlocked.includes(tense) && hasTense(inf, tense));
}

// К повторению — всё, чей срок наступает до конца сегодняшнего дня:
// карточка с интервалом 1 день, пройденная вчера вечером, попадёт в утреннее занятие.
export function dueCards(now = Date.now()) {
  const out = [];
  const cutoff = endOfToday(now);
  for (const [id, c] of Object.entries(state.cards)) {
    if (c.due <= cutoff && cardActive(id)) out.push({ id, r: currentR(c, now) });
  }
  out.sort((a, b) => a.r - b.r);
  return out.map((x) => x.id);
}

export function budget() {
  const d = today();
  const s = state.settings;
  return {
    verbs: Math.max(0, s.newVerbsPerDay + (d.bonusV || 0) - d.newV),
    cards: Math.max(0, s.newCardsPerDay + (d.bonusC || 0) - d.newC),
  };
}

export function nextNewVerbs(n = 5) {
  const out = [];
  for (const v of VERBS) {
    if (!state.verbs[v.inf] && !isLockedVerb(v.inf)) out.push(v.inf);
    if (out.length >= n) break;
  }
  return out;
}

// Карточки «новое время для уже знакомого глагола»
export function gapCards(limit = 50) {
  const tenses = openTenses();
  const out = [];
  for (const v of VERBS) {
    if (!isActive(v.inf) || isLockedVerb(v.inf)) continue;
    for (const t of tenses) {
      const id = idC(v.inf, t);
      if (state.cards[id] || !hasTense(v.inf, t)) continue;
      out.push({ id, inf: v.inf, tense: t, score: v.rank + 15 * TENSE[t].order });
    }
  }
  out.sort((a, b) => a.score - b.score);
  return out.slice(0, limit);
}

export function firstTenseFor(inf) {
  return openTenses().find((t) => hasTense(inf, t)) || 'pres';
}

// ---------- сборка занятия ----------
let seq = 0;
const item = (o) => ({ key: ++seq, retry: 0, step: 0, ...o });

function itemForCard(id, isNew = false) {
  const { kind, inf, tense } = parseId(id);
  return item({ id, kind, inf, tense, isNew });
}

export function buildSession(size = state.settings.sessionSize) {
  const now = Date.now();
  const due = dueCards(now);
  const b = budget();
  let newSlots = Math.min(b.cards, Math.max(Math.ceil(size * 0.3), size - due.length));
  if (due.length > size * 3) newSlots = Math.min(newSlots, 2);
  newSlots = Math.max(0, newSlots);

  // Новые: чередуем «новый глагол» и «новое время для знакомого глагола»
  const newGroups = [];
  const verbs = nextNewVerbs(b.verbs);
  const gaps = gapCards(newSlots);
  let vi = 0;
  let gi = 0;
  let used = 0;
  let turn = 0;
  while (used < newSlots && (vi < verbs.length || gi < gaps.length)) {
    const wantVerb = (turn++ % 2 === 0 || gi >= gaps.length) && vi < verbs.length && newSlots - used >= 2;
    if (wantVerb) {
      const inf = verbs[vi++];
      const t = firstTenseFor(inf);
      newGroups.push([
        item({ kind: 'intro', inf, tense: t }),
        itemForCard(idM(inf), true),
        itemForCard(idC(inf, t), true),
      ]);
      used += 2;
    } else if (gi < gaps.length) {
      const g = gaps[gi++];
      newGroups.push([itemForCard(g.id, true)]);
      used += 1;
    } else break;
  }

  const reviewCount = Math.max(0, size - used);
  const reviews = shuffle(due.slice(0, reviewCount)).map((id) => itemForCard(id));

  // Новые группы равномерно распределяем по занятию; внутри группы: знакомство → значение → (позже) спряжение
  const queue = [...reviews];
  const gap = Math.max(1, Math.floor(queue.length / (newGroups.length + 1)));
  newGroups.forEach((g, i) => {
    const pos = Math.min(queue.length, i * gap + Math.min(2, gap));
    if (g.length === 3) {
      queue.splice(pos, 0, g[0], g[1]);
      queue.splice(Math.min(queue.length, pos + 2 + 2), 0, g[2]);
    } else queue.splice(pos, 0, g[0]);
  });
  return spreadVerbs(queue);
}

// Не ставим один глагол два раза подряд (кроме знакомства → карточка значения)
export function spreadVerbs(queue) {
  const q = [...queue];
  for (let i = 1; i < q.length; i++) {
    if (q[i].inf === q[i - 1].inf && q[i - 1].kind !== 'intro') {
      const j = q.findIndex((x, k) => k > i && x.inf !== q[i - 1].inf && x.kind !== 'm' && (k + 1 >= q.length || q[k + 1].inf !== q[i].inf));
      if (j > 0) [q[i], q[j]] = [q[j], q[i]];
    }
  }
  return q;
}

export function sessionStats() {
  const now = Date.now();
  const due = dueCards(now).length;
  const b = budget();
  // Новый глагол занимает две новые карточки (значение и время): с остатком в одну его не будет
  const newVerbs = Math.min(b.verbs, nextNewVerbs(b.verbs).length, Math.floor(b.cards / 2));
  const gaps = gapCards(b.cards).length;
  return { due, newVerbs, gaps, budget: b };
}

// День без долгов засчитывается в серию: нечего повторять, нет новых глаголов и новых форм —
// значит, всё на сегодня сделано, даже если ответов меньше dayQuota(). Отметка done в дне
// (на другом устройстве её тоже видно: при объединении берётся «или»). Возвращает, засчитан ли день.
// Вызывается при открытии «Сегодня» и после занятия.
export function settleDay() {
  if (dayCounted(dayKey())) return true;
  if (!state.onboarded) return false;
  const st = sessionStats();
  if (st.due || st.newVerbs || st.gaps) return false;
  today().done = 1;
  save();
  // Как при пороговом ответе в record(): магазинная сборка перестраивает напоминания о серии
  globalThis.dispatchEvent?.(new Event('verbos:day-counted'));
  return true;
}
globalThis.addEventListener?.('verbos:session-end', () => settleDay());

// ---------- выбор упражнения ----------
function exOn(key) {
  return state.settings.ex[key] !== false;
}
const speakOn = () => canRecognize() && exOn('speak') && Date.now() > (state.speakOffUntil || 0);
const listenOn = () => canSpeak() && exOn('listen');

export function exampleFor(inf, tense, p = null) {
  const list = (EXAMPLES[inf] || []).filter((e) => e.t === tense
    && (state.settings.vosotros || e.p !== 4)
    && (p == null || e.p === p));
  return list.length ? pick(list) : null;
}

// Подходит ли глагол для общих контекстных фраз этого времени
export function contextOk(inf, tense) {
  const tags = getVerb(inf).tags || {};
  if (tags.noctx || tags.p3) return false;
  if (personsFor(inf, tense, true).length <= 2) return false;
  return !!TENSE[tense].frames?.length;
}
export const examplesOf = (inf) => EXAMPLES[inf] || [];

export function pickPerson(inf, tense, avoid = -1) {
  let ps = personsFor(inf, tense, state.settings.vosotros);
  if (!ps.length) ps = personsFor(inf, tense, true);
  const pool = ps.length > 1 ? ps.filter((p) => p !== avoid) : ps;
  const irr = irregularPersons(inf, tense).filter((p) => pool.includes(p));
  if (irr.length && Math.random() < 0.5) return pick(irr);
  return pick(pool);
}

/**
 * Определяет упражнение для элемента очереди.
 * Возвращает { ex, p?, example? }
 */
// Упражнения на примере из базы: лицо берётся из примера
const EXAMPLE_EX = new Set(['cloze', 'build', 'translate']);

export function chooseExercise(it) {
  const card = state.cards[it.id];
  if (it.kind === 'm') {
    if (it.isNew && !it.step) return { ex: 'm-choice-es' };
    if (it.retry) return { ex: it.retry > 1 ? 'm-choice-ru' : 'm-type' };
    if (it.step) return { ex: 'm-type' };
    if (!card || card.s < 2) return { ex: card && card.reps >= 2 ? pick(['m-choice-ru', 'm-type']) : pick(['m-choice-es', 'm-choice-ru']) };
    const opts = [['m-type', 3], ['m-choice-ru', 1]];
    if (listenOn()) opts.push(['m-listen', 1.5]);
    if (speakOn()) opts.push(['m-speak', 1]);
    return { ex: weighted(opts) };
  }

  // Повтор после ошибки — та же форма; следующий плановый показ — тоже она, пока не будет верного ответа
  const missed = card?.missP != null && personsFor(it.inf, it.tense, true).includes(card.missP) ? card.missP : null;
  const p = it.retry && it.p != null ? it.p : missed ?? pickPerson(it.inf, it.tense, card?.lp ?? -1);
  if (it.isNew && !it.step) return { ex: 'choice', p };
  if (it.retry) return { ex: it.retry > 1 ? 'choice' : 'type', p };
  if (it.step) return { ex: 'type', p };
  if (!card || card.s < 2) return { ex: weighted([['choice', 1], ['type', exOn('type') ? 2 : 0.01]]), p };

  // Зрелые карточки — в основном активное воспроизведение; узнавание (analyze) реже и с пониженной оценкой
  const example = exampleFor(it.inf, it.tense, missed);
  const opts = [['type', exOn('type') ? 3 : 0.2]];
  if (exOn('context') && contextOk(it.inf, it.tense)) opts.push(['context', 2]);
  if (exOn('cloze') && example) opts.push(['cloze', 3]);
  // Перевод фразы целиком: то же воспроизведение формы, но внутри предложения
  if (exOn('translate') && example) opts.push(['translate', 2]);
  if (exOn('build') && example && canBuild(example)) opts.push(['build', 1.5]);
  if (listenOn()) opts.push(['listen', 1.5]);
  if (speakOn()) opts.push(['speak', 1]);
  if (exOn('analyze')) opts.push(['analyze', 0.7]);
  const ex = weighted(opts);
  if (EXAMPLE_EX.has(ex)) return { ex, p: example.p, example };
  return { ex, p };
}

// ---------- запись результата ----------
// grade: 1 — забыл, 2 — с трудом, 3 — хорошо, 4 — легко
export function record(it, grade, ms = 0, { free = false, hinted = false, override = false } = {}) {
  const now = Date.now();
  const d = today();
  d.n += 1;
  // День только что засчитан в серию: магазинная сборка сразу переносит вечернее напоминание о серии на завтра
  // (итог занятия для этого поздно — из приложения могут уйти посреди занятия)
  if (d.n === dayQuota() && !d.done) globalThis.dispatchEvent?.(new Event('verbos:day-counted'));
  if (grade > 1) d.ok += 1;
  d.ms += Math.min(ms, 60000);
  // Свои счётчики устройства [n, ok, ms]: при объединении ответы с разных устройств складываются (mergeProgress)
  const by = (d.by ??= {});
  const mine = by[deviceId()] ??= [0, 0, 0];
  mine[0] += 1;
  if (grade > 1) mine[1] += 1;
  mine[2] += Math.min(ms, 60000);

  let card = state.cards[it.id];
  const wasNew = !card || !card.reps;
  const update = !it.retry && (!free || (card && card.due <= now));
  // Журнал ответов: история рядом с итоговым состоянием карточки (расписание от него не зависит)
  const row = {
    t: now,
    id: it.id,
    g: grade,
    ex: it.ex || undefined,
    p: it.kind === 'c' && it.p != null ? it.p : undefined,
    ms: Math.round(Math.min(ms, 60000)),
    el: card?.last ? Math.round(((now - card.last) / DAY) * 100) / 100 : undefined,
    f: (update ? F.SCHED : 0) | (it.retry ? F.RETRY : 0) | (wasNew ? F.NEW : 0) | (hinted ? F.HINT : 0) | (override ? F.OVERRIDE : 0) | (free ? F.FREE : 0),
  };
  logAnswer(row);
  if (update) {
    if (wasNew) d.newC += 1;
    card = review(card || {}, grade, now, state.settings.retention);
    // Первый день новой карточки: следующая проверка — завтра (кроме «Уже знаю»)
    if (card.reps <= 2 && !card.lapses && grade < 4 && card.due > now + DAY) {
      card.due = now + DAY;
      card.ivl = 1;
    }
    // Серия верных ответов подряд: после 3 карточка перестаёт считаться «трудной»
    card.streak = grade > 1 ? (card.streak || 0) + 1 : 0;
    if (grade === 1 && (card.lapses || 0) >= LEECH_LAPSES) card.leech = true;
    if (card.leech && card.streak >= 3) delete card.leech;
    if (it.p != null) {
      card.lp = it.p;
      if (grade === 1) card.missP = it.p;
      else if (card.missP === it.p) delete card.missP;
    }
    state.cards[it.id] = card;
  }
  save();
  return card;
}

export function introduceVerb(inf) {
  if (!state.verbs[inf]) {
    state.verbs[inf] = { intro: Date.now() };
    today().newV += 1;
    save();
  }
}

export function markTenseSeen(t) {
  if (!state.seenTenses[t]) {
    state.seenTenses[t] = Date.now();
    save();
  }
}

// Оценка по ответу. «Легко» (4) автоматически не ставится: быстрый ответ ещё не значит,
// что форма прочно запомнилась, а завышенная оценка отодвигает повтор на месяцы.
// Узнавание (выбор из вариантов, «узнайте форму») — слабее воспроизведения, поэтому «с трудом» (2).
export function gradeFor({ status, ms, choice = false, hinted = false, override = false, slowMs = 20000 }) {
  if (status === 'wrong' && !override) return 1;
  if (override || hinted || status === 'accent') return 2;
  if (choice) return 2;
  // slowMs — после какого времени ответ считается трудным (на целую фразу времени нужно больше)
  if (ms > slowMs) return 2;
  return 3;
}

// После ответа: что вставить обратно в очередь
export function requeue(queue, it, grade) {
  if (grade === 1 && it.retry < 2) {
    const pos = Math.min(queue.length, 3 + rand(3));
    queue.splice(pos, 0, { ...it, key: ++seq, retry: it.retry + 1, isNew: false });
  } else if (it.isNew && !it.step && grade > 1) {
    // Закрепление нового: ещё одно извлечение позже в этом же занятии
    const pos = Math.min(queue.length, 5 + rand(4));
    queue.splice(pos, 0, { ...it, key: ++seq, step: 1, isNew: false });
  }
}

// ---------- свободная тренировка ----------
// Без Pro закрытые глаголы и времена в тренировку не попадают, даже уже начатые.
// trial — пробная тренировка одного закрытого времени (tenses из одного элемента): его пропускаем.
// Элементы — practice: карточек record() для них не создаёт (free и карточки нет).
export function buildPractice({ tenses, verbs, count = 20, exercises = ['type'], trial = false }) {
  const pass = trial && tenses.length === 1 ? tenses[0] : null;
  const pool = [];
  for (const inf of verbs) {
    if (isLockedVerb(inf)) continue;
    for (const t of tenses) if (hasTense(inf, t) && (t === pass || !isLockedTense(t))) pool.push([inf, t]);
  }
  const out = [];
  let bag = [];
  while (out.length < count && pool.length) {
    if (!bag.length) bag = shuffle(pool);
    const [inf, t] = bag.pop();
    out.push(item({ id: idC(inf, t), kind: 'c', inf, tense: t, practice: true, exChoices: exercises }));
  }
  return spreadVerbs(out);
}

export function choosePracticeExercise(it) {
  let ex = pick(it.exChoices);
  const p = pickPerson(it.inf, it.tense);
  if (EXAMPLE_EX.has(ex)) {
    let example = exampleFor(it.inf, it.tense);
    // Длинную фразу из плиток не собрать — ищем покороче
    if (ex === 'build' && example && !canBuild(example)) {
      example = pick((EXAMPLES[it.inf] || []).filter((e) => e.t === it.tense && (state.settings.vosotros || e.p !== 4) && canBuild(e))) || null;
    }
    if (example) return { ex, p: example.p, example };
    ex = 'type';
  }
  if (ex === 'speak' && !canRecognize()) ex = 'type';
  if (ex === 'listen' && !canSpeak()) ex = 'type';
  if (ex === 'context' && !contextOk(it.inf, it.tense)) ex = 'type';
  return { ex, p };
}

// ---------- статистика ----------
export function forecast(days = 14) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const out = new Array(days).fill(0);
  for (const [id, c] of Object.entries(state.cards)) {
    if (!cardActive(id)) continue;
    const d = new Date(c.due);
    d.setHours(0, 0, 0, 0);
    // По календарным дням (учитывает переход на летнее время)
    const i = Math.max(0, Math.round((d.getTime() - start.getTime()) / DAY));
    if (i < days) out[i]++;
  }
  return out;
}

export function tenseMastery() {
  const res = {};
  const verbs = VERBS.filter((v) => isIntroduced(v.inf));
  for (const t of TENSES) {
    let total = 0;
    let started = 0;
    let mastered = 0;
    for (const v of verbs) {
      if (!hasTense(v.inf, t.id)) continue;
      total++;
      const c = state.cards[idC(v.inf, t.id)];
      if (c && c.reps) {
        started++;
        if (c.s >= MASTERED_S) mastered++;
      }
    }
    res[t.id] = { total, started, mastered };
  }
  return res;
}

export function verbStatus(inf) {
  if (!isIntroduced(inf)) return 'new';
  if (state.verbs[inf].susp) return 'susp';
  const m = state.cards[idM(inf)];
  if (Object.keys(state.cards).some((id) => id.startsWith(`c:${inf}:`) && state.cards[id].leech) || m?.leech) return 'leech';
  if (m && m.s >= MASTERED_S) return 'known';
  return 'learning';
}

export function hardestVerbs(n = 10) {
  const score = {};
  for (const [id, c] of Object.entries(state.cards)) {
    if (!c.reps) continue;
    const { inf } = parseId(id);
    // Карточки глагола, убранного из базы (fumar в 1.18), остаются в прогрессе, но в тренировку не идут
    if (!BY_INF[inf]) continue;
    score[inf] = (score[inf] || 0) + (c.lapses || 0) * 2 + (c.d || 5) / 5 - Math.min(c.s || 0, 30) / 30;
  }
  return Object.entries(score).sort((a, b) => b[1] - a[1]).slice(0, n).filter(([, s]) => s > 2).map(([inf]) => inf);
}

export function counts() {
  const introduced = VERBS.filter((v) => isIntroduced(v.inf)).length;
  let known = 0;
  for (const v of VERBS) if ((state.cards[idM(v.inf)]?.s || 0) >= MASTERED_S) known++;
  const cards = Object.values(state.cards).filter((c) => c.reps).length;
  return { introduced, known, cards, total: VERBS.length };
}

// Предложение открыть следующее время: когда текущие освоены достаточно.
// Без Pro это может быть закрытое время (isLockedTense) — тогда экран предлагает Pro.
export function unlockSuggestion() {
  const next = TENSES.find((t) => !state.unlocked.includes(t.id));
  if (!next) return null;
  const last = TENSES.filter((t) => state.unlocked.includes(t.id)).pop();
  const m = tenseMastery()[last.id];
  // Не меньше 12 форм держатся в памяти ≥ 5 дней, и это большинство начатых
  const stable = VERBS.filter((v) => (state.cards[idC(v.inf, last.id)]?.s || 0) >= 5).length;
  if (stable >= 12 && stable >= 0.6 * m.started) return next;
  return null;
}

// Закрытое без Pro время не открывается: false
export function unlockTense(t) {
  if (isLockedTense(t)) return false;
  if (!state.unlocked.includes(t)) {
    state.unlocked.push(t);
    (state.unlockedAt ||= {})[t] = Date.now();
    state.unlocked.sort((a, b) => TENSE[a].order - TENSE[b].order);
    save(true);
  }
  return true;
}

// Бесплатное кончилось: все бесплатные глаголы уже введены (и закрытые ещё есть)
export const freeVerbsDone = () => VERBS.some((v) => isLockedVerb(v.inf)) && !nextNewVerbs(1).length;

// Мини-занятие «выучить этот глагол сейчас» (со страницы глагола)
export function learnVerbQueue(inf) {
  if (isLockedVerb(inf)) return [];
  const t = firstTenseFor(inf);
  return [
    item({ kind: 'intro', inf, tense: t }),
    itemForCard(idM(inf), true),
    itemForCard(idC(inf, t), true),
  ];
}
