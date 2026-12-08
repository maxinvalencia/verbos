// Просьба оценить приложение: системное окно App Store (StoreKit) или Google Play (In-App Review).
// Здесь — когда просить; модуль магазина и данные приложения передаются параметрами (в тестах — заглушки),
// связь с приложением — js/native/review-app.js. Веб-версия этих файлов не загружает.
//
// Окно показывает сама система, и не всегда: iOS — не больше трёх раз за 365 дней и не тем, кто уже оценил
// эту версию; Google Play — по своей квоте. Узнать, показано ли окно и что ответили, нельзя, поэтому считаем
// свои просьбы и держим между ними большой перерыв.

// Свои у каждого устройства, как настройки напоминаний: в экспорт, копии и синхронизацию не попадают.
export const PREFS_KEY = 'verbos.review';
// asked — сколько раз просили, last — когда в последний раз (мс)
export const DEFAULT_PREFS = { asked: 0, last: 0 };

/** Серия от стольких дней: просим тех, кто уже занимается, а не тех, кто только открыл приложение. */
export const MIN_STREAK = 3;
/** Занятие «удалось»: не меньше стольких ответов и такой доли верных. */
export const MIN_ANSWERS = 10;
export const MIN_ACCURACY = 0.8;
/** Перерыв между просьбами, дней. */
export const GAP_DAYS = 120;
const DAY = 86400000;

export function readPrefs(storage) {
  let p = null;
  try {
    p = JSON.parse(storage.getItem(PREFS_KEY) || 'null');
  } catch { /* испорчено — по умолчанию */ }
  const src = p && typeof p === 'object' ? p : {};
  return { asked: Math.max(0, Number(src.asked) || 0), last: Math.max(0, Number(src.last) || 0) };
}
export function writePrefs(storage, p) {
  try {
    storage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch { /* хранилище недоступно: до перезапуска просьба может повториться, систему это не обходит */ }
}

/** Занятие удалось: detail — данные события verbos:session-end ({ answered, correct }). */
export function goodSession({ answered = 0, correct = 0 } = {}) {
  return answered >= MIN_ANSWERS && correct / answered >= MIN_ACCURACY;
}

/** Можно ли просить сейчас: серия набрана и с прошлой просьбы прошёл перерыв. */
export function shouldRequest(prefs, { streakDays, now }) {
  return streakDays >= MIN_STREAK && (!prefs.last || now - prefs.last >= GAP_DAYS * DAY);
}

/**
 * SR — модуль StoreReview (window.Capacitor.Plugins.StoreReview) с методом request().
 * deps: storage — localStorage; streakDays() — серия в днях; busy() — сейчас откроется другой лист
 * (например «Напоминать?») и просить не время; now() — текущее время, мс.
 */
export function createReviewPrompt(SR, { storage, streakDays, busy = () => false, now = Date.now }) {
  let pending = false;
  const allowed = () => shouldRequest(readPrefs(storage), { streakDays: streakDays(), now: now() });

  return {
    /** Занятие закончилось: запомнить, что после него можно попросить. */
    sessionEnd(detail) {
      pending = goodSession(detail) && allowed();
      return pending;
    },
    /** Итоги посмотрели и вернулись на «Сегодня»: попросить, если занятие удалось. true — попросили. */
    async onToday() {
      if (!pending) return false;
      pending = false;
      if (busy() || !allowed()) return false;
      const prefs = readPrefs(storage);
      // Записываем до вызова: если окно не откроется, всё равно ждём перерыв
      writePrefs(storage, { asked: prefs.asked + 1, last: now() });
      try {
        await SR.request();
      } catch (e) {
        console.warn('Store review not requested', e);
      }
      return true;
    },
    pending: () => pending,
  };
}
