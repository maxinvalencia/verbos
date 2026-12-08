// Pro: статус покупки «Pro навсегда» и граница бесплатной части.
//
// Бесплатно: 106 глаголов уровня A1 и 7 времён уровней A1–A2. Всё остальное (глаголы A2–B2, времена B1–B2,
// подробная статистика и журнал, тренировка трудных глаголов) — Pro. Что закрыто, решают только
// isLockedVerb() и isLockedTense(): экраны и планировщик уровни сами не сравнивают.
//
// Статус хранится отдельно от прогресса (свой ключ в localStorage): его нет ни в экспорте, ни в резервных
// копиях, ни в облаке, и формат прогресса из-за него не меняется. Сюда записывается последний известный
// ответ магазина; без записи действует значение поставщика по умолчанию (defaultPro).
//
// Поставщик покупки (setProvider) — интерфейс, который в магазинной сборке реализует нативный модуль:
//   available()  → можно ли сейчас покупать (true/false)
//   product()    → Promise<{ id, price }>: price — цена строкой на языке магазина или null (тогда цена не показывается)
//   purchase()   → Promise<boolean>: true — покупка есть (куплено сейчас или раньше), false — отменили
//   restore()    → Promise<boolean>: true — покупка найдена
//   defaultPro   → статус, пока магазин не ответил ни разу
// Ошибка покупки — исключение (Promise отклоняется).
import { BY_INF } from './engine/conjugate.js';
import { TENSES, TENSE } from './data/tenses.js';

// В веб-версии (PWA на relaxgames.studio/verbos/app/) покупки нет: бесплатная часть, а Pro — в приложении
// для iPhone и Android (лист Pro показывает ссылки на магазины). Кто занимался в старой веб-версии на GitHub
// Pages, где Pro был у всех, сохраняет его при переезде (js/move.js).
export const WEB_PRO_DEFAULT = false;

// Приложение в магазинах: сюда ведёт лист Pro веб-версии
export const STORE_LINKS = {
  appStore: 'https://apps.apple.com/app/id6844278113',
  googlePlay: 'https://play.google.com/store/apps/details?id=studio.relaxgames.verbos',
};

export const PRODUCT_ID = 'verbos.pro.forever';
export const PRO_KEY = 'verbos.pro';
const KEY = PRO_KEY;

// Граница бесплатной части — по уровням из данных (js/data/verbs.js, js/data/tenses.js)
const FREE_VERB_LEVELS = new Set(['A1']);
const FREE_TENSE_LEVELS = new Set(['A1', 'A2']);
/** Глагол / время входит в Pro (независимо от того, куплен ли Pro). */
export const isProVerb = (inf) => !!BY_INF[inf] && !FREE_VERB_LEVELS.has(BY_INF[inf].lvl);
export const isProTense = (id) => !!TENSE[id] && !FREE_TENSE_LEVELS.has(TENSE[id].lvl);
export const PRO_VERB_COUNT = Object.keys(BY_INF).filter(isProVerb).length;
export const PRO_TENSE_COUNT = TENSES.filter((x) => isProTense(x.id)).length;
export const FREE_VERB_COUNT = Object.keys(BY_INF).length - PRO_VERB_COUNT;
export const FREE_TENSE_COUNT = TENSES.length - PRO_TENSE_COUNT;

// ---------- поставщик веб-версии ----------
// Покупки нет: лист Pro ведёт в приложение (proInStoreApps). purchase() и restore() остались для тестов
// и включают Pro после подтверждения (setStubConfirm).
// Переключить для проверки границы без правки кода — параметром адреса (applyTestSwitch):
//   ?pro=0 — бесплатная версия, ?pro=1 — Pro, ?pro=default — как по умолчанию (WEB_PRO_DEFAULT).
let stubConfirm = async () => true;
export const setStubConfirm = (fn) => { stubConfirm = fn; };
export const webStubProvider = {
  id: 'web-stub',
  defaultPro: WEB_PRO_DEFAULT,
  available: () => true,
  product: async () => ({ id: PRODUCT_ID, price: null }),
  purchase: () => stubConfirm('purchase'),
  restore: () => stubConfirm('restore'),
};

let provider = webStubProvider;
export const getProvider = () => provider;
/** Веб-версия: купить Pro здесь нельзя, он есть в приложении. */
export const proInStoreApps = () => provider === webStubProvider;
export function setProvider(p) {
  provider = p;
  notify();
}

// ---------- статус ----------
const listeners = new Set();
function notify() {
  for (const fn of [...listeners]) fn(isPro());
}
/** Подписка на смену статуса; возвращает отписку. */
export function onProChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let memo = null; // если localStorage недоступен — статус хотя бы до перезагрузки
function stored() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return memo;
  }
}
export function isPro() {
  const v = stored();
  if (v === '1') return true;
  if (v === '0') return false;
  return !!provider.defaultPro;
}
/** Записать статус (true / false; null — забыть, действует значение по умолчанию). */
export function setPro(on) {
  const before = isPro();
  memo = on == null ? null : on ? '1' : '0';
  try {
    if (on == null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, on ? '1' : '0');
  } catch { /* хранилище недоступно: остаётся memo */ }
  if (isPro() !== before) notify();
}
// Статус сменили в другой вкладке
globalThis.addEventListener?.('storage', (e) => { if (e.key === KEY) notify(); });

/** Закрыто ли для пользователя: глагол или время из Pro, а Pro нет. */
export const isLockedVerb = (inf) => !isPro() && isProVerb(inf);
export const isLockedTense = (id) => !isPro() && isProTense(id);

// ---------- карточка Pro на «Сегодня» и пробная тренировка ----------
// Свои у каждого устройства, как статус: в экспорт, копии и облако не попадают.
export const HINT_KEY = 'verbos.proHint'; // '1' — карточку закрыли
export const TRIAL_KEY = 'verbos.trial'; // { [время]: когда пробовали, мс }
/** Карточка Pro появляется после стольких ответов за всё время. */
export const HINT_ANSWERS = 10;
/** Упражнений в пробной тренировке закрытого времени. */
export const TRIAL_COUNT = 5;

const memLocal = new Map(); // если localStorage недоступен — хотя бы до перезагрузки
function readLocal(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return memLocal.get(key) ?? null;
  }
}
function writeLocal(key, v) {
  memLocal.set(key, v);
  try {
    localStorage.setItem(key, v);
  } catch { /* хранилище недоступно: остаётся memLocal */ }
}

/**
 * Показывать ли карточку Pro на «Сегодня» (без DOM): Pro не куплен, ответов за всё время не меньше
 * HINT_ANSWERS, карточку не закрывали. days — state.days ({ 'ГГГГ-ММ-ДД': { n, … } }).
 */
export function showProHint({ pro, days, hidden }) {
  if (pro || hidden) return false;
  let n = 0;
  for (const d of Object.values(days || {})) n += Number(d?.n) || 0;
  return n >= HINT_ANSWERS;
}
export const proHintHidden = () => readLocal(HINT_KEY) === '1';
export const hideProHint = () => writeLocal(HINT_KEY, '1');

function trials() {
  try {
    const v = JSON.parse(readLocal(TRIAL_KEY) || 'null');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
/** Можно попробовать время: оно закрыто и пробной тренировки в нём ещё не было. */
export const canTrial = (id) => isLockedTense(id) && !trials()[id];
export function markTrial(id) {
  writeLocal(TRIAL_KEY, JSON.stringify({ ...trials(), [id]: Date.now() }));
}

// ---------- покупка ----------
export async function purchasePro() {
  const ok = await provider.purchase();
  if (ok) setPro(true);
  return !!ok;
}
export async function restorePro() {
  const ok = await provider.restore();
  if (ok) setPro(true);
  return !!ok;
}

/** Переключатель тестового поставщика из адреса (?pro=0|1|default). Параметр убирается из адреса. */
export function applyTestSwitch(loc = globalThis.location) {
  if (provider !== webStubProvider || !loc?.search) return;
  const url = new URL(loc.href);
  const v = url.searchParams.get('pro');
  if (v == null) return;
  setPro(v === '1' ? true : v === '0' ? false : null);
  url.searchParams.delete('pro');
  globalThis.history?.replaceState(null, '', url.pathname + url.search + url.hash);
}
