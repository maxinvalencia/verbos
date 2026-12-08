// Облако файлов для синхронизации на iOS: хранилище «ключ — значение» iCloud (NSUbiquitousKeyValueStore,
// модуль CloudKV в native/ios/App/App/CloudKVPlugin.swift). Ничего подключать не нужно: данные идут
// под Apple ID устройства, iOS сама доставляет их на другие iPhone и iPad пользователя.
// Ограничение iCloud — 1 МБ на приложение, поэтому прогресс сжат, а журнал ответов в облаке — за последние месяцы
// (js/sync.js, maxLogMonths). Разработчику эти данные недоступны: они лежат в iCloud пользователя.

/** kv — модуль Capacitor CloudKV. */
export function createICloudProvider(kv) {
  return {
    id: 'icloud',
    maxLogMonths: 6,
    available: async () => !!(await kv.status()).available,
    list: async () => (await kv.list()).files || {},
    read: async (name) => (await kv.read({ name })).text ?? null,
    write: async (files) => (await kv.write({ files })).files || {},
    onChange: (fn) => kv.addListener('change', () => fn()),
  };
}
