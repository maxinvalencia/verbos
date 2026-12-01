// FSRS-5 (Free Spaced Repetition Scheduler) — модель памяти: стабильность S, сложность D, извлекаемость R.
// Оценки: 1 — забыл, 2 — с трудом, 3 — хорошо, 4 — легко.

const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const DAY = 86400000;

export const retrievability = (tDays, s) => Math.pow(1 + FACTOR * tDays / s, DECAY);
export const intervalFor = (s, r) => (s / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);

const clampD = (d) => Math.min(10, Math.max(1, d));
const initD = (g) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
const initS = (g) => Math.max(0.1, W[g - 1]);

function nextD(d, g) {
  const delta = -W[6] * (g - 3);
  const dp = d + (delta * (10 - d)) / 9;
  return clampD(W[7] * initD(4) + (1 - W[7]) * dp);
}

function recallS(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hard * easy);
}

function forgetS(d, s, r) {
  return Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]));
}

const shortTermS = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));

function fuzz(ivl) {
  if (ivl < 2.5) return ivl;
  const f = Math.max(1, ivl * 0.05);
  return ivl + (Math.random() * 2 - 1) * f;
}

// Возвращает обновлённую копию карточки
export function review(card, g, now = Date.now(), retention = 0.9) {
  const c = { ...card };
  if (!c.reps) {
    c.s = initS(g);
    c.d = initD(g);
  } else {
    const t = Math.max(0, (now - c.last) / DAY);
    if (t < 0.5) {
      c.s = shortTermS(c.s, g);
    } else {
      const r = retrievability(t, c.s);
      c.s = g === 1 ? forgetS(c.d, c.s, r) : recallS(c.d, c.s, r, g);
    }
    c.d = nextD(c.d, g);
  }
  c.s = Math.min(Math.max(c.s, 0.05), 36500);
  if (g === 1 && card.reps) c.lapses = (c.lapses || 0) + 1;
  c.reps = (c.reps || 0) + 1;
  c.last = now;
  let ivl;
  if (g === 1) ivl = 10 / 1440; // через 10 минут — в следующем занятии
  else ivl = Math.min(365, Math.max(1, Math.round(fuzz(intervalFor(c.s, retention)))));
  c.ivl = ivl;
  c.due = now + ivl * DAY;
  return c;
}

export function currentR(card, now = Date.now()) {
  if (!card || !card.reps) return 0;
  return retrievability(Math.max(0, (now - card.last) / DAY), card.s);
}

// Предпросмотр интервалов (в днях) для каждой оценки — для подсказок в UI
export function preview(card, now = Date.now(), retention = 0.9) {
  return [1, 2, 3, 4].map((g) => review(card, g, now, retention).ivl);
}
