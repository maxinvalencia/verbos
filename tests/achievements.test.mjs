// Достижения: условия, запись в прогресс, объединение между устройствами, старый прогресс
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

const A = await import('../js/achievements.js');
const store = await import('../js/store.js');
const { MASTERED_S } = await import('../js/scheduler.js');
const { VERBS, hasTense } = await import('../js/engine/conjugate.js');
const { TENSES } = await import('../js/data/tenses.js');

const RAW_V1 = readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8');
const copy = (x) => structuredClone(x);
const empty = () => ({ cards: {}, verbs: {}, ach: {} });
const infs = VERBS.map((v) => v.inf);
// Прогресс: первые started глаголов в изучении, у первых known выучено значение, forms — { время: сколько глаголов }
function progress({ started = 0, known = 0, forms = {} } = {}) {
  const p = empty();
  infs.slice(0, started).forEach((inf) => { p.verbs[inf] = { intro: 1000 }; });
  infs.slice(0, known).forEach((inf) => { p.cards[`m:${inf}`] = { s: 30, reps: 5 }; });
  for (const [tense, n] of Object.entries(forms)) {
    infs.filter((inf) => hasTense(inf, tense)).slice(0, n).forEach((inf) => { p.cards[`c:${inf}:${tense}`] = { s: 21, reps: 5 }; });
  }
  return p;
}
const byId = (list) => Object.fromEntries(list.map((a) => [a.id, a]));

test('Порог «выучено» тот же, что в расписании', () => {
  assert.equal(A.KNOWN_S, MASTERED_S);
});

test('Каждое время и каждый уровень достижимы: глаголов во времени не меньше нужного', () => {
  for (const x of TENSES) assert.ok(infs.filter((inf) => hasTense(inf, x.id)).length >= A.TENSE_NEED, x.id);
  assert.deepEqual(A.LEVELS, ['A1', 'A2', 'B1', 'B2']);
  assert.ok(A.STARTED_STEPS.at(-1) <= infs.length && A.VERB_STEPS.at(-1) <= infs.length);
});

test('Пустой прогресс: ничего не получено, список полный и без повторов', () => {
  const list = A.achievements(empty());
  assert.equal(list.length, A.STARTED_STEPS.length + A.VERB_STEPS.length + A.FORM_STEPS.length + TENSES.length + A.LEVELS.length);
  assert.equal(new Set(list.map((a) => a.id)).size, list.length);
  assert.ok(list.every((a) => !a.reached && !a.at && a.have === 0 && a.n > 0));
  assert.deepEqual(A.grantAchievements(empty()), []);
});

test('Считается только выученное: стабильность от 21 дня, глаголы из базы', () => {
  const p = empty();
  p.verbs = { ser: { intro: 5 }, estar: { intro: 6 }, fumar: { intro: 7 }, ir: {} };
  p.cards = {
    'm:ser': { s: 21 }, 'm:estar': { s: 20.9 }, 'm:fumar': { s: 90 },
    'c:ser:pres': { s: 40 }, 'c:ser:indef': { s: 3 }, 'c:fumar:pres': { s: 40 }, 'c:ser:nope': { s: 40 },
  };
  const have = A.learned(p);
  assert.equal(have.started, 2, 'fumar убран из базы, у ir нет intro');
  assert.equal(have.verbs, 1);
  assert.equal(have.forms, 1);
  assert.equal(have.tenses.pres, 1);
  assert.equal(have.tenses.indef, 0);
});

test('Ступени: получено всё, до чего дошли, прогресс следующей виден', () => {
  const p = progress({ started: 30, known: 12, forms: { pres: 20, prog: 7 } });
  const list = byId(A.achievements(p));
  assert.ok(list.s5.reached && list.s25.reached && !list.s50.reached);
  assert.equal(list.s50.have, 30);
  assert.ok(list.v1.reached && list.v10.reached && !list.v25.reached);
  assert.equal(list.v25.have, 12);
  assert.ok(list.f10.reached && !list.f50.reached);
  assert.equal(list.f50.have, 27);
  assert.ok(list['t:pres'].reached);
  assert.equal(list['t:prog'].have, 7);
  assert.ok(!list['t:prog'].reached);
  assert.equal(list['l:A1'].have, 1);
  assert.equal(list['l:A1'].n, TENSES.filter((x) => x.lvl === 'A1').length);
});

test('Запись: новые возвращаются один раз, уровень — вместе с последним временем', () => {
  const p = progress({ started: 5, forms: { pres: 20, prog: 19 } });
  const first = A.grantAchievements(p, 1000).map((a) => a.id);
  assert.deepEqual(first, ['s5', 'f10', 't:pres']);
  assert.deepEqual(p.ach, { s5: 1000, f10: 1000, 't:pres': 1000 });
  assert.deepEqual(A.grantAchievements(p, 2000), [], 'повторно не выдаётся');
  // Двадцатый глагол во втором времени A1: время и уровень сразу
  const inf = infs.filter((x) => hasTense(x, 'prog'))[19];
  p.cards[`c:${inf}:prog`] = { s: 25 };
  assert.deepEqual(A.grantAchievements(p, 3000).map((a) => a.id), ['t:prog', 'l:A1']);
  assert.equal(p.ach['l:A1'], 3000);
  assert.equal(p.ach.s5, 1000, 'прежние не трогаются');
});

test('Полученное остаётся, даже если карточки забылись', () => {
  const p = progress({ forms: { pres: 20, prog: 20 } });
  A.grantAchievements(p, 1000);
  for (const c of Object.values(p.cards)) c.s = 2;
  const list = byId(A.achievements(p));
  assert.ok(!list['t:pres'].reached && list['t:pres'].at === 1000);
  assert.equal(list['l:A1'].have, 2, 'полученные времена идут в счёт уровня');
  assert.equal(list['l:A1'].at, 1000);
  assert.deepEqual(A.grantAchievements(p, 2000), []);
});

test('normalizeAch: мусор отбрасывается', () => {
  assert.deepEqual(A.normalizeAch(null), {});
  assert.deepEqual(A.normalizeAch([1, 2]), {});
  assert.deepEqual(A.normalizeAch({ s5: 10, v1: '20', x: 0, y: -1, z: 'abc', w: null }), { s5: 10, v1: 20 });
});

test('mergeAch: объединение, самое раннее время, порядок не важен', () => {
  const a = { s5: 100, v1: 500 };
  const b = { s5: 50, f10: 700 };
  assert.deepEqual(A.mergeAch(a, b), { s5: 50, v1: 500, f10: 700 });
  assert.deepEqual(A.mergeAch(b, a), A.mergeAch(a, b));
  assert.deepEqual(A.mergeAch(a, undefined), a);
  assert.deepEqual(A.mergeAch(undefined, undefined), {});
  assert.deepEqual(a, { s5: 100, v1: 500 }, 'аргументы не меняются');
});

test('Старый прогресс: достижений нет, после записи они переживают экспорт и импорт', () => {
  const old = store.parseImport(RAW_V1);
  assert.deepEqual(old.ach, {});
  const got = A.grantAchievements(old, 1234).map((a) => a.id);
  const again = store.parseImport(JSON.stringify(old));
  assert.deepEqual(again.ach, old.ach);
  assert.equal(Object.keys(again.ach).length, got.length);
});

test('mergeProgress: достижения двух устройств объединяются, отсутствие ничего не стирает', () => {
  const a = store.parseImport(RAW_V1);
  const b = copy(a);
  a.ach = { s5: 100, v1: 500 };
  b.ach = { s5: 50, f10: 700 };
  const x = copy(a);
  store.mergeProgress(x, copy(b));
  const y = copy(b);
  store.mergeProgress(y, copy(a));
  assert.deepEqual(x.ach, { s5: 50, v1: 500, f10: 700 });
  assert.deepEqual(y.ach, x.ach);
  // Копия из версии без достижений
  const older = copy(b);
  delete older.ach;
  const z = copy(a);
  store.mergeProgress(z, older);
  assert.deepEqual(z.ach, a.ach);
});
