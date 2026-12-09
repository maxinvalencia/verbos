// Вибрация на ответ в занятии: верно, почти (пропущено ударение), неверно. Без звука — он мешал бы озвучке ответа.
// Магазинная сборка — модуль Capacitor Haptics (@capacitor/haptics), веб — navigator.vibrate (есть на Android;
// в Safari на iOS его нет, в Chrome на компьютере есть, но вибрировать нечем). Выключается настройкой haptics.
import { isNative, plugin } from './platform.js';
import { state } from './store.js';

// Веб: длительность импульса в мс или узор «вибрация, пауза, вибрация»
const PATTERN = { ok: 15, almost: 25, bad: [30, 60, 30] };

const webVibrate = () => (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' ? navigator.vibrate.bind(navigator) : null);

/** Есть ли чем вибрировать на этом устройстве (для переключателя в настройках). */
export function canHaptic() {
  if (isNative()) return !!plugin('Haptics');
  // Chrome на компьютере тоже даёт navigator.vibrate: переключатель показываем только на сенсорном устройстве
  return !!webVibrate() && (navigator.maxTouchPoints || 0) > 0;
}

/** kind: 'ok' | 'almost' | 'bad'. Ошибки модуля и браузера не мешают занятию. */
export function haptic(kind) {
  if (!state?.settings?.haptics || !(kind in PATTERN)) return;
  try {
    if (isNative()) {
      const hp = plugin('Haptics');
      if (!hp) return;
      const call = kind === 'ok' ? hp.notification({ type: 'SUCCESS' })
        : kind === 'almost' ? hp.impact({ style: 'LIGHT' })
          : hp.notification({ type: 'ERROR' });
      Promise.resolve(call).catch(() => {});
      return;
    }
    webVibrate()?.(PATTERN[kind]);
  } catch {
    // нет вибромотора, запрет браузера — занятие идёт дальше
  }
}
