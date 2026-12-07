// Магазинная сборка (Capacitor): определение платформы, нативная копия прогресса, поставщик покупки,
// ошибки нативного распознавания речи, сборка native/www. Без WebView: модули Capacitor — заглушки.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { isNative, nativePlatform, plugin } = await import('../js/platform.js');
const mirrorMod = await import('../js/native/mirror.js');
const { createMirror, parseCopy, latestCopy, restorePlan, PROGRESS_KEY, PRO_KEY, MIRROR_FILES } = mirrorMod;
const { createStoreProvider, isOwnedTransaction, isCancelError, isPendingError } = await import('../js/native/purchase.js');
const { nativeSpeechError } = await import('../js/speech.js');
const { nativeIndex, buildNative, WEB_ENTRY, NATIVE_ENTRY } = await import('../tools/build-native.mjs');

const memStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const fakeFs = (files = {}) => {
  const m = new Map(Object.entries(files));
  return {
    m,
    writes: [],
    readFile: async ({ path }) => {
      if (!m.has(path)) throw new Error('File does not exist');
      return { data: m.get(path) };
    },
    writeFile: async function ({ path, data }) {
      this.writes.push(path);
      m.set(path, data);
      return { uri: 'file:///' + path };
    },
  };
};
const progress = (cards = 3) => JSON.stringify({ app: 'verbos-es', v: 1, cards: Object.fromEntries([...Array(cards)].map((_, i) => ['c' + i, { reps: 1 }])) });
const copyText = (at, prog, pro = null) => JSON.stringify({ format: 1, at, progress: prog, pro });

test('Платформа: без Capacitor — веб, с Capacitor — магазинная сборка', () => {
  delete globalThis.Capacitor;
  assert.equal(isNative(), false);
  assert.equal(nativePlatform(), 'web');
  assert.equal(plugin('Filesystem'), null);
  // В браузере Capacitor бывает подключён и без нативной оболочки: тогда это не магазинная сборка
  globalThis.Capacitor = { isNativePlatform: () => false, getPlatform: () => 'web', Plugins: { Filesystem: {} } };
  assert.equal(isNative(), false);
  assert.equal(plugin('Filesystem'), null);
  const fs = {};
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { Filesystem: fs } };
  assert.equal(isNative(), true);
  assert.equal(nativePlatform(), 'ios');
  assert.equal(plugin('Filesystem'), fs);
  assert.equal(plugin('Nope'), null);
  globalThis.Capacitor = { isNativePlatform: () => { throw new Error('bridge'); } };
  assert.equal(isNative(), false);
  delete globalThis.Capacitor;
});

test('Копия прогресса: ключи те же, что у store.js и pro.js', async () => {
  const src = (f) => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');
  assert.match(src('store.js'), new RegExp(`export const PROGRESS_KEY = '${PROGRESS_KEY}'`));
  assert.match(src('pro.js'), new RegExp(`export const PRO_KEY = '${PRO_KEY}'`));
});

test('Копия прогресса: разбор, выбор свежей, испорченные файлы пропускаются', () => {
  assert.equal(parseCopy(null), null);
  assert.equal(parseCopy('{oops'), null);
  assert.equal(parseCopy(copyText(1, '{not json')), null); // прогресс внутри испорчен
  assert.equal(parseCopy(JSON.stringify({ format: 2, at: 1, progress: progress() })), null);
  assert.equal(parseCopy(copyText(5, progress(), 'x')).pro, null);
  const best = latestCopy([copyText(10, progress(1), '0'), copyText(20, progress(2), '1')]);
  assert.equal(best.slot, 1);
  assert.equal(best.at, 20);
  assert.equal(best.pro, '1');
  // Свежий файл оборван при записи — берётся предыдущий
  assert.equal(latestCopy([copyText(10, progress(1)), '{"format":1,"at":30,"progr']).slot, 0);
  assert.equal(latestCopy([null, null]), null);
});

test('Копия прогресса: что возвращать при запуске', () => {
  const copy = { at: 1, progress: 'P', pro: '1' };
  assert.deepEqual(restorePlan({ progress: null, pro: null }, copy), { progress: 'P', pro: '1' });
  assert.deepEqual(restorePlan({ progress: 'mine', pro: null }, copy), { progress: null, pro: '1' });
  assert.deepEqual(restorePlan({ progress: 'mine', pro: '0' }, copy), { progress: null, pro: null });
  assert.deepEqual(restorePlan({ progress: null, pro: null }, null), { progress: null, pro: null });
  assert.deepEqual(restorePlan({ progress: null, pro: null }, { ...copy, pro: null }), { progress: 'P', pro: null });
});

test('Копия прогресса: WebView потерял localStorage — прогресс и Pro возвращаются', async () => {
  const p = progress(5);
  const fs = fakeFs({ [MIRROR_FILES[0]]: copyText(100, progress(1)), [MIRROR_FILES[1]]: copyText(200, p, '1') });
  const st = memStorage();
  const r = await createMirror(fs, st).restore();
  assert.equal(r.progress, p);
  assert.equal(r.at, 200);
  assert.equal(st.getItem(PROGRESS_KEY), p);
  assert.equal(st.getItem(PRO_KEY), '1');
  assert.equal(fs.writes.length, 0);
});

test('Копия прогресса: свой прогресс не заменяется, нет копии — ничего не происходит', async () => {
  const st = memStorage({ [PROGRESS_KEY]: progress(7) });
  const r = await createMirror(fakeFs({ [MIRROR_FILES[0]]: copyText(1, progress(1)) }), st).restore();
  assert.equal(r.progress, null);
  assert.equal(st.getItem(PROGRESS_KEY), progress(7));
  const empty = memStorage();
  const r2 = await createMirror(fakeFs(), empty).restore();
  assert.equal(r2.progress, null);
  assert.equal(empty.getItem(PROGRESS_KEY), null);
});

test('Копия прогресса: запись по очереди в два файла, без лишних записей, пустым не затирается', async () => {
  let now = 1000;
  const fs = fakeFs({ [MIRROR_FILES[0]]: copyText(500, progress(1)) });
  const st = memStorage();
  const m = createMirror(fs, st, { now: () => now++ });
  await m.restore(); // свежая копия в файле A → следующая запись в B
  st.m.delete(PROGRESS_KEY);
  await m.save(); // прогресса нет — не пишем
  assert.equal(fs.writes.length, 0);
  st.setItem(PROGRESS_KEY, progress(2));
  await m.save();
  assert.deepEqual(fs.writes, [MIRROR_FILES[1]]);
  await m.save(); // ничего не изменилось
  assert.equal(fs.writes.length, 1);
  st.setItem(PRO_KEY, '1');
  await m.save();
  assert.deepEqual(fs.writes, [MIRROR_FILES[1], MIRROR_FILES[0]]);
  const best = latestCopy(MIRROR_FILES.map((f) => fs.m.get(f)));
  assert.equal(best.progress, progress(2));
  assert.equal(best.pro, '1');
  // Просьбы во время записи сливаются: последняя версия обязательно записана
  st.setItem(PROGRESS_KEY, progress(3));
  const a = m.save();
  st.setItem(PROGRESS_KEY, progress(4));
  m.save();
  await a;
  await m.save();
  assert.equal(latestCopy(MIRROR_FILES.map((f) => fs.m.get(f))).progress, progress(4));
});

test('Копия прогресса: ошибка записи не роняет приложение', async () => {
  const fs = fakeFs();
  fs.writeFile = async () => { throw new Error('disk full'); };
  const st = memStorage({ [PROGRESS_KEY]: progress(1) });
  const m = createMirror(fs, st);
  await m.restore();
  const warn = console.warn;
  console.warn = () => {};
  await m.save();
  console.warn = warn;
});

// ---------- покупка ----------
const ID = 'verbos.pro.forever';
const fakeStore = (over = {}) => {
  const calls = [];
  const purchases = over.purchases ?? [];
  return {
    calls,
    isBillingSupported: async () => ({ isBillingSupported: over.billing ?? true }),
    getProducts: async (o) => { calls.push(['getProducts', o]); return { products: over.products ?? [{ identifier: ID, priceString: '4,99 €' }] }; },
    getPurchases: async (o) => { calls.push(['getPurchases', o]); if (over.offline) throw new Error('offline'); return { purchases }; },
    purchaseProduct: async (o) => { calls.push(['purchaseProduct', o]); if (over.purchaseError) throw over.purchaseError; return over.transaction ?? { productIdentifier: ID, transactionId: '1' }; },
    restorePurchases: async () => { calls.push(['restorePurchases']); },
  };
};

test('Покупка: какая транзакция даёт Pro', () => {
  assert.ok(isOwnedTransaction({ productIdentifier: ID }, ID));
  assert.ok(isOwnedTransaction({ productIdentifier: ID, purchaseState: '1' }, ID));
  assert.ok(!isOwnedTransaction({ productIdentifier: ID, purchaseState: '0' }, ID)); // ожидает оплаты
  assert.ok(!isOwnedTransaction({ productIdentifier: ID, revocationDate: '2026-01-01' }, ID)); // возврат
  assert.ok(!isOwnedTransaction({ productIdentifier: 'other' }, ID));
  assert.ok(!isOwnedTransaction(null, ID));
  assert.ok(isCancelError(new Error('User cancelled')));
  assert.ok(isCancelError({ message: 'Purchase is not purchased', code: 'USER_CANCELED' }));
  assert.ok(!isCancelError(new Error('Billing is not available')));
  assert.ok(isPendingError(new Error('Transaction pending')));
  assert.ok(isPendingError({ message: 'Purchase is pending', code: 'PURCHASE_PENDING' }));
});

test('Покупка: поставщик для js/pro.js — товар, покупка, отмена, восстановление', async () => {
  const s = fakeStore();
  const p = createStoreProvider(s, { productId: ID });
  assert.equal(p.defaultPro, false);
  assert.equal(p.available(), true);
  assert.deepEqual(await p.product(), { id: ID, price: '4,99 €' });
  assert.equal(s.calls[0][1].productType, 'inapp');
  assert.equal(await p.purchase(), true);
  assert.deepEqual(s.calls.at(-1), ['purchaseProduct', { productIdentifier: ID, productType: 'inapp', quantity: 1 }]);

  assert.equal(await createStoreProvider(fakeStore({ purchaseError: new Error('User cancelled') }), { productId: ID }).purchase(), false);
  let pending = 0;
  assert.equal(await createStoreProvider(fakeStore({ purchaseError: new Error('Transaction pending') }), { productId: ID, onPending: () => pending++ }).purchase(), false);
  assert.equal(await createStoreProvider(fakeStore({ transaction: { productIdentifier: ID, purchaseState: '0' } }), { productId: ID, onPending: () => pending++ }).purchase(), false);
  assert.equal(pending, 2);
  // Уже куплено (Android) — Pro по ответу магазина
  const owned = fakeStore({ purchaseError: { message: 'x', code: 'ITEM_ALREADY_OWNED' }, purchases: [{ productIdentifier: ID, purchaseState: '1' }] });
  assert.equal(await createStoreProvider(owned, { productId: ID }).purchase(), true);
  // Другие ошибки — исключение (лист покажет «не удалось»)
  await assert.rejects(createStoreProvider(fakeStore({ purchaseError: new Error('network') }), { productId: ID }).purchase(), /network/);

  const r = fakeStore({ purchases: [{ productIdentifier: 'x' }, { productIdentifier: ID }] });
  assert.equal(await createStoreProvider(r, { productId: ID }).restore(), true);
  assert.deepEqual(r.calls.map((c) => c[0]), ['restorePurchases', 'getPurchases']);
  assert.equal(r.calls[1][1].onlyCurrentEntitlements, true);
  assert.equal(await createStoreProvider(fakeStore({ purchases: [{ productIdentifier: ID, revocationDate: 'x' }] }), { productId: ID }).restore(), false);
});

test('Покупка: статус при запуске, магазин недоступен, цены нет', async () => {
  assert.equal(await createStoreProvider(fakeStore({ purchases: [{ productIdentifier: ID }] }), { productId: ID }).owned(), true);
  assert.equal(await createStoreProvider(fakeStore(), { productId: ID }).owned(), false);
  // Без сети — исключение: boot.js тогда оставляет сохранённый статус
  await assert.rejects(createStoreProvider(fakeStore({ offline: true }), { productId: ID }).owned());
  const nb = createStoreProvider(fakeStore({ billing: false }), { productId: ID });
  assert.equal(await nb.check(), false);
  assert.equal(nb.available(), false);
  const broken = createStoreProvider({ isBillingSupported: async () => { throw new Error('x'); } }, { productId: ID });
  assert.equal(await broken.check(), false);
  assert.deepEqual(await createStoreProvider(fakeStore({ products: [] }), { productId: ID }).product(), { id: ID, price: null });
});

test('Покупка: нативный поставщик подключается к js/pro.js', async () => {
  globalThis.localStorage = memStorage();
  const pro = await import('../js/pro.js');
  const p = createStoreProvider(fakeStore(), { productId: pro.PRODUCT_ID });
  pro.setProvider(p);
  assert.equal(pro.isPro(), false); // в магазинной сборке Pro по умолчанию выключен
  assert.equal(await pro.purchasePro(), true);
  assert.equal(pro.isPro(), true);
  assert.equal(globalThis.localStorage.getItem(pro.PRO_KEY), '1');
  pro.setProvider(pro.webStubProvider);
});

test('Распознавание речи: ошибки нативного модуля → коды браузерного API', () => {
  assert.equal(nativeSpeechError('No match'), null); // ничего не распознано — пустой ответ
  assert.equal(nativeSpeechError("Didn't understand, please try again."), null);
  assert.equal(nativeSpeechError('No speech input'), 'no-speech');
  assert.equal(nativeSpeechError('Missing permission'), 'not-allowed');
  assert.equal(nativeSpeechError('User denied access to microphone'), 'not-allowed');
  assert.equal(nativeSpeechError('Network error'), 'network');
  assert.equal(nativeSpeechError('error from server'), 'network');
  assert.equal(nativeSpeechError('Audio recording error'), 'audio-capture');
  assert.equal(nativeSpeechError('Speech recognition service is not available.'), 'unsupported');
  assert.equal(nativeSpeechError('Something else'), 'error');
});

test('Сборка native/www: только файлы приложения, своя точка входа', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const out = nativeIndex(html);
  assert.ok(out.includes(NATIVE_ENTRY) && !out.includes(WEB_ENTRY));
  assert.throws(() => nativeIndex('<html></html>'));
  const dir = mkdtempSync(join(tmpdir(), 'verbos-www-'));
  try {
    buildNative(dir);
    for (const f of ['index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/native/boot.js', 'js/platform.js', 'js/locales/de.js', 'icons/icon-512.png']) {
      assert.ok(existsSync(join(dir, f)), f);
    }
    for (const f of ['sw.js', 'data-src', 'tests', 'tools', 'native', 'README.md', 'package.json']) assert.ok(!existsSync(join(dir, f)), f);
    assert.ok(readFileSync(join(dir, 'index.html'), 'utf8').includes(NATIVE_ENTRY));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Проекты iOS и Android: идентификатор и версия — из capacitor.config.json и js/version.js', async () => {
  const { patched, buildNumber, appVersion } = await import('../native/scripts/apply-config.mjs');
  const { APP_VERSION } = await import('../js/version.js');
  assert.equal(appVersion(), APP_VERSION);
  assert.equal(buildNumber('1.13.0'), 11300);
  assert.equal(buildNumber('2.0.1'), 20001);
  // Если тест упал: node native/scripts/apply-config.mjs
  for (const [f, text] of Object.entries(patched())) assert.equal(readFileSync(f, 'utf8'), text, f);
});

test('Озвучка: испанские голоса нативного модуля — номер в полном списке, различимые имена', async () => {
  const { nativeVoiceList } = await import('../js/speech.js');
  const list = [
    { name: 'English', lang: 'en-US', voiceURI: 'en-us-x-1' },
    { name: 'Spanish Spain', lang: 'es-ES', voiceURI: 'es-es-x-eea-local' },
    { name: 'Spanish Spain', lang: 'es-ES', voiceURI: 'es-es-x-eec-local' },
    { name: 'Mónica', lang: 'es-ES', voiceURI: 'com.apple.voice.Monica' },
  ];
  const vs = nativeVoiceList(list);
  assert.deepEqual(vs.map((v) => v.index), [1, 2, 3]);
  assert.deepEqual(vs.map((v) => v.name), ['Spanish Spain · es-es-x-eea-local', 'Spanish Spain · es-es-x-eec-local', 'Mónica']);
});
