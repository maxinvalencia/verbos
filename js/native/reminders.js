// Напоминания магазинной сборки поверх @capacitor/local-notifications: настройки устройства, разрешение,
// применение плана (js/native/remind-plan.js). Модуль плагина, хранилище и данные приложения передаются
// параметрами (в тестах — заглушки); связь с приложением — js/native/remind-app.js. Веб-версия этих файлов
// не загружает.
//
// Что хранит плагин: iOS — запланированные запросы UNUserNotificationCenter (переживают перезагрузку
// и обновление приложения); Android — свой список в SharedPreferences, после перезагрузки телефона он ставит
// будильники заново (LocalNotificationRestoreReceiver), а после обновления приложения будильники могут
// пропасть. Поэтому план строится заново при каждом запуске и возвращении в приложение: свои номера
// (ALL_IDS) снимаются и ставятся снова.
import { ALL_IDS } from './remind-plan.js';

// Настройки напоминаний — свои у каждого устройства, как статус Pro: отдельный ключ, не в прогрессе.
// В экспорт, резервные копии и синхронизацию они не попадают (у телефона и планшета может быть разное время).
export const PREFS_KEY = 'verbos.reminders';
// on: null — ещё не решали (не спрашивали или «Не сейчас»), true / false — решено.
// asked: сколько раз показан лист «Напоминать?» (больше двух раз сами не спрашиваем)
export const DEFAULT_PREFS = { on: null, time: 'auto', saver: true, asked: 0 };
export const CHANNEL = 'practice';
export const ACCENT = '#145F4D';
export const SMALL_ICON = 'ic_stat_verbos';

export function readPrefs(storage) {
  let p = null;
  try {
    p = JSON.parse(storage.getItem(PREFS_KEY) || 'null');
  } catch { /* испорчено — по умолчанию */ }
  const out = { ...DEFAULT_PREFS, ...(p && typeof p === 'object' ? p : {}) };
  if (out.on !== true && out.on !== false) out.on = null;
  if (typeof out.time !== 'string') out.time = 'auto';
  out.saver = out.saver !== false;
  out.asked = Math.max(0, Number(out.asked) || 0);
  return out;
}
export function writePrefs(storage, p) {
  try {
    storage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch { /* хранилище недоступно: до перезапуска действует то, что в памяти */ }
}

/** Показать лист «Напоминать?» после занятия: не решено, не спрашивали — или спрашивали раз, а серия уже 3 дня. */
export const shouldAsk = (prefs, streakDays) => prefs.on == null && (prefs.asked === 0 || (prefs.asked === 1 && streakDays >= 3));

/** Разрешение плагина → 'granted' | 'denied' | 'prompt'. */
export const permissionState = (r) => (r?.display === 'granted' ? 'granted' : r?.display === 'denied' ? 'denied' : 'prompt');

/**
 * Уведомления для LocalNotifications.schedule() из плана; render(key, params) — текст на языке интерфейса.
 * Не точные будильники (isExactNotification: false): разрешение SCHEDULE_EXACT_ALARM не нужно, Android
 * может сдвинуть показ на несколько минут. allowWhileIdle — показывается и в режиме сна (Doze).
 */
export function toNotifications(items, render) {
  return items.map((it) => ({
    id: it.id,
    title: render(it.title, it.params),
    body: render(it.body, it.params),
    schedule: { at: new Date(it.at), allowWhileIdle: true },
    channelId: CHANNEL,
    isExactNotification: false,
    smallIcon: SMALL_ICON,
    iconColor: ACCENT,
    autoCancel: true,
    extra: { verbos: it.kind },
  }));
}

/**
 * LN — LocalNotifications (window.Capacitor.Plugins.LocalNotifications).
 * deps: storage — localStorage; plan() — план на сейчас (массив из planReminders, получает настройки);
 * render(key, params) — текст; platform — 'ios' | 'android'.
 */
export function createReminders(LN, { storage, plan, render, platform = 'ios' }) {
  let prefs = readPrefs(storage);
  const listeners = new Set();
  const notify = () => { for (const fn of [...listeners]) fn(); };

  let running = null;
  let again = false;
  let last = []; // что запланировано последним (для проверки и отладки)

  async function applyOnce() {
    const items = plan(prefs);
    await LN.cancel({ notifications: ALL_IDS.map((id) => ({ id })) }).catch(() => {});
    last = items;
    if (!items.length) return;
    // Без разрешения план не ставим (Android отказывает, iOS тихо не покажет)
    if ((await permission()) !== 'granted') return;
    await LN.schedule({ notifications: toNotifications(items, render) });
  }

  /** Перестроить план. Пока идёт перестройка, новые просьбы сливаются в одну. */
  function refresh() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await applyOnce();
        } while (again);
      } catch (e) {
        console.warn('Reminders not scheduled', e);
      } finally {
        running = null;
      }
    })();
    return running;
  }

  async function permission() {
    try {
      return permissionState(await LN.checkPermissions());
    } catch {
      return 'denied';
    }
  }

  /** Системный запрос разрешения (iOS — один раз за всё время, Android 13+ — POST_NOTIFICATIONS). */
  async function requestPermission() {
    try {
      return permissionState(await LN.requestPermissions());
    } catch {
      return 'denied';
    }
  }

  function setPrefs(patch) {
    prefs = { ...prefs, ...patch };
    writePrefs(storage, prefs);
    notify();
    return refresh();
  }

  /** Включить: настройка + системный запрос, если ещё не спрашивали. Возвращает состояние разрешения. */
  async function enable() {
    let perm = await permission();
    if (perm === 'prompt') perm = await requestPermission();
    await setPrefs({ on: true });
    return perm;
  }

  /** Канал уведомлений Android с названием на языке интерфейса (при смене языка название обновляется). */
  async function setupChannel() {
    if (platform !== 'android') return;
    await LN.createChannel({
      id: CHANNEL,
      name: render('remind.channel'),
      description: render('remind.channel.text'),
      importance: 3,
      visibility: 1,
      lights: false,
      vibration: true,
    }).catch((e) => console.warn('Notification channel not created', e));
  }

  /** Убрать показанные напоминания из шторки: приложение открыли, они больше не нужны. */
  const clearDelivered = () => LN.removeAllDeliveredNotifications?.().catch(() => {});

  return {
    prefs: () => prefs,
    setPrefs,
    enable,
    permission,
    requestPermission,
    refresh,
    setupChannel,
    clearDelivered,
    planned: () => last,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    notifyChange: notify,
  };
}
