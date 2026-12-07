// Поставщик покупки магазинной сборки (интерфейс — в js/pro.js) поверх @capgo/native-purchases:
// StoreKit 2 на iOS и Google Play Billing на Android, без стороннего сервера и учётной записи.
// Товар один: «Pro навсегда», разовая покупка (non-consumable на iOS, «inapp» на Android).
//
// Чистая логика без window: модуль плагина передаётся параметром (в тестах — заглушка).

/** Покупка действует: товар наш, не отозвана (возврат денег), на Android — оплачена (не «ожидает оплаты»). */
export function isOwnedTransaction(tr, productId) {
  if (!tr || tr.productIdentifier !== productId) return false;
  if (tr.revocationDate) return false;
  if (tr.purchaseState != null && String(tr.purchaseState) !== '1') return false;
  return true;
}

// Коды и тексты ошибок плагина: iOS — «User cancelled», «Transaction pending»; Android — code USER_CANCELED,
// PURCHASE_PENDING, ITEM_ALREADY_OWNED (BillingResponseCodes).
const text = (e) => `${e?.code ?? ''} ${e?.message ?? e ?? ''}`.toLowerCase();

/** Пользователь закрыл окно оплаты — это не ошибка, а «не купил». */
export function isCancelError(e) {
  return /cancel/.test(text(e));
}

/** Оплата отложена (Ask to Buy, оплата наличными на Android): Pro откроется, когда магазин подтвердит. */
export function isPendingError(e) {
  return /pending|deferred/.test(text(e));
}

/** Товар уже куплен (Android ITEM_ALREADY_OWNED): проверяем у магазина и открываем Pro. */
export const isOwnedError = (e) => /already_owned|already owned/.test(text(e));

/**
 * plugin — NativePurchases (window.Capacitor.Plugins.NativePurchases).
 * Возвращает поставщика для setProvider() и owned() — запрос «куплено ли» у магазина (true / false;
 * исключение — магазин недоступен, тогда статус не меняют).
 */
export function createStoreProvider(plugin, { productId, onPending = () => {} } = {}) {
  const type = 'inapp';
  let canBuy = true; // до первого ответа магазина считаем, что можно (кнопка не мигает)

  async function owned() {
    const { purchases = [] } = await plugin.getPurchases({ productType: type, onlyCurrentEntitlements: true });
    return purchases.some((p) => isOwnedTransaction(p, productId));
  }

  return {
    id: 'store',
    defaultPro: false,
    available: () => canBuy,
    owned,
    /** Проверка, что покупки на устройстве вообще возможны (Android без Google Play — нет). */
    async check() {
      try {
        const r = await plugin.isBillingSupported();
        canBuy = r?.isBillingSupported !== false;
      } catch {
        canBuy = false;
      }
      return canBuy;
    },
    async product() {
      const { products = [] } = await plugin.getProducts({ productIdentifiers: [productId], productType: type });
      const p = products.find((x) => x.identifier === productId) || products[0];
      if (!p) return { id: productId, price: null };
      return { id: productId, price: p.priceString || null };
    },
    async purchase() {
      let tr;
      try {
        tr = await plugin.purchaseProduct({ productIdentifier: productId, productType: type, quantity: 1 });
      } catch (e) {
        if (isCancelError(e)) return false;
        if (isPendingError(e)) {
          onPending();
          return false;
        }
        // «Уже куплено» (Android ITEM_ALREADY_OWNED) — проверяем у магазина
        if (isOwnedError(e)) return owned();
        throw e;
      }
      if (isOwnedTransaction(tr, productId)) return true;
      if (tr && String(tr.purchaseState) === '0') {
        onPending();
        return false;
      }
      // Ответ без нужных полей — спрашиваем магазин
      return owned();
    },
    async restore() {
      await plugin.restorePurchases();
      return owned();
    },
  };
}
