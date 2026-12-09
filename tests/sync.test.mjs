// Тесты синхронизации: два «устройства» и имитация GitHub Gist (без сети и браузера).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };
const warn = console.warn;
console.warn = (...a) => { if (!/Backup not saved|Answer log for/.test(String(a[0]))) warn(...a); }; // IndexedDB в тестах нет; нечитаемый журнал проверяется нарочно

// ---------- имитация GitHub ----------
const TOKEN = 'ghp_test_token';
const gh = { gists: new Map(), seq: 0, calls: [], down: false, truncate: false };
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => body });
const view = (g, full) => ({
  id: g.id,
  html_url: 'https://gist.github.com/u/' + g.id,
  public: g.public,
  files: Object.fromEntries(Object.entries(g.files).map(([name, content]) => [name, full
    ? { filename: name, size: content.length, raw_url: `https://gist.githubusercontent.com/raw/${g.id}/${name}`, truncated: gh.truncate, content: gh.truncate ? content.slice(0, 10) : content }
    : { filename: name, size: content.length }])),
  ...(full ? { history: [{ version: g.version }] } : {}),
});
globalThis.fetch = async (url, opts = {}) => {
  if (gh.down) throw new TypeError('fetch failed');
  const u = new URL(url);
  const method = opts.method || 'GET';
  if (u.host === 'gist.githubusercontent.com') {
    const [, , id, name] = u.pathname.split('/');
    gh.calls.push('RAW');
    return res(200, gh.gists.get(id).files[name]);
  }
  gh.calls.push(`${method} ${u.pathname.replace(/g\d+/, ':id')}`);
  assert.equal(opts.cache, 'no-store', 'ответы GitHub не берутся из кэша браузера');
  if (opts.headers.Authorization !== 'Bearer ' + TOKEN) return res(401, { message: 'Bad credentials' });
  const body = opts.body ? JSON.parse(opts.body) : null;
  const put = (g) => {
    for (const [name, f] of Object.entries(body.files)) g.files[name] = f.content;
    g.version = 'v' + (++gh.seq);
    return g;
  };
  const m = u.pathname.match(/^\/gists(?:\/(g\d+))?(\/commits)?$/);
  if (!m) return res(404, {});
  const [, id, commits] = m;
  if (!id) {
    if (method === 'POST') {
      const g = put({ id: 'g' + (++gh.seq), public: body.public, files: {} });
      gh.gists.set(g.id, g);
      return res(201, view(g, true));
    }
    return res(200, [...gh.gists.values()].map((g) => view(g, false)));
  }
  const g = gh.gists.get(id);
  if (!g) return res(404, { message: 'Not Found' });
  if (commits) return res(200, [{ version: g.version }]);
  if (method === 'PATCH') return res(200, view(put(g), true));
  return res(200, view(g, true));
};
const count = (what) => gh.calls.filter((c) => c.startsWith(what)).length;

const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const log = await import('../js/log.js');
const FILE = sync.SYNC_FILE;
const remote = () => JSON.parse([...gh.gists.values()][0].files[FILE]);

// ---------- устройства ----------
// Устройство = прогресс + служебные данные синхронизации; on() «берёт устройство в руки»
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
const sig = (dev) => sync.progressSig(JSON.parse(dev.state));
const cards = (dev) => JSON.parse(dev.state).cards;
let clock = Date.now() - 1e6;
const card = (over = {}) => ({ s: 3, d: 5, reps: 2, ivl: 3, last: ++clock, due: clock + 3 * 864e5, ...over });
const learn = (s, inf, over) => {
  s.verbs[inf] ??= { intro: ++clock };
  s.cards['m:' + inf] = card(over);
  s.cards[`c:${inf}:pres`] = card(over);
};
const syncOk = async () => {
  const out = await sync.syncNow({ manual: true });
  assert.equal(out.error, '', 'синхронизация прошла без ошибок');
  return out;
};

const A = device();
const B = device();

test('Первое подключение создаёт закрытую копию; токен в неё не попадает', async () => {
  await on(A, async (s) => {
    learn(s, 'ser');
    learn(s, 'tener');
    s.settings.newVerbsPerDay = 9;
    store.save(true);
    const out = await sync.connect(TOKEN);
    assert.ok(out.created && out.pushed);
    assert.ok(sync.syncInfo().connected);
  });
  const g = [...gh.gists.values()][0];
  assert.equal(g.public, false, 'Gist закрытый');
  assert.deepEqual(remote().cards, cards(A));
  assert.ok(remote().sync.gen, 'в копии записано поколение');
  assert.ok(!g.files[FILE].includes(TOKEN), 'токена нет в облаке');
  assert.ok(!A.state.includes(TOKEN), 'токена нет в экспорте и резервных копиях');
  assert.ok(A.cfg.includes(TOKEN), 'токен лежит отдельно от прогресса');
  // Копия в облаке — обычный файл прогресса: его принимает «Импорт»
  assert.equal(Object.keys(store.parseImport(g.files[FILE]).cards).length, 4);
});

test('Новое устройство получает прогресс целиком, вместе с настройками', async () => {
  await on(B, async () => {
    const out = await sync.connect(TOKEN);
    assert.ok(out.adopted && !out.created && !out.pushed);
  });
  assert.deepEqual(cards(B), cards(A));
  assert.equal(JSON.parse(B.state).settings.newVerbsPerDay, 9);
  assert.equal(gh.gists.size, 1, 'вторая копия не создаётся');
});

test('Без изменений копия не скачивается и не отправляется', async () => {
  await on(A, syncOk);
  gh.calls.length = 0;
  await on(A, syncOk);
  assert.deepEqual(gh.calls, ['GET /gists/:id/commits']);
});

test('Ответы с двух устройств объединяются: побеждает более свежая карточка, ничего не теряется', async () => {
  await on(A, async (s) => {
    learn(s, 'hablar');
    s.cards['m:ser'] = card({ s: 10 });
    store.save(true);
  });
  await on(B, async (s) => {
    learn(s, 'comer');
    s.cards['m:ser'] = card({ s: 20 }); // отвечали позже, чем на A
    s.settings.newVerbsPerDay = 3;
    store.save(true);
  });
  await on(A, syncOk);
  const outB = await on(B, syncOk);
  assert.ok(outB.merged && outB.pushed);
  const outA = await on(A, syncOk);
  assert.ok(outA.merged && !outA.pushed, 'A получил всё и отправлять ему нечего');
  assert.equal(sig(A), sig(B));
  for (const id of ['m:hablar', 'm:comer', 'c:tener:pres']) assert.ok(cards(A)[id] && cards(B)[id], id);
  assert.equal(cards(A)['m:ser'].s, 20);
  assert.equal(JSON.parse(A.state).settings.newVerbsPerDay, 9, 'настройки у каждого устройства свои');
  assert.equal(JSON.parse(B.state).settings.newVerbsPerDay, 3);
});

test('Разошедшиеся устройства сходятся к одному состоянию и перестают отправлять', async () => {
  // Старые данные без отметок времени: у каждого устройства своя версия
  await on(A, async (s) => {
    s.seenTenses.perf = 1000;
    s.profile.name = 'Ana';
    s.verbs.ser.susp = true;
    s.days['2026-01-01'] = { n: 10, ok: 8, newC: 2, newV: 1, ms: 5000 };
    s.cards['m:tener'] = { s: 1, d: 5, reps: 1, last: 500, due: 900 };
    store.save(true);
  });
  await on(B, async (s) => {
    s.seenTenses.perf = 2000;
    s.profile.name = 'Zoe';
    s.verbs.ser.susp = false;
    s.days['2026-01-01'] = { n: 4, ok: 4, newC: 5, newV: 0, ms: 9000, bonusV: 5 };
    s.cards['m:tener'] = { s: 2, d: 5, reps: 1, last: 500, due: 950 }; // та же отметка времени, другое содержимое
    store.save(true);
  });
  for (let i = 0; i < 2; i++) {
    await on(A, syncOk);
    await on(B, syncOk);
  }
  assert.equal(sig(A), sig(B));
  assert.deepEqual(JSON.parse(A.state).days['2026-01-01'], { n: 10, ok: 8, newC: 5, newV: 1, ms: 9000, bonusV: 5 });
  assert.equal(JSON.parse(A.state).seenTenses.perf, 1000);
  gh.calls.length = 0;
  for (let i = 0; i < 2; i++) {
    await on(A, syncOk);
    await on(B, syncOk);
  }
  assert.equal(count('PATCH'), 0, 'лишних отправок нет');
  assert.equal(count('GET /gists/:id/commits'), 4);
});

// ---------- ответы за день с двух устройств ----------
const prog = (days) => ({ cards: {}, verbs: {}, days: structuredClone(days), unlocked: ['pres'], unlockedAt: {}, seenTenses: {}, lastExport: 0, profile: { name: '', avatar: '' } });
const mergedDays = (a, b) => {
  const s = prog(a);
  store.mergeProgress(s, prog(b));
  return s.days;
};
const K = '2026-12-01';

test('Ответы за день с двух устройств складываются: 6 + 6 = 12 в обе стороны, повторно не удваиваются', () => {
  const phone = { [K]: { n: 6, ok: 5, newC: 2, newV: 1, ms: 6000, by: { P: [6, 5, 6000] } } };
  const tablet = { [K]: { n: 6, ok: 4, newC: 3, newV: 1, ms: 9000, by: { T: [6, 4, 9000] } } };
  const ab = mergedDays(phone, tablet);
  const ba = mergedDays(tablet, phone);
  assert.deepEqual(ab, ba, 'результат не зависит от того, на каком устройстве объединяли');
  assert.equal(ab[K].n, 12);
  assert.equal(ab[K].ok, 9);
  assert.equal(ab[K].ms, 15000);
  assert.equal(ab[K].newC, 3, 'новые карточки — максимум');
  assert.equal(ab[K].newV, 1);
  assert.deepEqual(ab[K].by, { P: [6, 5, 6000], T: [6, 4, 9000] });
  // Повторное объединение (с собой, с прежней копией любого устройства) ничего не меняет
  assert.deepEqual(mergedDays(ab, ab), ab);
  assert.deepEqual(mergedDays(ab, phone), ab);
  assert.deepEqual(mergedDays(tablet, ab), ab);
  // Телефон ответил ещё 2 раза — прибавляется только это
  const more = structuredClone(ab);
  more[K].n += 2;
  more[K].by.P[0] += 2;
  assert.equal(mergedDays(ab, more)[K].n, 14);
  assert.equal(mergedDays(more, tablet)[K].n, 14);
  // День засчитан: 12 ответов, хотя ни на одном устройстве нет 10
  const s = prog(phone);
  store.mergeProgress(s, prog(tablet));
  assert.equal(store.streakOf(s.days, { today: K }).todayDone, true);
  // Отметка «всё сделано» — «или»
  assert.equal(mergedDays({ [K]: { n: 2, ok: 2, newC: 0, newV: 0, ms: 1 } }, { [K]: { n: 1, ok: 1, newC: 0, newV: 0, ms: 1, done: 1 } })[K].done, 1);
});

test('День старого формата (без счётчиков по устройствам) объединяется максимумом, как раньше', () => {
  const a = { [K]: { n: 10, ok: 8, newC: 2, newV: 1, ms: 5000 } };
  const b = { [K]: { n: 4, ok: 4, newC: 5, newV: 0, ms: 9000, bonusV: 5 } };
  const want = { n: 10, ok: 8, newC: 5, newV: 1, ms: 9000, bonusV: 5 };
  assert.deepEqual(mergedDays(a, b)[K], want, 'новых полей не появляется');
  assert.deepEqual(mergedDays(b, a)[K], want);
  // Одна копия нового формата, другая — старого
  const c = { [K]: { n: 3, ok: 3, newC: 0, newV: 0, ms: 3000, by: { P: [3, 3, 3000] } } };
  assert.equal(mergedDays(a, c)[K].n, 10);
  assert.deepEqual(mergedDays(a, c), mergedDays(c, a));
});

test('Старая версия увеличила только n: ответы не теряются и не удваиваются', () => {
  // Телефон (новая версия): 6 ответов. Планшет со старой версией взял этот день целиком и ответил ещё 4:
  // n вырос, by остался телефонным
  const phone = { [K]: { n: 6, ok: 6, newC: 0, newV: 0, ms: 6000, by: { P: [6, 6, 6000] } } };
  const old = { [K]: { n: 10, ok: 9, newC: 0, newV: 0, ms: 10000, by: { P: [6, 6, 6000] } } };
  const m = mergedDays(phone, old);
  assert.equal(m[K].n, 10);
  assert.deepEqual(m, mergedDays(old, phone));
  // Телефон ответил ещё раз поверх объединённого: 11, и повторное объединение со старой копией это сохраняет
  m[K].n += 1;
  m[K].by.P[0] += 1;
  assert.equal(mergedDays(m, old)[K].n, 11);
  assert.equal(mergedDays(old, m)[K].n, 11);
});

test('Идентификатор устройства лежит отдельно от прогресса и не попадает в экспорт', async () => {
  await on(device(), async () => {
    const id = store.deviceId();
    assert.ok(id && mem.get(store.DEVICE_KEY) === id);
    assert.equal(store.deviceId(), id, 'один и тот же');
    assert.ok(!store.exportData().includes(store.DEVICE_KEY));
  });
});

test('Пауза глагола и убранное время переносятся, а не возвращаются обратно', async () => {
  await on(A, async (s) => {
    s.unlocked = ['pres', 'perf', 'indef'];
    s.unlockedAt = { perf: ++clock, indef: clock };
    store.save(true);
    await syncOk();
  });
  await on(B, async (s) => {
    await syncOk();
    assert.deepEqual([...s.unlocked].sort(), ['indef', 'perf', 'pres']);
    // На B убираем время и ставим глагол на паузу
    s.unlocked = s.unlocked.filter((t) => t !== 'perf');
    s.unlockedAt.perf = ++clock;
    s.verbs.tener.susp = true;
    s.verbs.tener.suspAt = ++clock;
    store.save(true);
    await syncOk();
    assert.ok(!store.state.unlocked.includes('perf'), 'объединение с облаком не вернуло время');
  });
  await on(A, async (s) => {
    await syncOk();
    assert.ok(!s.unlocked.includes('perf') && s.unlocked.includes('indef'));
    assert.equal(s.verbs.tener.susp, true);
    s.verbs.tener.susp = false;
    s.verbs.tener.suspAt = ++clock;
    store.save(true);
    await syncOk();
  });
  await on(B, async (s) => {
    await syncOk();
    assert.equal(s.verbs.tener.susp, false, 'более позднее действие отменило паузу');
  });
  assert.equal(sig(A), sig(B));
});

test('Восстановленная копия заменяет прогресс на другом устройстве, но не его неотправленные ответы', async () => {
  const old = A.state; // «резервная копия» до новых ответов
  await on(A, async (s) => {
    learn(s, 'vivir');
    store.save(true);
    await syncOk();
  });
  await on(B, async (s) => {
    await syncOk();
    assert.ok(s.cards['m:vivir']);
  });
  // B отвечает без сети
  await on(B, async (s) => {
    s.cards['m:comer'] = card({ s: 77, last: Date.now() + 5000 });
    s.settings.sessionSize = 35;
    store.save(true);
  });
  // A восстанавливает старую копию (как «Ещё» → «Резервные копии» → «Восстановить»)
  const genBefore = remote().sync.gen;
  await on(A, async () => {
    store.importData(store.parseImport(old), 'replace');
    sync.markReplaced();
    const out = await syncOk();
    assert.ok(out.pushed && !out.pulled, 'копия в облаке заменена, а не объединена');
    assert.ok(!store.state.cards['m:vivir']);
  });
  assert.notEqual(remote().sync.gen, genBefore, 'поколение сменилось');
  assert.ok(!remote().cards['m:vivir']);
  await on(B, async (s0) => {
    assert.ok(s0.cards['m:vivir']);
    const out = await syncOk();
    assert.ok(out.adopted && out.pushed);
    const s = store.state;
    assert.ok(!s.cards['m:vivir'], 'отправленное раньше заменено восстановленной копией');
    assert.equal(s.cards['m:comer'].s, 77, 'ответ, данный без сети, сохранён');
    assert.equal(s.settings.sessionSize, 35, 'настройки устройства остались');
  });
  await on(A, async (s) => {
    await syncOk();
    assert.equal(s.cards['m:comer'].s, 77);
  });
  assert.equal(sig(A), sig(B));
});

test('Неверный токен: синхронизация не подключается, прогресс не меняется', async () => {
  const C = device();
  await on(C, async (s) => {
    learn(s, 'ir');
    store.save(true);
    const before = sync.progressSig(store.state);
    await assert.rejects(sync.connect('wrong'), (e) => e.code === 'auth');
    assert.equal(sync.syncInfo().connected, false);
    assert.equal(sync.progressSig(store.state), before);
  });
  assert.equal(C.cfg, null);
});

test('Сбой сети не теряет ответы: они уходят при следующей синхронизации', async () => {
  await on(A, async (s) => {
    learn(s, 'salir');
    store.save(true);
    gh.down = true;
    const out = await sync.syncNow({ manual: true });
    assert.equal(out.error, 'network');
    assert.equal(sync.syncInfo().error, 'network');
    assert.ok(store.state.cards['m:salir']);
    gh.down = false;
    const again = await syncOk();
    assert.ok(again.pushed);
    assert.equal(sync.syncInfo().error, '');
  });
  assert.ok(remote().cards['m:salir']);
});

test('Копия больше 1 МБ (обрезанный ответ GitHub) читается по прямой ссылке', async () => {
  await on(A, async (s) => {
    learn(s, 'poner');
    store.save(true);
    await syncOk();
  });
  gh.truncate = true;
  gh.calls.length = 0;
  await on(B, async (s) => {
    const out = await syncOk();
    assert.ok(out.merged);
    assert.ok(s.cards['m:poner']);
  });
  assert.equal(count('RAW'), 1);
  gh.truncate = false;
});

test('Копия от более новой версии приложения и нечитаемая копия не трогаются', async () => {
  const g = [...gh.gists.values()][0];
  const good = g.files[FILE];
  await on(A, async (s) => {
    learn(s, 'venir');
    store.save(true);
    const before = sync.progressSig(store.state);

    g.files[FILE] = JSON.stringify({ ...JSON.parse(good), v: store.DATA_VERSION + 1 });
    g.version = 'newer';
    gh.calls.length = 0;
    assert.equal((await sync.syncNow()).error, 'newer');
    assert.ok(sync.syncNeedsAttention('newer'));

    g.files[FILE] = '{"oops":';
    g.version = 'broken';
    assert.equal((await sync.syncNow()).error, 'bad-remote');
    assert.equal(count('PATCH'), 0, 'сама копия не перезаписывается');
    assert.equal(sync.progressSig(store.state), before, 'прогресс на устройстве не изменился');

    // По кнопке «Перезаписать копию в облаке»
    const out = await sync.overwriteRemote();
    assert.ok(out.pushed && !out.error);
  });
  assert.ok(remote().cards['m:venir']);
  await on(B, syncOk); // B принимает перезаписанную копию
  await on(A, syncOk);
  assert.equal(sig(A), sig(B));
});

test('Копию удалили на GitHub: она создаётся заново из прогресса устройства', async () => {
  gh.gists.clear();
  await on(A, async () => {
    const out = await syncOk();
    assert.ok(out.created && out.pushed);
  });
  assert.equal(gh.gists.size, 1);
  assert.deepEqual(remote().cards, cards(A));
  await on(B, async () => {
    const out = await syncOk();
    assert.ok(!out.created, 'второе устройство находит новую копию, а не создаёт свою');
  });
  assert.equal(gh.gists.size, 1);
  assert.equal(sig(A), sig(B));
});

test('Токен истёк: синхронизация ждёт новый токен и продолжает с той же копией', async () => {
  await on(A, async (s) => {
    const cfg = JSON.parse(mem.get('verbos.sync'));
    mem.set('verbos.sync', JSON.stringify({ ...cfg, token: 'expired' }));
    learn(s, 'dar');
    store.save(true);
    assert.equal((await sync.syncNow({ manual: true })).error, 'auth');
    gh.calls.length = 0;
    assert.deepEqual(await sync.syncNow(), { skipped: 'auth' });
    assert.equal(gh.calls.length, 0, 'с негодным токеном приложение само не стучится');
    const out = await sync.connect(TOKEN);
    assert.ok(out.pushed && !out.created && !out.adopted);
    assert.equal(JSON.parse(mem.get('verbos.sync')).gistId, cfg.gistId);
    assert.equal(sync.syncInfo().error, '');
  });
  assert.equal(gh.gists.size, 1);
  assert.ok(remote().cards['m:dar']);
});

test('Отключение: токен удаляется, копия в облаке и прогресс остаются', async () => {
  await on(A, async () => {
    const n = Object.keys(store.state.cards).length;
    sync.disconnect();
    assert.equal(sync.syncInfo().connected, false);
    assert.equal(mem.get('verbos.sync'), undefined);
    assert.deepEqual(await sync.syncNow(), { skipped: 'off' });
    assert.equal(Object.keys(store.state.cards).length, n);
  });
  assert.equal(gh.gists.size, 1);
});

// ---------- журнал ответов ----------
const LOG_FILES = () => Object.keys([...gh.gists.values()][0].files).filter((n) => n.startsWith('verbos-log-')).sort();
const answer = (t, id, g = 3) => ({ t, id, g, ex: 'type', p: 1, ms: 2500, el: 3.2, f: log.F.SCHED });
const keys = (dev) => dev.log.map((r) => r.k);

test('Журнал ответов переносится между устройствами и объединяется по месяцам', async () => {
  gh.gists.clear();
  const P = device();
  const Q = device();
  const nov = Date.UTC(2026, 10, 30, 23, 59, 0);
  const dec = Date.UTC(2026, 11, 1, 0, 0, 5);
  await on(P, async (s) => {
    learn(s, 'ser');
    store.save(true);
    await log.logAdd([answer(nov, 'm:ser'), answer(dec, 'c:ser:pres', 1)]);
    const out = await sync.connect(TOKEN);
    assert.ok(out.created);
  });
  assert.deepEqual(LOG_FILES(), ['verbos-log-2026-11.json', 'verbos-log-2026-12.json'], 'месяц считается по всемирному времени');
  assert.ok(!remote().log, 'в файле прогресса журнала нет');

  await on(Q, async () => {
    const out = await sync.connect(TOKEN);
    assert.ok(out.adopted);
  });
  assert.deepEqual(keys(Q), keys(P), 'новое устройство получило журнал');
  assert.deepEqual(Q.log[1], P.log[1], 'запись дошла без потерь');

  // Оба устройства отвечают, не зная друг о друге
  await on(P, () => log.logAdd([answer(dec + 1000, 'm:ser')]));
  await on(Q, () => log.logAdd([answer(dec + 2000, 'c:ser:pres')]));
  gh.calls.length = 0;
  await on(P, async () => {
    const out = await syncOk();
    assert.ok(out.pushed, 'новые записи журнала отправляются, даже если прогресс не менялся');
  });
  const body = [...gh.gists.values()][0];
  assert.deepEqual(count('PATCH'), 1);
  await on(Q, syncOk);
  await on(P, syncOk);
  assert.equal(P.log.length, 4);
  assert.deepEqual(keys(P), keys(Q));
  assert.ok(body.files['verbos-log-2026-12.json'].length < 2000, 'журнал лежит сжатым');

  gh.calls.length = 0;
  await on(P, syncOk);
  await on(Q, syncOk);
  assert.equal(count('PATCH'), 0, 'без новых ответов журнал не отправляется');
});

test('Нечитаемый файл журнала в облаке не мешает синхронизации прогресса', async () => {
  const g = [...gh.gists.values()][0];
  const P = device();
  await on(P, async () => {
    await sync.connect(TOKEN); // прогресс взят из облака: объект состояния теперь новый
    const s = store.state;
    g.files['verbos-log-2026-12.json'] = 'мусор';
    g.files['verbos-log-2031-01.json'] = '{"kind":"log","enc":"gz","data":"!!!"}';
    g.version = 'damaged';
    learn(s, 'vivir');
    store.save(true);
    const out = await syncOk();
    assert.ok(out.pushed);
    assert.ok(remote().cards['m:vivir'], 'прогресс синхронизирован');
    assert.ok((await log.logRange()).length >= 4, 'журнал устройства цел');
  });
});

test('Статус Pro не синхронизируется: его нет в облаке, и облако его не меняет', async () => {
  const pro = await import('../js/pro.js');
  const P = device();
  await on(P, async () => {
    await sync.connect(TOKEN);
    pro.setPro(false);
    learn(store.state, 'comer');
    store.save(true);
    await syncOk();
    assert.equal(pro.isPro(), false, 'синхронизация статус не трогает');
  });
  for (const content of Object.values([...gh.gists.values()][0].files)) {
    assert.ok(!/verbos\.pro|"pro"/i.test(content), 'в облаке статуса Pro нет');
  }
  assert.ok(!P.state.includes('verbos.pro'), 'и в прогрессе устройства тоже');
  assert.equal(mem.get('verbos.pro'), '0', 'статус лежит отдельно от прогресса');
  pro.setPro(null);
});

test('Подпись прогресса меняется от цели серии и достижений: такая правка уходит в облако без новых ответов', () => {
  const s = store.parseImport(JSON.stringify(store.state));
  const before = sync.progressSig(s);
  assert.equal(sync.progressSig({ ...s, streakGoal: { days: 30, at: 5 } }) === before, false);
  assert.equal(sync.progressSig({ ...s, ach: { v1: 5 } }) === before, false);
  // Прогресс прежних версий без этих полей даёт ту же подпись, что и с пустыми
  const old = { ...s };
  delete old.ach;
  delete old.streakGoal;
  assert.equal(sync.progressSig(old), sync.progressSig({ ...s, ach: {}, streakGoal: null }));
});
