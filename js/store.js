// Локальное хранилище прогресса (localStorage) + резервные копии + экспорт/импорт.
// Прогресс НЕ должен теряться при обновлениях: формат данных меняется только с миграцией
// (upgrade), старые данные читаются тестом tests/fixtures/progress-v1.json.
// Текстов интерфейса здесь нет: в прогресс, экспорт, резервные копии и облако попадают только коды
// (ошибки импорта — err.code, подписи копий — label), текст на языке интерфейса делают экраны.
import { putSnapshot, listSnapshots } from './backup.js';
import { APP_VERSION } from './version.js';
import { logRange, logAdd, packRow, unpackRow } from './log.js';
import { normalizeGoal, mergeGoal } from './streak-goal.js';
import { normalizeAch, mergeAch } from './achievements.js';

export const PROGRESS_KEY = 'verbos.v1';
const KEY = PROGRESS_KEY;
const APP_ID = 'verbos-es';
export const DATA_VERSION = 1;

export const DEFAULT_SETTINGS = {
  newVerbsPerDay: 5,
  newCardsPerDay: 20,
  sessionSize: 20,
  dailyGoal: 40,
  vosotros: true,
  accentMode: 'lenient', // lenient — пропущенное ударение = «почти», strict — ошибка
  retention: 0.9,
  ex: { choice: true, type: true, context: true, cloze: true, build: true, translate: true, listen: true, speak: true, analyze: true },
  autoplay: true,
  ttsRate: 0.9,
  voiceURI: '',
  pronounAudio: true,
  recogLang: 'es-ES',
  theme: 'auto',
  autoAdvance: true,
  haptics: true, // вибрация на ответ в занятии (js/haptics.js)
  // Язык интерфейса (код из js/locales/index.js). Свой у каждого устройства, как тема и голос.
  // '' — ещё не выбран: при запуске берётся по языкам браузера (js/app.js)
  lang: '',
};

function fresh() {
  return {
    app: APP_ID,
    v: DATA_VERSION,
    created: Date.now(),
    onboarded: false,
    settings: structuredClone(DEFAULT_SETTINGS),
    unlocked: ['pres'],
    unlockedAt: {}, // когда время последний раз открывали или убирали — для объединения между устройствами
    cards: {},
    verbs: {},
    days: {},
    seenTenses: {},
    lastExport: 0,
    speakOffUntil: 0,
    profile: { name: '', avatar: '' },
    streakGoal: null, // цель серии { days, at } (js/streak-goal.js) или null
    ach: {}, // полученные достижения { id: когда, мс } (js/achievements.js)
  };
}

function upgrade(s) {
  const base = fresh();
  const out = { ...base, ...s };
  out.settings = { ...base.settings, ...(s.settings || {}) };
  out.settings.ex = { ...base.settings.ex, ...((s.settings && s.settings.ex) || {}) };
  // До 1.7 интерфейс был только русским: такой прогресс остаётся на русском, а не переходит на язык браузера
  if (!s.settings || !('lang' in s.settings)) out.settings.lang = 'ru';
  out.profile = { ...base.profile, ...(s.profile || {}) };
  for (const k of ['cards', 'verbs', 'days', 'seenTenses', 'unlockedAt']) out[k] = s[k] || {};
  if (!Array.isArray(out.unlocked) || !out.unlocked.length) out.unlocked = ['pres'];
  out.streakGoal = normalizeGoal(s.streakGoal); // в прогрессе прежних версий цели серии нет
  out.ach = normalizeAch(s.ach); // и достижений тоже
  delete out.log; // журнал ответов из файла экспорта хранится отдельно (js/log.js), не в прогрессе
  return out;
}

// Если сохранённые данные не читаются, сохраняем их копию, а не затираем молча
export let loadError = false;
let storedMissing = false; // в localStorage прогресса нет (первый запуск или хранилище очищено)
let storedRaw = null; // данные в том виде, в каком их оставила предыдущая версия приложения
export let state = load();

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) {
      storedRaw = raw;
      return upgrade(JSON.parse(raw));
    }
    storedMissing = true;
  } catch (e) {
    console.warn('Progress is unreadable', e);
    loadError = true;
    try {
      if (raw) localStorage.setItem(KEY + '.broken-' + Date.now(), raw);
    } catch { /* места нет — ничего не поделать */ }
  }
  return fresh();
}

let saveTimer = null;
let frozen = false; // страница перезагружается с чужими данными — свои не записываем
let dirty = false; // есть изменения после последней резервной копии
let saveFailed = false;
// Подписка на запись прогресса (синхронизация отправляет изменения в облако)
const saveListeners = new Set();
export const onSaved = (fn) => { saveListeners.add(fn); };
export function save(immediate = false) {
  clearTimeout(saveTimer);
  const write = () => {
    if (frozen) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      dirty = true;
      saveFailed = false;
      for (const fn of saveListeners) fn();
    } catch (e) {
      console.error('Progress not saved', e);
      // Прогресс останется в резервной копии IndexedDB; сообщаем один раз
      if (!saveFailed) globalThis.dispatchEvent?.(new Event('verbos:save-error'));
      saveFailed = true;
      dirty = true;
    }
  };
  if (immediate) write();
  else saveTimer = setTimeout(write, 300);
}
addEventListener('pagehide', () => save(true));
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });

// Приложение открыто в двух вкладках (например, старая и новая версия): не затираем друг друга
addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue || frozen) return;
  let inc;
  try {
    inc = upgrade(JSON.parse(e.newValue));
  } catch {
    return;
  }
  if (inc.created !== state.created) {
    // В другой вкладке прогресс сброшен или заменён импортом
    frozen = true;
    location.reload();
    return;
  }
  mergeProgress(state, inc);
  state.settings = inc.settings;
  state.profile = inc.profile;
});

export function resetAll() {
  state = fresh();
  save(true);
}

// ---------- даты ----------
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function endOfToday(ts = Date.now()) {
  const d = new Date(ts);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}
export function today() {
  const k = dayKey();
  if (!state.days[k]) state.days[k] = { n: 0, ok: 0, newC: 0, newV: 0, ms: 0 };
  return state.days[k];
}

// Идентификатор устройства: для счётчиков ответов за день по устройствам (days[k].by, см. mergeProgress).
// Лежит отдельно от прогресса, как токен синхронизации: в экспорт, копии и облако не попадает,
// иначе устройство, получившее прогресс целиком, получило бы и чужой идентификатор.
export const DEVICE_KEY = 'verbos.device';
let deviceMem = '';
export function deviceId() {
  if (deviceMem) return deviceMem;
  try {
    deviceMem = localStorage.getItem(DEVICE_KEY) || '';
  } catch { /* хранилище недоступно — идентификатор до перезапуска */ }
  if (!deviceMem) {
    deviceMem = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    try {
      localStorage.setItem(DEVICE_KEY, deviceMem);
    } catch { /* см. выше */ }
  }
  return deviceMem;
}

/** Сколько ответов за день засчитывают его в серию. */
export const dayQuota = () => Math.min(10, state.settings.dailyGoal);
// День засчитан: набрано quota ответов или отмечено, что на сегодня всё сделано (done, ставит settleDay() в js/scheduler.js)
const countedDay = (d, quota) => (d?.n || 0) >= quota || !!d?.done;
/** День (ключ dayKey) засчитан в серию? Единственное место, где это решается. */
export const dayCounted = (k) => countedDay(state.days[k], dayQuota());

// Заморозки серии: пропуск дня не рвёт серию, если заморозка в запасе. Пропуски до FREEZE_FROM рвут серию
// как раньше (серии существующих пользователей не пересчитываются задним числом), копить можно и до неё.
export const FREEZE_FROM = '2026-12-09';
export const FREEZE_EVERY = 5; // засчитанных дней на одну заморозку
export const FREEZE_MAX = 2; // в запасе не больше

const parseKey = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

/**
 * Серия и заморозки по истории дней — чистая функция: заморозки не хранятся, а вычисляются,
 * поэтому два устройства с одной историей видят одно и то же.
 * Идём по дням от первого в days до today: засчитанный день — серия +1 и +1 к накоплению
 * (каждые FREEZE_EVERY дают заморозку, пока запас не полон); пропущенный (кроме сегодняшнего) —
 * тратится заморозка, если серия есть, запас есть и день не раньше from, иначе серия и накопление обнуляются.
 * Возвращает { days, todayDone, freezes, frozen (ключи замороженных дней текущей серии), toNext }.
 */
export function streakOf(days, { today: todayKey = dayKey(), quota = 10, from = FREEZE_FROM } = {}) {
  const keys = Object.keys(days || {}).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= todayKey).sort();
  let run = 0;
  let acc = 0;
  let freezes = 0;
  let frozen = [];
  const todayDone = countedDay(days?.[todayKey], quota);
  if (keys.length) {
    const d = parseKey(keys[0]);
    for (let k = keys[0]; k <= todayKey; d.setDate(d.getDate() + 1), k = dayKey(d)) {
      if (countedDay(days[k], quota)) {
        run++;
        if (freezes < FREEZE_MAX && ++acc >= FREEZE_EVERY) {
          freezes++;
          acc = 0;
        }
      } else if (k === todayKey) {
        // сегодняшний день не обрывает серию и ничего не тратит, если ещё не занимались
      } else if (run > 0 && freezes > 0 && k >= from) {
        freezes--;
        frozen.push(k);
      } else {
        run = 0;
        acc = 0;
        frozen = [];
      }
    }
  }
  return { days: run, todayDone, freezes, frozen, toNext: freezes >= FREEZE_MAX ? 0 : FREEZE_EVERY - acc };
}

export const streak = () => streakOf(state.days, { today: dayKey(), quota: dayQuota() });

// ---------- экспорт / импорт ----------
export function exportData() {
  return JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 1);
}

// Файл экспорта: прогресс и журнал ответов (журнал — одной строкой, чтобы файл не разрастался)
export async function exportFile() {
  const json = exportData();
  const rows = await logRange().catch(() => []);
  if (!rows.length) return json;
  return json.replace(/\n\}$/, () => ',\n "log": ' + JSON.stringify(rows.map(packRow)) + '\n}');
}

// Журнал из импортированного файла добавляется к журналу устройства (записи не заменяются и не удаляются)
export function importLog(data) {
  if (!Array.isArray(data?.log)) return Promise.resolve(0);
  const rows = data.log.map(unpackRow).filter(Boolean);
  return logAdd(rows).then(() => rows.length, (e) => {
    console.warn('Answer log not imported', e);
    return 0;
  });
}

// Вызывается только после того, как файл действительно сохранён или отправлен
export function markExported() {
  state.lastExport = Date.now();
  save(true);
}

// Ошибка импорта: code — для текста на экране ('not-json', 'not-progress'), message — для разработчика
const importError = (code, message) => Object.assign(new Error(message), { code });

export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw importError('not-json', 'Not a JSON file');
  }
  if (!data || data.app !== APP_ID || typeof data.cards !== 'object') {
    throw importError('not-progress', 'Not a Verbos progress file');
  }
  const out = upgrade(data);
  // Журнал едет рядом, но в прогресс не попадает: свойство не копируется и не сохраняется
  if (Array.isArray(data.log)) Object.defineProperty(out, 'log', { value: data.log, enumerable: false });
  return out;
}

// При равных отметках времени выбор не должен зависеть от того, на каком устройстве идёт объединение:
// иначе два устройства никогда не сойдутся к одному состоянию.
const laterCard = (c, mine) => {
  const a = mine.last || 0;
  const b = c.last || 0;
  if (a !== b) return b > a;
  if ((c.reps || 0) !== (mine.reps || 0)) return (c.reps || 0) > (mine.reps || 0);
  return JSON.stringify(c) > JSON.stringify(mine);
};
const pickText = (a, b) => (!a ? b || '' : !b ? a : a >= b ? a : b);

// Счётчики дня по устройствам { устройство: [n, ok, ms] }: поэлементный максимум. Нет ни у одной копии — null.
function mergeBy(a, b) {
  if (!a && !b) return null;
  const out = {};
  for (const src of [a, b]) {
    for (const [dev, c] of Object.entries(src || {})) {
      if (!Array.isArray(c)) continue;
      const cur = out[dev] || [0, 0, 0];
      out[dev] = cur.map((x, i) => Math.max(x, Number(c[i]) || 0));
    }
  }
  return out;
}

// Объединение двух копий прогресса: по каждой карточке берётся более свежая.
// Ничего не удаляет; s меняется на месте (объекты s.profile и s.settings остаются теми же).
export function mergeProgress(s, inc) {
  for (const [id, c] of Object.entries(inc.cards)) {
    const mine = s.cards[id];
    if (!mine || laterCard(c, mine)) s.cards[id] = c;
  }
  for (const [inf, v] of Object.entries(inc.verbs)) {
    const mine = s.verbs[inf];
    if (!mine) {
      s.verbs[inf] = v;
      continue;
    }
    const m = { ...v, ...mine, intro: Math.min(mine.intro || Infinity, v.intro || Infinity) };
    // Пауза: действует то устройство, где её переключили позже
    if ((v.suspAt || 0) > (mine.suspAt || 0)) {
      m.susp = !!v.susp;
      m.suspAt = v.suspAt;
    } else if ((v.suspAt || 0) === (mine.suspAt || 0) && v.susp && !mine.susp) m.susp = true;
    s.verbs[inf] = m;
  }
  const max = (a, b) => Math.max(a || 0, b || 0);
  for (const [k, d] of Object.entries(inc.days)) {
    const mine = s.days[k];
    if (!mine) {
      s.days[k] = d;
      continue;
    }
    // Ответы за день: by — счётчики [n, ok, ms] каждого устройства (берётся максимум по устройству),
    // итог — сумма по устройствам, но не меньше, чем у любой из копий: старые версии by не знают
    // и увеличивают только n. Так 6 ответов на телефоне и 6 на планшете дают 12, а повторное
    // объединение ничего не удваивает. Новые глаголы и карточки — максимум (на двух устройствах обычно одни и те же).
    const by = mergeBy(mine.by, d.by);
    const sum = [0, 0, 0];
    if (by) for (const c of Object.values(by)) c.forEach((x, i) => { sum[i] += x; });
    const m = { ...d, ...mine, n: Math.max(max(mine.n, d.n), sum[0]), ok: Math.max(max(mine.ok, d.ok), sum[1]), newC: max(mine.newC, d.newC), newV: max(mine.newV, d.newV), ms: Math.max(max(mine.ms, d.ms), sum[2]) };
    if (by) m.by = by;
    for (const b of ['bonusV', 'bonusC']) if (mine[b] || d[b]) m[b] = max(mine[b], d[b]);
    if (mine.done || d.done) m.done = 1;
    s.days[k] = m;
  }
  // Времена: если время открывали или убирали на обоих устройствах — берётся более позднее действие,
  // иначе открытым считается всё, что открыто хотя бы на одном
  const at = s.unlockedAt || (s.unlockedAt = {});
  const incAt = inc.unlockedAt || {};
  const open = new Set(s.unlocked);
  for (const t of new Set([...inc.unlocked, ...Object.keys(incAt)])) {
    const a = at[t] || 0;
    const b = incAt[t] || 0;
    const on = inc.unlocked.includes(t);
    if (b > a) {
      if (on) open.add(t);
      else open.delete(t);
      at[t] = b;
    } else if (a === b && on) open.add(t);
  }
  if (!open.size) open.add('pres');
  s.unlocked = [...open];
  for (const [t, ts] of Object.entries(inc.seenTenses || {})) {
    if (!s.seenTenses[t] || ts < s.seenTenses[t]) s.seenTenses[t] = ts;
  }
  s.lastExport = Math.max(s.lastExport || 0, inc.lastExport || 0);
  if ((inc.profile.at || 0) > (s.profile.at || 0)) Object.assign(s.profile, inc.profile);
  else if ((inc.profile.at || 0) === (s.profile.at || 0)) {
    s.profile.name = pickText(s.profile.name, inc.profile.name);
    s.profile.avatar = pickText(s.profile.avatar, inc.profile.avatar);
  }
  // Цель серии: действует выбранная позже (при равном времени — бо́льшая), отсутствие цели её не стирает
  s.streakGoal = mergeGoal(s.streakGoal, inc.streakGoal);
  // Достижения: полученное хотя бы на одном устройстве остаётся, время — самое раннее
  s.ach = mergeAch(s.ach, inc.ach);
}

// Язык интерфейса — настройка этого устройства: копия прогресса (файл, резервная копия, облако)
// его не меняет, даже если в ней свой язык или она сделана до 1.7 (тогда upgrade() даёт 'ru').
// Пустой язык тоже остаётся пустым: его выберет первый запуск.
function keepDeviceLang(next, mine) {
  next.settings.lang = mine.settings.lang;
  return next;
}

export function importData(incoming, mode = 'merge') {
  if (mode === 'replace') {
    state = keepDeviceLang(upgrade({ ...incoming, onboarded: true, appVersion: APP_VERSION }), state);
    save(true);
    return;
  }
  mergeProgress(state, incoming);
  state.onboarded = true;
  save(true);
}

// Синхронизация: прогресс заменяется копией из облака (на другом устройстве восстановили копию
// или это устройство подключается пустым). Настройки устройства остаются, кроме full = true.
// Ответы, данные здесь после since (последняя удачная синхронизация), накладываются поверх.
export function adoptRemote(incoming, { since = null, full = false } = {}) {
  const mine = state;
  const next = upgrade({ ...incoming, onboarded: true, appVersion: APP_VERSION });
  delete next.sync;
  delete next.exportedAt;
  if (!full) {
    next.settings = mine.settings;
    next.speakOffUntil = mine.speakOffUntil;
  } else keepDeviceLang(next, mine);
  if (since != null) {
    const delta = { cards: {}, verbs: {}, days: {}, unlocked: [], unlockedAt: {}, seenTenses: {}, lastExport: mine.lastExport, profile: mine.profile, streakGoal: null, ach: {} };
    for (const [id, c] of Object.entries(mine.cards)) if ((c.last || 0) > since) delta.cards[id] = c;
    for (const [inf, v] of Object.entries(mine.verbs)) if ((v.intro || 0) > since || (v.suspAt || 0) > since) delta.verbs[inf] = v;
    const from = dayKey(since);
    for (const [k, d] of Object.entries(mine.days)) if (k >= from) delta.days[k] = d;
    for (const [t, ts] of Object.entries(mine.unlockedAt || {})) {
      if (ts <= since) continue;
      delta.unlockedAt[t] = ts;
      if (mine.unlocked.includes(t)) delta.unlocked.push(t);
    }
    if ((mine.streakGoal?.at || 0) > since) delta.streakGoal = mine.streakGoal;
    // Вступления к временам, показанные здесь после since: иначе их покажут ещё раз
    for (const [t, ts] of Object.entries(mine.seenTenses || {})) if (ts > since) delta.seenTenses[t] = ts;
    for (const [id, at] of Object.entries(mine.ach || {})) if (at > since) delta.ach[id] = at;
    mergeProgress(next, delta);
  }
  state = next;
  save(true);
}

// ---------- резервные копии (IndexedDB, см. backup.js) ----------
const countCards = (s) => Object.keys(s?.cards || {}).length;

// Копия текущего прогресса (или переданной строки raw). Пустой прогресс не копируется.
// label — код повода ('restore', 'update', 'import', 'reset', 'first-sync', 'cloud-replace'; у копии за день — ''),
// подпись на языке интерфейса делает экран. by — версия приложения, сделавшая копию.
export function snapshot(kind = 'day', label = '', raw = null) {
  let s = state;
  let data = raw;
  if (raw) {
    try {
      s = JSON.parse(raw);
    } catch {
      s = null;
    }
  } else data = JSON.stringify(state);
  if (!countCards(s)) return Promise.resolve(false);
  const at = Date.now();
  return putSnapshot({
    id: kind === 'day' ? 'day-' + dayKey(at) : `${kind}-${at}`,
    kind,
    at,
    label,
    app: s.appVersion || '',
    by: APP_VERSION,
    cards: countCards(s),
    verbs: Object.keys(s.verbs || {}).length,
    data,
  }).then(() => true, (e) => {
    console.warn('Backup not saved', e);
    return false;
  });
}

export { listSnapshots };

// Заменить прогресс копией (перед этим сохраняется копия текущего)
export async function restoreSnapshot(snap) {
  const data = parseImport(snap.data);
  await snapshot('safety', 'restore');
  importData(data, 'replace');
}

// Запуск при старте приложения. Возвращает копию, из которой прогресс восстановлен автоматически.
let started = false;
export async function startBackups() {
  if (started) return null;
  started = true;
  // Хранилище пустое, а резервная копия есть (например, localStorage очистили) — восстанавливаем
  if (storedMissing) {
    const list = await listSnapshots().catch(() => []);
    const best = list.find((x) => x.cards > 0);
    if (best) {
      try {
        importData(parseImport(best.data), 'replace');
        return best;
      } catch (e) {
        console.warn('Backup is unreadable', e);
      }
    }
  }
  // Первый запуск новой версии — сохраняем данные в том виде, в каком их оставила прежняя
  if (storedRaw && state.appVersion !== APP_VERSION) await snapshot('update', 'update', storedRaw);
  storedRaw = null;
  if (state.appVersion !== APP_VERSION) {
    state.appVersion = APP_VERSION;
    save();
  }
  // Копия за день: сейчас, каждые 5 минут при изменениях и при сворачивании приложения
  snapshot('day');
  const tick = () => {
    if (!dirty) return;
    dirty = false;
    snapshot('day');
  };
  setInterval(tick, 5 * 60 * 1000);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') tick(); });
  return null;
}
