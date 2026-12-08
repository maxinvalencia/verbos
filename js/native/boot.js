// Точка входа магазинной сборки (Capacitor). В native/www/index.html вместо js/app.js (tools/build-native.mjs);
// веб-версия этот файл не загружает.
// Порядок важен: store.js читает прогресс при загрузке модуля, поэтому сначала — возврат прогресса
// из нативной копии (если WebView потерял localStorage), затем поставщик покупки (до первой отрисовки,
// иначе мелькнёт значение веб-версии «Pro по умолчанию»), затем само приложение, затем напоминания.
import { plugin } from '../platform.js';
import { createMirror } from './mirror.js';
import { createStoreProvider, isOwnedTransaction } from './purchase.js';

const fs = plugin('Filesystem');
const mirror = fs ? createMirror(fs, localStorage) : null;
try {
  const r = await mirror?.restore();
  // Сообщение «Прогресс восстановлен из копии от …» покажет app.js (тот же ключ, что у резервных копий)
  if (r?.progress) sessionStorage.setItem('verbos.restored', String(r.at));
} catch (e) {
  console.warn('Native progress copy unavailable', e);
}

const pro = await import('../pro.js');
const purchases = plugin('NativePurchases');
const provider = purchases ? createStoreProvider(purchases, { productId: pro.PRODUCT_ID }) : null;
if (provider) pro.setProvider(provider);

// Синхронизация между устройствами: на iOS — через iCloud пользователя (вместо Gist веб-версии).
// На Android прогресс сохраняет автоматическая резервная копия Android в Google-аккаунт (allowBackup).
const kv = plugin('CloudKV');
if (kv) {
  const [{ setCloudProvider }, { createICloudProvider }] = await Promise.all([import('../sync.js'), import('./icloud.js')]);
  setCloudProvider(createICloudProvider(kv));
}

const { onSaved } = await import('../store.js');
await import('../app.js');
plugin('SplashScreen')?.hide().catch(() => {});

// Копия прогресса: после каждого сохранения и смены статуса Pro
if (mirror) {
  onSaved(() => mirror.save());
  pro.onProChange(() => mirror.save());
  mirror.save();
}

// Покупка: при запуске и возвращении в приложение — статус у магазина. Без сети или без магазина
// остаётся сохранённый статус (setPro не вызывается).
if (provider) {
  const refresh = () => provider.owned().then((on) => pro.setPro(on), (e) => console.warn('Store unavailable', e));
  provider.check().then(refresh);
  // Покупка завершилась вне листа (подтверждение родителя, отложенная оплата, покупка из App Store)
  purchases.addListener?.('transactionUpdated', (tr) => {
    if (isOwnedTransaction(tr, pro.PRODUCT_ID)) pro.setPro(true);
    else refresh();
  });
  plugin('App')?.addListener?.('resume', refresh);
}

// Напоминания о занятиях (локальные уведомления): план на неделю вперёд, настройки в «Ещё»
if (plugin('LocalNotifications')) {
  import('./remind-app.js').then((m) => m.startReminders()).catch((e) => console.warn('Reminders unavailable', e));
}

// Просьба оценить приложение после удачного занятия (системное окно магазина)
if (plugin('StoreReview')) {
  import('./review-app.js').then((m) => m.startReviewPrompt()).catch((e) => console.warn('Store review unavailable', e));
}
