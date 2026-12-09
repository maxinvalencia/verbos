// Серия дней: отметки, варианты и состояние цели серии, объединение цели между устройствами
// (без браузера: заглушки для localStorage/window).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };
const warn = console.warn;
console.warn = (...a) => { if (!/Backup not saved/.test(String(a[0]))) warn(...a); }; // IndexedDB в тестах нет

const sg = await import('../js/streak-goal.js');
const store = await import('../js/store.js');

const RAW_V1 = readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8');
const copy = (x) => structuredClone(x);

test('Отметки серии: 3, 7, 14, 30, 50, 100, 365', () => {
  for (const n of [3, 7, 14, 30, 50, 100, 365]) assert.ok(sg.isMilestone(n), String(n));
  for (const n of [0, 1, 2, 4, 6, 8, 15, 29, 31, 99, 200, 364, 366]) assert.ok(!sg.isMilestone(n), String(n));
});

test('Варианты цели: три ближайших значения ряда больше текущей серии', () => {
  assert.deepEqual(sg.goalOptions(0), [7, 14, 30]);
  assert.deepEqual(sg.goalOptions(1), [7, 14, 30]);
  assert.deepEqual(sg.goalOptions(7), [14, 30, 50]);
  assert.deepEqual(sg.goalOptions(13), [14, 30, 50]);
  assert.deepEqual(sg.goalOptions(60), [100, 200, 365]);
  // За годом ряд продолжается годами: следующая цель есть всегда
  assert.deepEqual(sg.goalOptions(250), [365, 730, 1095]);
  assert.deepEqual(sg.goalOptions(365), [730, 1095, 1460]);
  for (let n = 0; n < 2000; n += 7) {
    const o = sg.goalOptions(n);
    assert.equal(o.length, 3);
    assert.ok(o.every((d) => d > n), `больше серии ${n}`);
  }
});

test('Состояние цели: нет, идёт (серия прервалась — отсчёт от текущей), взята', () => {
  assert.equal(sg.goalState(null, 5).kind, 'none');
  const g = { days: 30, at: 1 };
  assert.deepEqual(sg.goalState(g, 12), { kind: 'active', current: 12, days: 30, frac: 0.4 });
  assert.deepEqual(sg.goalState(g, 0), { kind: 'active', current: 0, days: 30, frac: 0 }, 'серия прервалась — цель остаётся');
  assert.equal(sg.goalState(g, 30).kind, 'done');
  assert.equal(sg.goalState(g, 45).current, 30);
  assert.equal(sg.goalState({ days: 'x' }, 3).kind, 'none', 'испорченная цель не читается');
});

// Объединение должно давать одно и то же на обоих устройствах и не меняться при повторе
function mergeBoth(a, b) {
  const base = store.parseImport(RAW_V1);
  const A = copy(base);
  const B = copy(base);
  A.streakGoal = a;
  B.streakGoal = b;
  const onA = copy(A);
  store.mergeProgress(onA, B);
  const onB = copy(B);
  store.mergeProgress(onB, A);
  assert.deepEqual(onA.streakGoal, onB.streakGoal, 'результат не зависит от устройства');
  const again = copy(onA);
  store.mergeProgress(again, B);
  store.mergeProgress(again, onB);
  assert.deepEqual(again.streakGoal, onA.streakGoal, 'повторное объединение ничего не меняет');
  return onA.streakGoal;
}

test('Объединение цели: позже выбранная, при равном времени — бо́льшая, отсутствие проигрывает', () => {
  assert.deepEqual(mergeBoth({ days: 30, at: 100 }, { days: 14, at: 200 }), { days: 14, at: 200 });
  assert.deepEqual(mergeBoth({ days: 14, at: 100 }, { days: 50, at: 100 }), { days: 50, at: 100 });
  assert.deepEqual(mergeBoth(null, { days: 7, at: 5 }), { days: 7, at: 5 });
  assert.deepEqual(mergeBoth({ days: 7, at: 5 }, null), { days: 7, at: 5 });
  assert.equal(mergeBoth(null, null), null);
  assert.deepEqual(mergeBoth({ days: 30, at: 100 }, { days: 30, at: 100 }), { days: 30, at: 100 });
  // Копия без поля (прежняя версия на другом устройстве) цель не стирает
  const s = store.parseImport(RAW_V1);
  s.streakGoal = { days: 14, at: 9 };
  const old = store.parseImport(RAW_V1);
  delete old.streakGoal;
  store.mergeProgress(s, old);
  assert.deepEqual(s.streakGoal, { days: 14, at: 9 });
});

test('Старый прогресс без цели серии читается: цели нет, остальное как было', () => {
  const old = JSON.parse(RAW_V1);
  assert.ok(!('streakGoal' in old));
  const s = store.parseImport(RAW_V1);
  assert.equal(s.streakGoal, null);
  assert.deepEqual(s.cards, old.cards);
  assert.deepEqual(s.days, old.days);
  // Сохранённая цель переживает экспорт и импорт
  s.streakGoal = { days: 50, at: 123 };
  assert.deepEqual(store.parseImport(JSON.stringify(s)).streakGoal, { days: 50, at: 123 });
});

test('adoptRemote: цель, выбранная на устройстве после since, переживает замену копией из облака', () => {
  const since = Date.UTC(2026, 10, 1);
  const remote = store.parseImport(RAW_V1);
  remote.streakGoal = { days: 14, at: since - 1000 };

  store.importData(store.parseImport(RAW_V1), 'replace');
  store.state.streakGoal = { days: 30, at: since + 1000 };
  store.adoptRemote(copy(remote), { since });
  assert.deepEqual(store.state.streakGoal, { days: 30, at: since + 1000 }, 'выбрана после since — остаётся');

  store.state.streakGoal = { days: 100, at: since - 5000 };
  store.adoptRemote(copy(remote), { since });
  assert.deepEqual(store.state.streakGoal, { days: 14, at: since - 1000 }, 'выбрана до since — берётся из облака');

  store.state.streakGoal = { days: 30, at: since + 1000 };
  store.adoptRemote(copy(remote));
  assert.deepEqual(store.state.streakGoal, { days: 14, at: since - 1000 }, 'без since — копия целиком');
});

test('adoptRemote: вступления к временам, увиденные после since, остаются', () => {
  const since = Date.UTC(2026, 10, 1);
  const remote = store.parseImport(RAW_V1);
  remote.seenTenses = { pres: since - 9000 };
  store.importData(store.parseImport(RAW_V1), 'replace');
  store.state.seenTenses = { pres: since - 5000, indef: since + 200, fut: since - 100 };
  store.adoptRemote(copy(remote), { since });
  assert.deepEqual(store.state.seenTenses, { pres: since - 9000, indef: since + 200 });
});
