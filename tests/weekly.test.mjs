// Итог недели: границы недели, сводка по дням, сравнение с прошлой неделей, самое трудное время по журналу.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const W = await import('../js/weekly.js');
const { F } = await import('../js/log.js');

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

test('Неделя начинается в понедельник: любая её минута даёт тот же понедельник', () => {
  // 7 декабря 2026 — понедельник
  assert.equal(key(W.weekStart(at(2026, 12, 7, 0))), '2026-12-07');
  assert.equal(key(W.weekStart(at(2026, 12, 9))), '2026-12-07');
  assert.equal(key(W.weekStart(new Date(2026, 11, 13, 23, 59, 59).getTime())), '2026-12-07');
  assert.equal(key(W.weekStart(at(2026, 12, 14, 0))), '2026-12-14');
  assert.equal(W.weekStart(at(2026, 12, 9)).getHours(), 0);
});

test('Прошедшая неделя — та, что кончилась в последнее воскресенье; через границу месяца и года', () => {
  assert.equal(key(W.lastWeekStart(at(2026, 12, 9))), '2026-11-30');
  assert.equal(key(W.lastWeekStart(at(2026, 12, 7, 0))), '2026-11-30');
  assert.equal(key(W.lastWeekStart(at(2026, 12, 13, 23))), '2026-11-30');
  assert.equal(key(W.lastWeekStart(at(2027, 1, 6))), '2026-12-28');
  assert.deepEqual(W.weekDates(W.lastWeekStart(at(2027, 1, 6))).map(key),
    ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
});

test('Сводка: только дни своей недели, дни без ответов не активны', () => {
  const days = {
    '2026-11-29': { n: 99, ok: 99, newV: 9, ms: 1 }, // воскресенье до недели
    '2026-11-30': { n: 20, ok: 15, newV: 5, ms: 60000 },
    '2026-12-02': { n: 10, ok: 10, newV: 0, ms: 30000 },
    '2026-12-04': { n: 0, ok: 0, newV: 0, ms: 0, done: 1 }, // день засчитан без ответов
    '2026-12-06': { n: 10, ok: 5, newV: 2, ms: 30000 },
    '2026-12-07': { n: 50, ok: 50, newV: 7, ms: 1 }, // понедельник после недели
  };
  const w = W.weekSummary(days, W.lastWeekStart(at(2026, 12, 9)));
  assert.equal(w.key, '2026-11-30');
  assert.equal(w.n, 40);
  assert.equal(w.ok, 30);
  assert.equal(w.acc, 75);
  assert.equal(w.active, 3);
  assert.equal(w.newV, 7);
  assert.equal(w.ms, 120000);
  assert.equal(w.from, at(2026, 11, 30, 0));
  assert.equal(w.to, at(2026, 12, 7, 0));
});

test('Сводка пустой недели и битых счётчиков', () => {
  const m = W.lastWeekStart(at(2026, 12, 9));
  assert.deepEqual({ ...W.weekSummary({}, m), key: 0, from: 0, to: 0 }, { key: 0, from: 0, to: 0, n: 0, ok: 0, acc: 0, active: 0, newV: 0, ms: 0 });
  assert.equal(W.weekSummary(undefined, m).n, 0);
  const w = W.weekSummary({ '2026-12-01': { n: 4, ok: 9 }, '2026-12-02': { n: 'x' } }, m);
  assert.equal(w.n, 4);
  assert.equal(w.ok, 4, 'верных не больше, чем ответов');
  assert.equal(w.acc, 100);
});

test('Рост: только вверх и только если было с чем сравнить', () => {
  assert.equal(W.growth({ n: 150 }, { n: 100 }), 50);
  assert.equal(W.growth({ n: 100 }, { n: 100 }), 0);
  assert.equal(W.growth({ n: 80 }, { n: 100 }), 0);
  assert.equal(W.growth({ n: 80 }, { n: 0 }), 0);
  assert.equal(W.growth({ n: 80 }, undefined), 0);
  assert.equal(W.growth({ n: 31 }, { n: 30 }), 3);
});

const tenseOf = (id) => (id.startsWith('c:') ? id.split(':')[2] : '');
const rows = (tense, n, ok, extra = {}) => Array.from({ length: n }, (_, i) => ({ t: 1000 + i, id: `c:ser:${tense}`, g: i < ok ? 3 : 1, f: F.SCHED, ...extra }));

test('Самое трудное время: наименьшая точность среди тех, где ответов достаточно', () => {
  const log = [...rows('pres', 20, 19), ...rows('indef', 10, 5), ...rows('imperf', 10, 7), ...rows('fut', 3, 0)];
  assert.deepEqual(W.hardestTense(log, tenseOf), { id: 'indef', n: 10, ok: 5, acc: 50 });
  assert.deepEqual(W.hardestTense([...log].reverse(), tenseOf), { id: 'indef', n: 10, ok: 5, acc: 50 }, 'порядок записей не важен');
});

test('Трудного времени нет: мало ответов или всё идёт хорошо', () => {
  assert.equal(W.hardestTense([], tenseOf), null);
  assert.equal(W.hardestTense(rows('fut', W.HARD_MIN - 1, 0), tenseOf), null);
  assert.equal(W.hardestTense(rows('pres', 20, 17), tenseOf), null, '85% — уже не трудное');
  assert.deepEqual(W.hardestTense(rows('pres', 20, 16), tenseOf), { id: 'pres', n: 20, ok: 16, acc: 80 });
});

test('В счёт не идут повторы после ошибки, «Уже знаю» и карточки значения', () => {
  const log = [
    ...rows('indef', 8, 6),
    ...rows('indef', 10, 0, { f: F.SCHED | F.RETRY }),
    ...rows('indef', 10, 10, { ex: 'known' }),
    ...Array.from({ length: 20 }, (_, i) => ({ t: 5000 + i, id: 'm:ser', g: 1, f: F.SCHED })),
  ];
  assert.deepEqual(W.hardestTense(log, tenseOf), { id: 'indef', n: 8, ok: 6, acc: 75 });
});

test('Равная точность: берётся время, где ответов больше', () => {
  const log = [...rows('indef', 10, 5), ...rows('fut', 20, 10)];
  assert.equal(W.hardestTense(log, tenseOf).id, 'fut');
  assert.equal(W.hardestTense([...rows('fut', 20, 10), ...rows('indef', 10, 5)], tenseOf).id, 'fut');
});
