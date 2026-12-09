// Итог недели: сводка прошедшей недели (понедельник — воскресенье) из счётчиков дней прогресса и журнала ответов.
// Чистая логика — без DOM и без текстов интерфейса (их делает js/ui/weekly.js).
import { F } from './log.js';

const pad = (n) => String(n).padStart(2, '0');
// Ключ дня — как dayKey в js/store.js (местное время)
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Понедельник недели, в которую попадает ts: полночь по местному времени. */
export function weekStart(ts = Date.now()) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

/** Понедельник прошедшей недели (той, что закончилась в последнее воскресенье). */
export function lastWeekStart(ts = Date.now()) {
  const m = weekStart(ts);
  return new Date(m.getFullYear(), m.getMonth(), m.getDate() - 7);
}

/** Семь дней недели, начинающейся в понедельник monday: объекты Date (полночь) по порядку. */
export const weekDates = (monday) => Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));

/**
 * Сводка недели по счётчикам дней (state.days):
 * { key — ключ понедельника, from, to — мс (to — начало следующей недели), n — ответов, ok — верных,
 *   acc — точность в процентах, active — дней с ответами, newV — новых глаголов, ms — время }.
 */
export function weekSummary(days, monday) {
  const dates = weekDates(monday);
  const out = { key: keyOf(monday), from: monday.getTime(), to: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7).getTime(), n: 0, ok: 0, acc: 0, active: 0, newV: 0, ms: 0 };
  for (const d of dates) {
    const c = days?.[keyOf(d)];
    if (!c) continue;
    const n = Number(c.n) || 0;
    out.n += n;
    out.ok += Math.min(n, Number(c.ok) || 0);
    out.newV += Number(c.newV) || 0;
    out.ms += Number(c.ms) || 0;
    if (n > 0) out.active += 1;
  }
  out.acc = out.n ? Math.round((out.ok / out.n) * 100) : 0;
  return out;
}

/** На сколько процентов ответов больше, чем неделей раньше; 0 — не больше или сравнивать не с чем. */
export function growth(cur, prev) {
  if (!prev?.n || cur.n <= prev.n) return 0;
  return Math.round(((cur.n - prev.n) / prev.n) * 100);
}

/** Меньше ответов по времени — точность случайна, «самым трудным» его не называем. */
export const HARD_MIN = 8;
/** Точность не ниже этой — трудным время не считается. */
export const HARD_BELOW = 0.85;

/**
 * Самое трудное время недели по журналу ответов: с наименьшей долей верных среди тех, где ответов не меньше HARD_MIN
 * и точность ниже HARD_BELOW. Повторы после ошибки и «Уже знаю» не считаются, карточки значения — тоже.
 * tenseOf(id) → код времени или '' (не время). Возвращает { id, n, ok, acc — проценты } или null.
 */
export function hardestTense(rows, tenseOf) {
  const by = {};
  for (const r of rows) {
    if ((r.f & F.RETRY) || r.ex === 'known') continue;
    const id = tenseOf(r.id);
    if (!id) continue;
    const c = (by[id] ||= { id, n: 0, ok: 0 });
    c.n += 1;
    if (r.g > 1) c.ok += 1;
  }
  let worst = null;
  // При равной точности — то время, где ответов больше; дальше по коду, чтобы результат не зависел от порядка записей
  for (const c of Object.values(by).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (c.n < HARD_MIN || c.ok / c.n >= HARD_BELOW) continue;
    if (!worst || c.ok / c.n < worst.ok / worst.n || (c.ok / c.n === worst.ok / worst.n && c.n > worst.n)) worst = c;
  }
  return worst ? { ...worst, acc: Math.round((worst.ok / worst.n) * 100) } : null;
}
