// Где работает приложение: в браузере (PWA) или в магазинной сборке (Capacitor, папка native/).
// Магазинная сборка — те же файлы; Capacitor сам добавляет в WebView window.Capacitor с нативными модулями
// (window.Capacitor.Plugins.<имя>), сборщик для этого не нужен. В браузере и в Node window.Capacitor нет —
// тогда всё работает как раньше.
const cap = () => globalThis.Capacitor;

/** Магазинная сборка (iOS или Android). */
export function isNative() {
  try {
    return !!cap()?.isNativePlatform?.();
  } catch {
    return false;
  }
}

/** 'ios' | 'android' | 'web' */
export const nativePlatform = () => (isNative() ? cap().getPlatform?.() || 'web' : 'web');

/** Нативный модуль Capacitor по имени или null (в браузере, или модуля нет в сборке). */
export function plugin(name) {
  if (!isNative()) return null;
  return cap().Plugins?.[name] ?? null;
}
