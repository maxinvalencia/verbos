// Достижения: только за выученное, не за активность (за активность — серия дней, js/streak-goal.js).
// Чистая логика — без DOM и без текстов интерфейса (их делает экран js/ui/achievements.js).
//
// Полученные достижения хранятся в прогрессе: state.ach = { [id]: когда получено, мс }. Полученное остаётся
// навсегда: карточка может забыться и её стабильность упадёт, но достижение не отбирается.
// Между устройствами объединяются по самому раннему времени (mergeAch).
import { BY_INF } from './engine/conjugate.js';
import { TENSES, TENSE } from './data/tenses.js';

/** Стабильность карточки в днях, с которой она «выучена» — как MASTERED_S в js/scheduler.js. */
export const KNOWN_S = 21;
/** Ступени: глаголов в изучении. */
export const STARTED_STEPS = [5, 25, 50, 100, 200, 300];
/** Ступени: глаголов выучено (значение держится от KNOWN_S дней). */
export const VERB_STEPS = [1, 10, 25, 50, 100, 200, 300];
/** Ступени: форм выучено (спряжение глагола в одном времени держится от KNOWN_S дней). */
export const FORM_STEPS = [10, 50, 100, 250, 500, 1000, 2500];
/** Сколько глаголов надо выучить во времени, чтобы получить это время. */
export const TENSE_NEED = 20;
/** Уровни по порядку: уровень получен, когда получены все его времена. */
export const LEVELS = [...new Set(TENSES.map((x) => x.lvl))];

/** Что уже выучено: числа, из которых считаются достижения. */
export function learned(progress) {
  const cards = progress?.cards || {};
  const out = { started: 0, verbs: 0, forms: 0, tenses: {} };
  for (const x of TENSES) out.tenses[x.id] = 0;
  // Глаголы, убранные из базы (fumar в 1.18), остаются в прогрессе, но в счёт не идут
  for (const [inf, v] of Object.entries(progress?.verbs || {})) if (v?.intro && BY_INF[inf]) out.started += 1;
  for (const [id, c] of Object.entries(cards)) {
    if (!c || !((c.s || 0) >= KNOWN_S)) continue;
    const [kind, inf, tense] = id.split(':');
    if (!BY_INF[inf]) continue;
    if (kind === 'm') out.verbs += 1;
    else if (kind === 'c' && TENSE[tense]) {
      out.forms += 1;
      out.tenses[tense] += 1;
    }
  }
  return out;
}

/** Запись в прогрессе читается, только если она в порядке: { id: время > 0 }. */
export function normalizeAch(a) {
  const out = {};
  if (!a || typeof a !== 'object' || Array.isArray(a)) return out;
  for (const [id, at] of Object.entries(a)) {
    const ts = Number(at);
    if (Number.isFinite(ts) && ts > 0) out[id] = ts;
  }
  return out;
}

/** Объединение двух устройств: получено хотя бы на одном — получено; время — самое раннее. Не зависит от порядка. */
export function mergeAch(a, b) {
  const out = normalizeAch(a);
  for (const [id, at] of Object.entries(normalizeAch(b))) out[id] = out[id] ? Math.min(out[id], at) : at;
  return out;
}

/**
 * Все достижения по порядку показа:
 * { id, group: 'started' | 'verbs' | 'forms' | 'tenses' | 'levels', n — сколько нужно, have — сколько есть (не больше n),
 *   reached — условие выполнено сейчас, at — когда получено (0 — ещё нет), tense | lvl — для времён и уровней }.
 */
export function achievements(progress) {
  const have = learned(progress);
  const got = normalizeAch(progress?.ach);
  const item = (id, group, n, cur, extra) => ({ id, group, n, have: Math.min(cur, n), reached: cur >= n, at: got[id] || 0, ...extra });
  const list = [
    ...STARTED_STEPS.map((n) => item(`s${n}`, 'started', n, have.started)),
    ...VERB_STEPS.map((n) => item(`v${n}`, 'verbs', n, have.verbs)),
    ...FORM_STEPS.map((n) => item(`f${n}`, 'forms', n, have.forms)),
    ...TENSES.map((x) => item(`t:${x.id}`, 'tenses', TENSE_NEED, have.tenses[x.id], { tense: x.id })),
  ];
  // Время в счёт уровня идёт, если оно получено когда-либо или условие выполнено сейчас
  const tenseOk = new Set(list.filter((a) => a.group === 'tenses' && (a.at || a.reached)).map((a) => a.tense));
  for (const lvl of LEVELS) {
    const ids = TENSES.filter((x) => x.lvl === lvl).map((x) => x.id);
    list.push(item(`l:${lvl}`, 'levels', ids.length, ids.filter((id) => tenseOk.has(id)).length, { lvl }));
  }
  return list;
}

/**
 * Записать в прогресс достижения, условие которых выполнено, а записи ещё нет.
 * Меняет progress.ach; возвращает только что полученные (в порядке показа).
 */
export function grantAchievements(progress, now = Date.now()) {
  const fresh = achievements(progress).filter((a) => a.reached && !a.at);
  if (!fresh.length) return [];
  const ach = normalizeAch(progress.ach);
  for (const a of fresh) {
    ach[a.id] = now;
    a.at = now;
  }
  progress.ach = ach;
  return fresh;
}
