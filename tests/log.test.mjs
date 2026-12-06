// Тесты журнала ответов (без браузера: журнал живёт в памяти).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

const store = await import('../js/store.js');
const sch = await import('../js/scheduler.js');
const log = await import('../js/log.js');
const { F } = log;
const tick = () => new Promise((r) => setTimeout(r, 3));
const item = (o = {}) => ({ id: 'c:hablar:pres', kind: 'c', inf: 'hablar', tense: 'pres', p: 2, ex: 'type', retry: 0, ...o });

test('Каждый ответ попадает в журнал с упражнением, лицом, временем ответа и признаками', async () => {
  await log.logClear();
  sch.introduceVerb('hablar');
  sch.record(item({ isNew: true, ex: 'choice' }), 2, 4200);
  await tick();
  sch.record(item({ retry: 1 }), 3, 99999);
  await tick();
  sch.record(item({ id: 'm:hablar', kind: 'm', ex: 'm-type', p: undefined, practice: true }), 1, 1500, { free: true, hinted: true });
  await tick();
  const rows = await log.logRange();
  assert.equal(rows.length, 3);
  const [a, b, c] = rows;
  assert.deepEqual({ id: a.id, g: a.g, ex: a.ex, p: a.p, ms: a.ms }, { id: 'c:hablar:pres', g: 2, ex: 'choice', p: 2, ms: 4200 });
  assert.equal(a.f, F.SCHED | F.NEW, 'новая карточка, расписание изменено');
  assert.equal(a.el, undefined, 'до первого ответа интервала нет');
  assert.equal(a.t, store.state.cards['c:hablar:pres'].last, 'время записи совпадает с отметкой карточки');
  assert.equal(b.f, F.RETRY, 'повтор после ошибки расписание не трогает');
  assert.equal(b.ms, 60000, 'время ответа ограничено минутой');
  assert.ok(b.el >= 0);
  assert.equal(c.f, F.NEW | F.HINT | F.FREE, 'свободная тренировка новой карточки расписание не трогает');
  assert.equal(c.p, undefined);
  assert.ok(!store.state.cards['m:hablar'], 'карточка значения не создана');
});

test('Плановое повторение: в журнале есть интервал с прошлого ответа', async () => {
  const id = 'c:hablar:pres';
  store.state.cards[id] = { ...store.state.cards[id], last: Date.now() - 3 * 864e5, due: Date.now() - 1000 };
  sch.record(item({ ex: 'cloze' }), 3, 2000, { override: true });
  await tick();
  const row = (await log.logRange()).at(-1);
  assert.equal(row.el, 3);
  assert.equal(row.f, F.SCHED | F.OVERRIDE);
});

test('Журнал не попадает в прогресс и не мешает расписанию, если недоступен', async () => {
  assert.ok(!('log' in store.state));
  assert.ok(!localStorage.getItem('verbos.v1')?.includes('"log"'));
  // IndexedDB есть, но не работает: ответ всё равно засчитан
  const warn = console.warn;
  console.warn = () => {};
  globalThis.indexedDB = { open: () => { throw new Error('сломано'); } };
  const before = store.state.cards['c:hablar:pres'].reps;
  sch.record(item(), 3, 1000);
  await tick();
  delete globalThis.indexedDB;
  console.warn = warn;
  assert.equal(store.state.cards['c:hablar:pres'].reps, before + 1);
});

test('Сводка: точность по временам и упражнениям, удержание — только плановые повторения', () => {
  const rows = [
    { t: 1, id: 'c:ser:pres', g: 3, ex: 'type', el: 4, f: F.SCHED },
    { t: 2, id: 'c:ser:pres', g: 1, ex: 'type', el: 2, f: F.SCHED },
    { t: 3, id: 'c:ser:pres', g: 3, ex: 'type', f: F.RETRY }, // повтор после ошибки не считается
    { t: 4, id: 'c:ser:indef', g: 2, ex: 'choice', f: F.SCHED | F.NEW },
    { t: 5, id: 'm:ser', g: 3, ex: 'm-type', el: 0.01, f: F.SCHED }, // в тот же день — не про удержание
    { t: 6, id: 'c:ser:indef', g: 1, ex: 'cloze', el: 9, f: F.FREE }, // тренировка без изменения расписания
  ];
  const s = log.summarize(rows, (id) => (id.startsWith('m:') ? 'm' : id.split(':')[2]));
  assert.deepEqual(s.all, { n: 5, ok: 3 });
  assert.deepEqual(s.retention, { n: 2, ok: 1 });
  assert.deepEqual(s.tenses, { pres: { n: 2, ok: 1 }, indef: { n: 2, ok: 1 }, m: { n: 1, ok: 1 } });
  assert.deepEqual(s.exercises.type, { n: 2, ok: 1 });
});

test('Записи не дублируются и не заменяются; месяцы считаются по всемирному времени', async () => {
  await log.logClear();
  const a = { t: Date.UTC(2026, 11, 31, 23, 59, 59), id: 'm:ser', g: 3, f: 1 };
  const b = { t: Date.UTC(2027, 0, 1, 0, 0, 0), id: 'm:ser', g: 1, f: 1 };
  await log.logAdd([a, b]);
  await log.logAdd([{ ...a, g: 1 }, b, { id: 'm:ser' }, null, { t: 5 }]);
  const rows = await log.logRange();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].g, 3, 'существующая запись осталась как была');
  assert.deepEqual(await log.logMonths(), { '2026-12': 1, '2027-01': 1 });
  assert.deepEqual((await log.logMonth('2026-12')).map((r) => r.t), [a.t]);
  assert.deepEqual(await log.logInfo(), { count: 2, first: a.t });
  assert.equal((await log.logRange(b.t)).length, 1);
});

test('Упаковка журнала: сжатый и несжатый файл читаются одинаково', async () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({ t: 1796515000000 + i * 9000, id: `c:hablar:${i % 2 ? 'pres' : 'indef'}`, g: (i % 4) + 1, ex: 'type', p: i % 6, ms: 2000 + i, el: 1.5, f: F.SCHED }));
  const gz = await log.encodeLog(rows, { month: '2026-12' });
  assert.equal(JSON.parse(gz).enc, 'gz');
  assert.equal(JSON.parse(gz).n, 300);
  assert.deepEqual(await log.decodeLog(gz), rows);
  const plain = JSON.stringify({ kind: 'log', enc: 'json', data: rows.map(log.packRow) });
  assert.deepEqual(await log.decodeLog(plain), rows);
  assert.ok(gz.length < plain.length / 4, 'сжатие заметно уменьшает файл');
  await assert.rejects(log.decodeLog('{"cards":{}}'));
});

test('Экспорт содержит журнал, импорт добавляет его к журналу устройства, а не в прогресс', async () => {
  await log.logClear();
  await log.logAdd([{ t: 1000, id: 'm:ser', g: 3, ex: 'm-type', ms: 900, f: 1 }, { t: 2000, id: 'c:ser:pres', g: 1, ex: 'type', p: 0, ms: 1200, el: 2, f: 1 }]);
  const file = await store.exportFile();
  const json = JSON.parse(file);
  assert.equal(json.log.length, 2);
  assert.deepEqual(json.cards, store.state.cards);
  assert.ok(file.split('\n').some((l) => l.startsWith(' "log": [[')), 'журнал записан одной строкой');
  assert.ok(!('log' in JSON.parse(store.exportData())), 'копия для синхронизации и резервные копии журнал не содержат');

  const data = store.parseImport(file);
  assert.equal(data.log.length, 2);
  assert.ok(!Object.keys(data).includes('log'));
  await log.logClear();
  await log.logAdd([{ t: 3000, id: 'm:ir', g: 3, f: 1 }]);
  store.importData(data, 'replace');
  assert.equal(await store.importLog(data), 2);
  assert.ok(!('log' in store.state), 'журнал не попал в прогресс');
  assert.ok(!localStorage.getItem('verbos.v1').includes('"log"'));
  assert.deepEqual((await log.logRange()).map((r) => r.t), [1000, 2000, 3000], 'журнал устройства дополнен, а не заменён');
  assert.equal((await log.logRange())[1].el, 2);
  // Файл без журнала (из прежних версий) импортируется как раньше
  assert.equal(await store.importLog(store.parseImport(store.exportData())), 0);
});
