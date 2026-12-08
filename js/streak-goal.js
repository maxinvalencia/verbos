// Серия дней: отметки и цель серии. Чистая логика — без DOM и без текстов интерфейса
// (их делают экраны: итоги занятия в js/ui/session.js, карточка на «Сегодня» в js/ui/today.js).
// Цель хранится в прогрессе: state.streakGoal = { days, at } (at — когда выбрана) или null.

/** Отметки серии: дойти до них — повод для праздничной подписи в итогах занятия. */
export const MILESTONES = [3, 7, 14, 30, 50, 100, 365];
/** Ряд, из которого предлагаются цели серии. */
export const GOAL_STEPS = [7, 14, 30, 50, 100, 200, 365];

/** Длина серии days — отметка? */
export const isMilestone = (days) => MILESTONES.includes(days);

/**
 * Варианты цели: три ближайших значения ряда, больших текущей серии.
 * За 365 днями ряд продолжается годами (730, 1095…), чтобы следующая цель была всегда.
 */
export function goalOptions(streakDays, count = 3) {
  const out = GOAL_STEPS.filter((d) => d > streakDays);
  for (let y = 2; out.length < count; y++) if (365 * y > streakDays) out.push(365 * y);
  return out.slice(0, count);
}

/** Цель в прогрессе читается, только если она в порядке: { days > 0, at }; иначе её нет. */
export function normalizeGoal(g) {
  if (!g || typeof g !== 'object') return null;
  const days = Math.round(Number(g.days));
  if (!Number.isFinite(days) || days < 1) return null;
  const at = Number(g.at);
  return { days, at: Number.isFinite(at) && at > 0 ? at : 0 };
}

/**
 * Состояние цели при текущей серии: none — цели нет; active — идёт (current из days, frac — доля);
 * done — взята (серия не меньше цели). Серия прервалась — цель остаётся, отсчёт идёт от текущей серии.
 */
export function goalState(goal, streakDays) {
  const g = normalizeGoal(goal);
  if (!g) return { kind: 'none', current: streakDays, days: 0, frac: 0 };
  const current = Math.min(streakDays, g.days);
  return { kind: streakDays >= g.days ? 'done' : 'active', current, days: g.days, frac: current / g.days };
}

/**
 * Объединение цели двух устройств: побеждает выбранная позже; при равном времени — бо́льшая;
 * отсутствие цели проигрывает любой. Результат не зависит от порядка (mergeGoal(a, b) = mergeGoal(b, a)).
 */
export function mergeGoal(a, b) {
  const x = normalizeGoal(a);
  const y = normalizeGoal(b);
  if (!x || !y) return x || y;
  if (x.at !== y.at) return x.at > y.at ? x : y;
  return x.days >= y.days ? x : y;
}
