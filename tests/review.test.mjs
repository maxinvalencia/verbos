// Просьба оценить приложение в магазинной сборке: правила (js/native/review.js, заглушка вместо модуля
// магазина), подключение в iOS и Android и то, что веб-версия эти файлы не загружает.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  createReviewPrompt, goodSession, shouldRequest, readPrefs, writePrefs,
  PREFS_KEY, DEFAULT_PREFS, MIN_STREAK, MIN_ANSWERS, MIN_ACCURACY, GAP_DAYS,
} = await import('../js/native/review.js');

const DAY = 86400000;
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const memStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
const fakeStore = () => ({ calls: 0, async request() { this.calls++; return { requested: true }; } });
const good = { answered: 20, correct: 18 };

test('Оценка: настройки — по умолчанию, испорченные и отрицательные значения', () => {
  assert.deepEqual(readPrefs(memStorage()), DEFAULT_PREFS);
  assert.deepEqual(readPrefs(memStorage({ [PREFS_KEY]: '{oops' })), DEFAULT_PREFS);
  assert.deepEqual(readPrefs(memStorage({ [PREFS_KEY]: '"text"' })), DEFAULT_PREFS);
  assert.deepEqual(readPrefs(memStorage({ [PREFS_KEY]: '{"asked":-2,"last":"x"}' })), DEFAULT_PREFS);
  const st = memStorage();
  writePrefs(st, { asked: 2, last: 5 });
  assert.deepEqual(readPrefs(st), { asked: 2, last: 5 });
  // Хранилище недоступно — без исключения
  writePrefs({ setItem() { throw new Error('quota'); } }, { asked: 1, last: 1 });
});

test('Оценка: удачное занятие — достаточно ответов и верных', () => {
  assert.equal(goodSession(), false);
  assert.equal(goodSession({ answered: 0, correct: 0 }), false);
  assert.equal(goodSession({ answered: MIN_ANSWERS - 1, correct: MIN_ANSWERS - 1 }), false);
  assert.equal(goodSession({ answered: MIN_ANSWERS, correct: Math.ceil(MIN_ANSWERS * MIN_ACCURACY) }), true);
  assert.equal(goodSession({ answered: 20, correct: 15 }), false);
  assert.equal(goodSession({ answered: 20 }), false); // старое событие без correct
});

test('Оценка: серия от трёх дней и перерыв между просьбами', () => {
  const now = 1000 * DAY;
  assert.equal(shouldRequest(DEFAULT_PREFS, { streakDays: MIN_STREAK - 1, now }), false);
  assert.equal(shouldRequest(DEFAULT_PREFS, { streakDays: MIN_STREAK, now }), true);
  assert.equal(shouldRequest({ asked: 1, last: now - (GAP_DAYS - 1) * DAY }, { streakDays: 30, now }), false);
  assert.equal(shouldRequest({ asked: 1, last: now - GAP_DAYS * DAY }, { streakDays: 30, now }), true);
});

test('Оценка: просим один раз, на «Сегодня» после удачного занятия', async () => {
  const SR = fakeStore();
  const storage = memStorage();
  let now = 1000 * DAY;
  const r = createReviewPrompt(SR, { storage, streakDays: () => 5, now: () => now });
  // Без занятия возврат на «Сегодня» ничего не делает
  assert.equal(await r.onToday(), false);
  assert.equal(r.sessionEnd({ answered: 20, correct: 10 }), false);
  assert.equal(await r.onToday(), false);
  assert.equal(SR.calls, 0);

  assert.equal(r.sessionEnd(good), true);
  assert.equal(SR.calls, 0); // на итогах занятия не просим
  assert.equal(await r.onToday(), true);
  assert.equal(SR.calls, 1);
  assert.deepEqual(readPrefs(storage), { asked: 1, last: now });
  // Повторный возврат на «Сегодня» и следующие занятия — тишина до конца перерыва
  assert.equal(await r.onToday(), false);
  now += 30 * DAY;
  assert.equal(r.sessionEnd(good), false);
  assert.equal(await r.onToday(), false);
  assert.equal(SR.calls, 1);
  now += GAP_DAYS * DAY;
  assert.equal(r.sessionEnd(good), true);
  assert.equal(await r.onToday(), true);
  assert.equal(SR.calls, 2);
  assert.equal(readPrefs(storage).asked, 2);
});

test('Оценка: короткая серия, чужой лист и неудачное занятие после удачного', async () => {
  const SR = fakeStore();
  let streakDays = 2;
  let busy = false;
  const r = createReviewPrompt(SR, { storage: memStorage(), streakDays: () => streakDays, busy: () => busy, now: () => 1000 * DAY });
  assert.equal(r.sessionEnd(good), false);
  streakDays = 3;
  // Сейчас откроется лист «Напоминать?» — не просим и не откладываем на этот же возврат
  busy = true;
  assert.equal(r.sessionEnd(good), true);
  assert.equal(await r.onToday(), false);
  busy = false;
  assert.equal(await r.onToday(), false);
  assert.equal(SR.calls, 0);
  // Удачное занятие, затем неудачное: просьба снимается
  r.sessionEnd(good);
  r.sessionEnd({ answered: 20, correct: 5 });
  assert.equal(await r.onToday(), false);
  assert.equal(SR.calls, 0);
});

test('Оценка: ошибка модуля магазина не ломает приложение, перерыв всё равно отсчитывается', async () => {
  const storage = memStorage();
  const warn = console.warn;
  console.warn = () => {};
  try {
    const r = createReviewPrompt({ request: async () => { throw new Error('no store'); } }, { storage, streakDays: () => 9, now: () => 7 * DAY });
    r.sessionEnd(good);
    assert.equal(await r.onToday(), true);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(readPrefs(storage), { asked: 1, last: 7 * DAY });
});

test('Оценка: модуль StoreReview подключён в iOS и Android, занятие сообщает число верных ответов', () => {
  // Одно имя модуля и метод request во всех трёх местах
  assert.match(src('js/native/review-app.js'), /plugin\('StoreReview'\)/);
  assert.match(src('js/native/boot.js'), /plugin\('StoreReview'\)[\s\S]*review-app\.js/);
  const swift = src('native/ios/App/App/StoreReviewPlugin.swift');
  assert.match(swift, /jsName = "StoreReview"/);
  assert.match(swift, /CAPPluginMethod\(name: "request"/);
  assert.match(src('native/ios/App/App/AppViewController.swift'), /registerPluginInstance\(StoreReviewPlugin\(\)\)/);
  // Файл должен быть в Xcode-проекте, иначе сборка его не увидит
  assert.equal(src('native/ios/App/App.xcodeproj/project.pbxproj').match(/StoreReviewPlugin\.swift in Sources/g)?.length, 2);
  const java = src('native/android/app/src/main/java/studio/relaxgames/verbos/StoreReviewPlugin.java');
  assert.match(java, /@CapacitorPlugin\(name = "StoreReview"\)/);
  assert.match(java, /public void request\(PluginCall call\)/);
  assert.match(src('native/android/app/src/main/java/studio/relaxgames/verbos/MainActivity.java'), /registerPlugin\(StoreReviewPlugin\.class\)/);
  assert.match(src('native/android/app/build.gradle'), /com\.google\.android\.play:review:/);
  assert.match(src('js/ui/session.js'), /verbos:session-end', \{ detail: \{ answered: S\.answered, correct: S\.correct, mode \} \}/);
});

test('Оценка: веб-версия модуль не загружает', () => {
  assert.doesNotMatch(src('js/app.js'), /review/);
  assert.doesNotMatch(src('sw.js'), /native\/review/);
});
