// Демо-прогресс для снимков магазина (загружается в браузере, на странице frame.html, а не в приложении).
// Ученик ~2 недели: каждый день новые глаголы и повторения по настоящему FSRS (js/fsrs.js), серия 12 дней,
// сегодня часть занятия уже сделана и ещё есть карточки к повторению. Журнал ответов — в IndexedDB (js/log.js).
// store.js и scheduler.js здесь не импортируются: store.js при уходе со страницы записал бы свой прогресс поверх.
import { review, DAY } from '../../js/fsrs.js';
import { VERBS, hasTense, personsFor } from '../../js/engine/conjugate.js';
import { TENSE } from '../../js/data/tenses.js';
import { APP_VERSION } from '../../js/version.js';
import { logAdd, logClear, F } from '../../js/log.js';

const PROGRESS_KEY = 'verbos.v1'; // = PROGRESS_KEY в js/store.js
const PRO_KEY = 'verbos.pro'; // = PRO_KEY в js/pro.js

// Детерминированный генератор: одинаковые данные при каждом запуске и во всех языках
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dayKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const midnight = (ts) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const UNLOCKED = ['pres', 'prog', 'perf', 'indef']; // уровень A1 при первом запуске (js/app.js, LEVELS)
// Дни занятий (сколько дней назад): 13 и 12 пропущены — серия 11 дней + сегодня = 12
const ACTIVE = [16, 15, 14, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const NEW_PER_DAY = 3;

/**
 * Записать демо-прогресс. lang — код языка интерфейса, name — имя в профиле, avatar — код эмодзи,
 * pro — статус Pro (true / false). Возвращает сводку для проверки.
 */
export async function seed({ lang, name, avatar = '1f98a', pro = true, todayAnswers = 16 } = {}) {
  const rnd = prng(20261208);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const now = Date.now();
  const today0 = midnight(now);
  const cards = {};
  const verbs = {};
  const days = {};
  const log = [];
  let vi = 0;

  const dayOf = (t) => (days[dayKey(t)] ||= { n: 0, ok: 0, newC: 0, newV: 0, ms: 0 });
  const grade = (c) => {
    // Новые и неустойчивые карточки чаще с ошибкой
    const r = rnd();
    const pBad = c?.s > 10 ? 0.05 : 0.11;
    return r < pBad ? 1 : r < pBad + 0.16 ? 2 : 3;
  };
  const answer = (id, g, t, ex, p, isNew) => {
    const prev = cards[id];
    const day = dayOf(t);
    const ms = Math.round(2500 + rnd() * 6000);
    day.n += 1;
    if (g > 1) day.ok += 1;
    day.ms += ms;
    if (isNew) day.newC += 1;
    log.push({
      t, id, g, ex, p: p ?? undefined, ms,
      el: prev?.last ? Math.round(((t - prev.last) / DAY) * 100) / 100 : undefined,
      f: F.SCHED | (isNew ? F.NEW : 0),
    });
    let c = review(prev || {}, g, t, 0.9);
    if (c.reps <= 2 && !c.lapses && g < 4 && c.due > t + DAY) {
      c.due = t + DAY;
      c.ivl = 1;
    }
    c.streak = g > 1 ? (prev?.streak || 0) + 1 : 0;
    if (p != null) {
      c.lp = p;
      if (g === 1) c.missP = p;
      else if (c.missP === p) delete c.missP;
    }
    cards[id] = c;
    // Ошибка — та же карточка ещё раз в этом занятии (в журнале — повтор)
    if (g === 1) log.push({ t: t + 9000, id, g: 3, ex: 'type', p: p ?? undefined, ms: 4000, f: F.RETRY });
  };
  const exFor = (id, c) => {
    if (id.startsWith('m:')) return !c || c.s < 2 ? pick(['m-choice-es', 'm-choice-ru']) : pick(['m-type', 'm-type', 'm-listen', 'm-choice-ru', 'm-speak']);
    if (!c || c.s < 2) return pick(['choice', 'type', 'type']);
    return pick(['type', 'type', 'type', 'context', 'context', 'cloze', 'cloze', 'cloze', 'translate', 'translate', 'build', 'listen', 'speak', 'analyze']);
  };
  const personOf = (inf, tense) => pick(personsFor(inf, tense, true));

  // Сессия одного дня: повторения, новые глаголы, новые времена у знакомых глаголов.
  // limit — сколько ответов успеть (сегодня — только часть занятия)
  const session = (start, end, limit = Infinity) => {
    let t = start;
    let n = 0;
    const step = () => { t += 15000 + Math.floor(rnd() * 20000); n++; };
    const due = Object.entries(cards).filter(([, c]) => c.due <= end).map(([id]) => id);
    due.sort(() => rnd() - 0.5);
    for (const id of due.slice(0, 32)) {
      if (n >= limit) return;
      const [, inf, tense] = id.split(':');
      answer(id, grade(cards[id]), t, exFor(id, cards[id]), tense ? personOf(inf, tense) : null, false);
      step();
    }
    if (n >= limit) return;
    for (let k = 0; k < NEW_PER_DAY && vi < VERBS.length; k++) {
      const inf = VERBS[vi++].inf;
      verbs[inf] = { intro: t };
      dayOf(t).newV += 1;
      answer('m:' + inf, rnd() < 0.85 ? 2 : 1, t, 'm-choice-es', null, true);
      step();
      const tense = UNLOCKED.find((x) => hasTense(inf, x));
      answer(`c:${inf}:${tense}`, rnd() < 0.85 ? 2 : 1, t, 'choice', personOf(inf, tense), true);
      step();
    }
    // Новые времена у знакомых глаголов (как gapCards в js/scheduler.js)
    const gaps = [];
    for (const v of VERBS.slice(0, vi)) {
      for (const tense of UNLOCKED) {
        const id = `c:${v.inf}:${tense}`;
        if (!cards[id] && hasTense(v.inf, tense)) gaps.push({ id, inf: v.inf, tense, score: v.rank + 15 * TENSE[tense].order });
      }
    }
    gaps.sort((a, b) => a.score - b.score);
    for (const g of gaps.slice(0, 4)) {
      answer(g.id, rnd() < 0.8 ? 2 : 1, t, 'choice', personOf(g.inf, g.tense), true);
      step();
    }
  };

  for (const ago of ACTIVE) {
    const d0 = today0 - ago * DAY;
    session(d0 + 19 * 3600000 + Math.floor(rnd() * 3600000), d0 + DAY - 1);
  }
  // Сегодня: утром часть повторений
  const created = today0 - 16 * DAY + 18 * 3600000;
  const morning = Math.min(now - 3600000, today0 + 7.5 * 3600000);
  if (todayAnswers) session(morning, today0 + DAY - 1, todayAnswers);

  const seenTenses = {};
  UNLOCKED.forEach((x, i) => { seenTenses[x] = created + i; });
  const state = {
    app: 'verbos-es',
    v: 1,
    created,
    onboarded: true,
    appVersion: APP_VERSION,
    settings: {
      newVerbsPerDay: NEW_PER_DAY,
      newCardsPerDay: 20,
      sessionSize: 20,
      dailyGoal: 40,
      // Для снимков: без озвучки и без перехода к следующей карточке, тема светлая
      autoplay: false,
      autoAdvance: false,
      theme: 'light',
      lang,
    },
    unlocked: [...UNLOCKED],
    unlockedAt: {},
    cards,
    verbs,
    days,
    seenTenses,
    // Прогресс сохранён в файл позавчера: напоминания «сделайте копию» на «Сегодня» нет
    lastExport: now - 2 * DAY,
    speakOffUntil: 0,
    profile: { name, avatar, at: created },
  };
  localStorage.clear();
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
  localStorage.setItem(PRO_KEY, pro ? '1' : '0');
  await logClear();
  await logAdd(log);
  const known = VERBS.filter((v) => (cards['m:' + v.inf]?.s || 0) >= 21).length;
  return { verbs: Object.keys(verbs).length, known, cards: Object.keys(cards).length, log: log.length, todayN: days[dayKey(now)]?.n || 0 };
}
