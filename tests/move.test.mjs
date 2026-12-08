// Переезд веб-версии с GitHub Pages на сайт студии: прогресс едет в адресе (js/move.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

// Старый браузер: прогресс с немецким интерфейсом
const old = JSON.parse(readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8'));
old.settings = { ...old.settings, lang: 'de' };
mem.set('verbos.v1', JSON.stringify(old));

const store = await import('../js/store.js');
const pro = await import('../js/pro.js');
const mv = await import('../js/move.js');

const CARDS = Object.keys(old.cards).length;
const newPage = (hash) => {
  const calls = [];
  return {
    loc: { hostname: 'relaxgames.studio', pathname: '/verbos/app/', search: '', hash },
    hist: { replaceState: (...a) => calls.push(a[2]) },
    calls,
  };
};
// Новый адрес — чистый браузер: свой localStorage, без прогресса
function freshBrowser() {
  mem.clear();
  store.resetAll();
  pro.setPro(null);
}

test('Старый адрес уходит на новый вместе с прогрессом; другие адреса остаются', async () => {
  let went = null;
  const here = await mv.leaveOldHome({ hostname: 'relaxgames.studio', replace: (u) => { went = u; } });
  assert.equal(here, false);
  assert.equal(went, null);
  assert.equal(await mv.leaveOldHome({ hostname: mv.OLD_HOST, replace: (u) => { went = u; } }), true);
  assert.ok(went.startsWith(mv.NEW_URL + mv.MOVE_TAG + 'z'), 'копия сжата и лежит после «#»');
});

test('Новый адрес принимает копию: карточки, язык, Pro; копия убирается из адреса', async () => {
  const url = await mv.moveUrl();
  freshBrowser();
  assert.equal(pro.isPro(), false, 'новым пользователям веба Pro не положен');
  const { loc, hist, calls } = newPage(url.slice(mv.NEW_URL.length));
  const r = await mv.arriveFromOldHome(loc, hist);
  assert.deepEqual(r, { cards: CARDS });
  assert.equal(Object.keys(store.state.cards).length, CARDS);
  assert.equal(store.state.settings.lang, 'de', 'язык интерфейса как на старом адресе');
  assert.equal(store.state.onboarded, true);
  assert.equal(pro.isPro(), true, 'кто занимался в старой версии, сохраняет Pro');
  assert.deepEqual(calls, ['/verbos/app/#/']);

  // Повторный переход со старого адреса ничего не портит: копия объединяется
  const again = newPage(url.slice(mv.NEW_URL.length));
  assert.deepEqual(await mv.arriveFromOldHome(again.loc, again.hist), { cards: CARDS });
  assert.equal(Object.keys(store.state.cards).length, CARDS);
});

test('Pro не переезжает, если на старом адресе его выключили; без прогресса — просто новый адрес', async () => {
  freshBrowser();
  mem.set('verbos.v1', JSON.stringify(old));
  store.importData(store.parseImport(JSON.stringify(old)), 'replace');
  pro.setPro(false);
  const url = await mv.moveUrl();
  freshBrowser();
  const { loc, hist } = newPage(url.slice(mv.NEW_URL.length));
  await mv.arriveFromOldHome(loc, hist);
  assert.equal(Object.keys(store.state.cards).length, CARDS);
  assert.equal(pro.isPro(), false);

  freshBrowser();
  assert.equal(await mv.moveUrl(), mv.NEW_URL);
});

test('Без копии и с испорченной копией ничего не меняется', async () => {
  freshBrowser();
  assert.equal(await mv.arriveFromOldHome(newPage('#/more').loc, newPage().hist), null);
  const bad = newPage(mv.MOVE_TAG + 'zнеbase64');
  assert.equal(await mv.arriveFromOldHome(bad.loc, bad.hist), null);
  assert.deepEqual(bad.calls, ['/verbos/app/#/'], 'испорченная копия тоже убирается из адреса');
  assert.equal(Object.keys(store.state.cards).length, 0);
});
