// Вибрация на ответ (js/haptics.js): магазинная сборка — модуль Capacitor Haptics (заглушка), веб — navigator.vibrate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Старый прогресс (без настройки haptics) уже лежит в хранилище до загрузки store.js
const raw = readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8');
const mem = new Map([['verbos.v1', raw]]);
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

const store = await import('../js/store.js');
const { haptic, canHaptic } = await import('../js/haptics.js');

// В Node 21+ navigator есть, но без vibrate: подменяем целиком
const setNavigator = (nav) => Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
const fakeHaptics = () => {
  const calls = [];
  return {
    calls,
    notification: async (o) => { calls.push(['notification', o.type]); },
    impact: async (o) => { calls.push(['impact', o.style]); },
  };
};
const nativeWith = (Haptics) => {
  globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: Haptics ? { Haptics } : {} };
};
const web = () => { delete globalThis.Capacitor; };

test('Настройка: старый прогресс без haptics получает true (в хранилище и при импорте)', () => {
  assert.equal('haptics' in JSON.parse(raw).settings, false);
  assert.equal(store.state.settings.haptics, true);
  assert.equal(store.DEFAULT_SETTINGS.haptics, true);
  assert.equal(store.parseImport(raw).settings.haptics, true);
});

test('Магазинная сборка: верно — SUCCESS, почти — LIGHT, неверно — ERROR', () => {
  store.state.settings.haptics = true;
  const hp = fakeHaptics();
  nativeWith(hp);
  assert.equal(canHaptic(), true);
  haptic('ok');
  haptic('almost');
  haptic('bad');
  assert.deepEqual(hp.calls, [['notification', 'SUCCESS'], ['impact', 'LIGHT'], ['notification', 'ERROR']]);
  // Неизвестный вид — ничего
  haptic('other');
  assert.equal(hp.calls.length, 3);
  web();
});

test('Магазинная сборка: ошибка модуля не пробрасывается, без модуля — тихо', async () => {
  store.state.settings.haptics = true;
  let rejected = 0;
  nativeWith({
    notification: () => { rejected++; return Promise.reject(new Error('no engine')); },
    impact: () => { throw new Error('sync fail'); },
  });
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  assert.doesNotThrow(() => haptic('ok'));
  assert.doesNotThrow(() => haptic('almost'));
  assert.doesNotThrow(() => haptic('bad'));
  await new Promise((r) => setTimeout(r, 10));
  process.off('unhandledRejection', onUnhandled);
  assert.equal(rejected, 2);
  assert.deepEqual(unhandled, []);
  nativeWith(null);
  assert.equal(canHaptic(), false);
  assert.doesNotThrow(() => haptic('ok'));
  web();
});

test('Веб: navigator.vibrate вызывается с импульсом или узором', () => {
  store.state.settings.haptics = true;
  web();
  const calls = [];
  setNavigator({ maxTouchPoints: 5, vibrate(p) { calls.push(p); return true; } });
  assert.equal(canHaptic(), true);
  haptic('ok');
  haptic('almost');
  haptic('bad');
  assert.equal(calls.length, 3);
  assert.ok(typeof calls[0] === 'number' && calls[0] > 0 && calls[0] < calls[1]);
  assert.ok(Array.isArray(calls[2]) && calls[2].length === 3);
  // Браузер бросает (например, запрет в iframe) — занятие идёт дальше
  setNavigator({ vibrate() { throw new Error('blocked'); } });
  assert.doesNotThrow(() => haptic('bad'));
});

test('Chrome на компьютере: navigator.vibrate есть, экран не сенсорный — переключателя нет', () => {
  web();
  setNavigator({ maxTouchPoints: 0, vibrate() { return true; } });
  assert.equal(canHaptic(), false);
  setNavigator({ vibrate() { return true; } });
  assert.equal(canHaptic(), false);
});

test('Веб без navigator.vibrate (iOS Safari, компьютер) — тихо и без исключений', () => {
  store.state.settings.haptics = true;
  web();
  setNavigator({ userAgent: 'Safari' });
  assert.equal(canHaptic(), false);
  assert.doesNotThrow(() => { haptic('ok'); haptic('almost'); haptic('bad'); });
  setNavigator(undefined);
  assert.equal(canHaptic(), false);
  assert.doesNotThrow(() => haptic('bad'));
});

test('Настройка выключена — ни модуль, ни navigator.vibrate не вызываются', () => {
  store.state.settings.haptics = false;
  const hp = fakeHaptics();
  nativeWith(hp);
  haptic('ok');
  haptic('almost');
  haptic('bad');
  assert.deepEqual(hp.calls, []);
  web();
  const calls = [];
  setNavigator({ vibrate(p) { calls.push(p); return true; } });
  haptic('ok');
  haptic('bad');
  assert.deepEqual(calls, []);
  store.state.settings.haptics = true;
});
