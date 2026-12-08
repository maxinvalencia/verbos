// Синхронизация магазинной сборки через облако файлов (на iOS — iCloud): два «устройства», одно облако.
// Логика объединения та же, что у Gist (tests/sync.test.mjs); здесь — то, что отличается: включено само,
// прогресс в облаке сжат, журнал держится в окне месяцев, «Удалить всё» заменяет копию в облаке.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };
const warn = console.warn;
console.warn = (...a) => { if (!/Backup not saved|Answer log for/.test(String(a[0]))) warn(...a); };
globalThis.fetch = async () => { throw new Error('в режиме облака сеть приложения не нужна'); };

// ---------- имитация облака ----------
const cloud = { files: new Map(), seq: 0, writes: [], up: true, changed: null };
const provider = {
  id: 'icloud',
  maxLogMonths: 3,
  available: async () => cloud.up,
  list: async () => Object.fromEntries([...cloud.files].map(([name, f]) => [name, { rev: f.rev, size: f.text.length }])),
  read: async (name) => cloud.files.get(name)?.text ?? null,
  write: async (files) => {
    cloud.writes.push(Object.keys(files).sort());
    const out = {};
    for (const [name, text] of Object.entries(files)) {
      if (text == null) cloud.files.delete(name);
      else {
        cloud.files.set(name, { text, rev: 'r' + (++cloud.seq) });
        out[name] = { rev: 'r' + cloud.seq, size: text.length };
      }
    }
    return out;
  },
  onChange: (fn) => { cloud.changed = fn; },
};

const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const log = await import('../js/log.js');
sync.setCloudProvider(provider);
const FILE = sync.SYNC_FILE;

const device = () => ({ state: null, cfg: null, log: [] });
async function on(dev, fn) {
  if (dev.state) store.importData(store.parseImport(dev.state), 'replace');
  else store.resetAll();
  if (dev.cfg) mem.set('verbos.sync', dev.cfg);
  else mem.delete('verbos.sync');
  await log.logClear();
  await log.logAdd(dev.log);
  const out = await fn(store.state);
  dev.log = await log.logRange();
  dev.state = store.exportData();
  dev.cfg = mem.get('verbos.sync') ?? null;
  return out;
}
const cards = (dev) => JSON.parse(dev.state).cards;
let clock = Date.now() - 1e6;
const card = (over = {}) => ({ s: 3, d: 5, reps: 2, ivl: 3, last: ++clock, due: clock + 3 * 864e5, ...over });
const learn = (s, inf) => {
  s.verbs[inf] ??= { intro: ++clock };
  s.cards['m:' + inf] = card();
};
const syncOk = async () => {
  const out = await sync.syncNow({ manual: true });
  assert.equal(out.error, '', 'синхронизация прошла без ошибок');
  return out;
};
const A = device();
const B = device();

test('Включена сама: подключать нечего, копия в облаке создаётся и она сжата', async () => {
  await on(A, async (s) => {
    await sync.startSync();
    assert.ok(sync.syncInfo().connected, 'синхронизация включена без токена');
    assert.equal(sync.syncInfo().kind, 'icloud');
    assert.equal(cloud.files.size, 0, 'пустой прогресс не отправляется');
    learn(s, 'ser');
    learn(s, 'tener');
    store.save(true);
    const out = await syncOk();
    assert.ok(out.created && out.pushed);
  });
  const f = JSON.parse(cloud.files.get(FILE).text);
  assert.equal(f.kind, 'progress');
  assert.equal(f.enc, 'gz', 'прогресс сжат');
  const raw = await log.gunzipText(f.data);
  assert.deepEqual(store.parseImport(raw).cards, cards(A));
  assert.equal(typeof cloud.changed, 'function', 'изменения из облака запускают синхронизацию');
});

test('Новое устройство получает прогресс целиком; без изменений ничего не пишется', async () => {
  await on(B, async () => {
    mem.set('verbos.sync', JSON.stringify({ cloud: 'icloud' }));
    const out = await syncOk();
    assert.ok(out.adopted && !out.pushed);
  });
  assert.deepEqual(cards(B), cards(A));
  cloud.writes.length = 0;
  await on(A, syncOk);
  await on(B, syncOk);
  assert.deepEqual(cloud.writes, [], 'лишних записей нет');
});

test('Новый iPhone успел ответить до того, как iCloud отдал копию: прогресс объединяется, а не заменяется', async () => {
  const C = device();
  const saved = new Map(cloud.files);
  cloud.files.clear(); // iCloud ещё не скачал копию на это устройство
  await on(C, async (s) => {
    mem.set('verbos.sync', JSON.stringify({ cloud: 'icloud' }));
    learn(s, 'poder');
    store.save(true);
    await syncOk(); // запись до первого скачивания iCloud отбросит
  });
  cloud.files.clear();
  for (const [k, v] of saved) cloud.files.set(k, v); // пришла настоящая копия
  const out = await on(C, syncOk);
  assert.ok(out.merged && !out.adopted, 'объединено');
  for (const id of ['m:poder', 'm:ser', 'm:tener']) assert.ok(cards(C)[id], id);
  await on(A, syncOk);
  assert.ok(cards(A)['m:poder'] && cards(A)['m:ser'], 'на первом устройстве ничего не потерялось');
});

test('Ответы с двух устройств объединяются', async () => {
  await on(A, async (s) => { learn(s, 'hablar'); store.save(true); });
  await on(B, async (s) => { learn(s, 'comer'); store.save(true); });
  await on(A, syncOk);
  const outB = await on(B, syncOk);
  assert.ok(outB.merged && outB.pushed);
  const outA = await on(A, syncOk);
  assert.ok(outA.merged && !outA.pushed);
  assert.deepEqual(cards(A), cards(B));
  for (const id of ['m:hablar', 'm:comer', 'm:ser']) assert.ok(cards(A)[id], id);
});

test('Журнал ответов в облаке — только за последние месяцы, старые месяцы убираются', async () => {
  const month = (back) => { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - back); return d.getTime(); };
  await on(A, async () => {
    await log.logAdd([
      { t: month(0), id: 'm:ser', g: 3 },
      { t: month(2), id: 'm:ser', g: 2 },
      { t: month(5), id: 'm:tener', g: 1 }, // за окном в 3 месяца
    ]);
    await syncOk();
  });
  const months = [...cloud.files.keys()].filter((n) => n.startsWith('verbos-log-'));
  assert.equal(months.length, 2, 'в облаке два месяца из трёх');
  assert.ok(!months.includes(`verbos-log-${log.monthOf(month(5))}.json`));
  await on(B, syncOk);
  assert.equal(B.log.length, 2, 'на втором устройстве — месяцы из облака');
  assert.equal(A.log.length, 3, 'старый месяц остался на первом устройстве');
});

test('iCloud недоступен (не выполнен вход): ничего не трогается, статус это показывает', async () => {
  cloud.up = false;
  await on(A, async (s) => {
    learn(s, 'vivir');
    store.save(true);
    const out = await sync.syncNow({ manual: true });
    assert.equal(out.skipped, 'unavailable');
    assert.equal(sync.syncInfo().available, false);
  });
  cloud.up = true;
  await on(A, async () => {
    const out = await syncOk();
    assert.ok(out.pushed, 'когда iCloud вернулся, ответы ушли');
    assert.equal(sync.syncInfo().available, true);
  });
});

test('«Удалить всё» заменяет копию в облаке пустой: прогресс не возвращается из iCloud', async () => {
  await on(A, async () => {
    sync.resetSync();
    store.resetAll();
    await log.logClear();
    await syncOk();
    assert.equal(Object.keys(store.state.cards).length, 0, 'прогресс не вернулся');
    assert.equal((await log.logRange()).length, 0, 'журнал не вернулся');
  });
  assert.ok(![...cloud.files.keys()].some((n) => n.startsWith('verbos-log-')), 'журнал в облаке удалён');
  const out = await on(B, syncOk);
  assert.ok(out.adopted, 'другое устройство приняло замену');
  assert.equal(Object.keys(cards(B)).length, 0);
});
