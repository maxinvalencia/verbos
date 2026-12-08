// Переезд веб-версии с GitHub Pages (maxinvalencia.github.io/verbos/) на сайт студии
// (relaxgames.studio/verbos/app/).
//
// Прогресс в браузере привязан к адресу сайта, поэтому сам он не переедет. Старый адрес отдаёт эту же
// сборку: она упаковывает прогресс и журнал ответов (файл экспорта, gzip) в адрес новой версии после «#»
// и уходит туда. Часть адреса после «#» не уходит на сервер. Новая версия при запуске берёт копию из адреса,
// сразу убирает её из адреса и объединяет с тем, что уже есть (как импорт «Объединить»), поэтому повторный
// переход со старого адреса ничего не портит.
//
// Pro: в старой веб-версии Pro был у всех по умолчанию. Кто там уже занимался, сохраняет его и на новом
// адресе; новые пользователи получают бесплатную часть, а Pro — в приложении для iPhone и Android.
// Токен синхронизации через Gist не переносится: он не должен попадать в адрес.
import { state, save, exportData, exportFile, parseImport, importData, importLog } from './store.js';
import { gzipText, gunzipText } from './log.js';
import { PRO_KEY, setPro } from './pro.js';
import { isNative } from './platform.js';

export const OLD_HOST = 'maxinvalencia.github.io';
export const NEW_URL = 'https://relaxgames.studio/verbos/app/';
export const MOVE_TAG = '#move=';
// Длинные адреса браузеры принимают (Chrome — до 2 МБ, Firefox — до 1 МБ); с запасом.
// Не помещается — переезжает прогресс без журнала ответов.
export const MAX_PACKED = 900_000;

const hasProgress = (s) => Object.keys(s?.cards || {}).length > 0;

// 'z' + gzip в base64 или 'j' + JSON в кодировке адреса (браузер без CompressionStream)
async function pack(obj) {
  const json = JSON.stringify(obj);
  const z = await gzipText(json).catch(() => null);
  return z ? 'z' + z : 'j' + encodeURIComponent(json);
}
async function unpack(s) {
  if (s[0] === 'z') return JSON.parse(await gunzipText(s.slice(1)));
  if (s[0] === 'j') return JSON.parse(decodeURIComponent(s.slice(1)));
  throw new Error('Unknown move payload');
}

/** Адрес новой версии с копией прогресса этого браузера (без прогресса — просто адрес). */
export async function moveUrl(storage = globalThis.localStorage) {
  if (!hasProgress(state)) return NEW_URL;
  let pro = true;
  try {
    pro = storage.getItem(PRO_KEY) !== '0';
  } catch { /* хранилище недоступно: Pro как был по умолчанию */ }
  let packed = await pack({ v: 1, pro, file: await exportFile() });
  if (packed.length > MAX_PACKED) packed = await pack({ v: 1, pro, file: exportData() });
  return packed.length > MAX_PACKED ? NEW_URL : NEW_URL + MOVE_TAG + packed;
}

/** На старом адресе: уйти на новый вместе с прогрессом. true — переход начат, дальше приложение не грузится. */
export async function leaveOldHome(loc = globalThis.location) {
  if (isNative() || loc?.hostname !== OLD_HOST) return false;
  loc.replace(await moveUrl());
  return true;
}

/**
 * На новом адресе: принять копию из адреса. Возвращает { cards } — сколько карточек пришло,
 * или null, если копии нет или её не удалось прочитать.
 */
export async function arriveFromOldHome(loc = globalThis.location, hist = globalThis.history) {
  if (!loc?.hash?.startsWith(MOVE_TAG)) return null;
  const raw = loc.hash.slice(MOVE_TAG.length);
  // Копия не должна остаться в адресе: ни в истории, ни в закладке
  hist?.replaceState(null, '', loc.pathname + loc.search + '#/');
  try {
    const p = await unpack(raw);
    if (p?.v !== 1 || typeof p.file !== 'string') return null;
    const data = parseImport(p.file);
    if (hasProgress(state)) {
      importData(data, 'merge');
    } else {
      // Новый браузер: всё как было, включая язык интерфейса (импорт его обычно не трогает)
      const lang = data.settings?.lang;
      importData(data, 'replace');
      if (lang) {
        state.settings.lang = lang;
        save(true);
      }
    }
    await importLog(data);
    if (p.pro) setPro(true);
    return { cards: Object.keys(data.cards || {}).length };
  } catch (e) {
    console.warn('Progress from the old address not imported', e);
    return null;
  }
}
