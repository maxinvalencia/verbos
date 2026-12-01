// Локальное хранилище прогресса (localStorage) + резервные копии + экспорт/импорт.
// Прогресс НЕ должен теряться при обновлениях: формат данных меняется только с миграцией
// (upgrade), старые данные читаются тестом tests/fixtures/progress-v1.json.
import { putSnapshot, listSnapshots } from './backup.js';
import { APP_VERSION } from './version.js';

const KEY = 'verbos.v1';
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
  ex: { choice: true, type: true, context: true, cloze: true, listen: true, speak: true, analyze: true },
  autoplay: true,
  ttsRate: 0.9,
  voiceURI: '',
  pronounAudio: true,
  recogLang: 'es-ES',
  theme: 'auto',
  autoAdvance: true,
};

function fresh() {
  return {
    app: APP_ID,
    v: DATA_VERSION,
    created: Date.now(),
    onboarded: false,
    settings: structuredClone(DEFAULT_SETTINGS),
    unlocked: ['pres'],
    cards: {},
    verbs: {},
    days: {},
    seenTenses: {},
    lastExport: 0,
    speakOffUntil: 0,
    profile: { name: '', avatar: '' },
  };
}

function upgrade(s) {
  const base = fresh();
  const out = { ...base, ...s };
  out.settings = { ...base.settings, ...(s.settings || {}) };
  out.settings.ex = { ...base.settings.ex, ...((s.settings && s.settings.ex) || {}) };
  out.profile = { ...base.profile, ...(s.profile || {}) };
  for (const k of ['cards', 'verbs', 'days', 'seenTenses']) out[k] = s[k] || {};
  if (!Array.isArray(out.unlocked) || !out.unlocked.length) out.unlocked = ['pres'];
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
    console.warn('Не удалось прочитать прогресс', e);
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
export function save(immediate = false) {
  clearTimeout(saveTimer);
  const write = () => {
    if (frozen) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      dirty = true;
      saveFailed = false;
    } catch (e) {
      console.error('Не удалось сохранить прогресс', e);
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

export function streak() {
  const goal = Math.min(10, state.settings.dailyGoal);
  let n = 0;
  const d = new Date();
  // сегодняшний день не обрывает серию, если ещё не занимались
  const todayDone = (state.days[dayKey(d)]?.n || 0) >= goal;
  if (todayDone) n = 1;
  for (let i = 1; i < 3650; i++) {
    d.setDate(d.getDate() - 1);
    if ((state.days[dayKey(d)]?.n || 0) >= goal) n++;
    else break;
  }
  return { days: n, todayDone };
}

// ---------- экспорт / импорт ----------
export function exportData() {
  return JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 1);
}

// Вызывается только после того, как файл действительно сохранён или отправлен
export function markExported() {
  state.lastExport = Date.now();
  save(true);
}

export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Файл не похож на JSON.');
  }
  if (!data || data.app !== APP_ID || typeof data.cards !== 'object') {
    throw new Error('Это не файл прогресса Verbos.');
  }
  return upgrade(data);
}

// Объединение двух копий прогресса: по каждой карточке берётся более свежая
function mergeProgress(s, inc) {
  for (const [id, c] of Object.entries(inc.cards)) {
    const mine = s.cards[id];
    if (!mine || (c.last || 0) > (mine.last || 0)) s.cards[id] = c;
  }
  for (const [inf, v] of Object.entries(inc.verbs)) {
    const mine = s.verbs[inf];
    s.verbs[inf] = mine ? { ...v, ...mine, intro: Math.min(mine.intro || Infinity, v.intro || Infinity) } : v;
  }
  for (const [k, d] of Object.entries(inc.days)) {
    const mine = s.days[k];
    s.days[k] = mine
      ? { n: Math.max(mine.n, d.n), ok: Math.max(mine.ok, d.ok), newC: Math.max(mine.newC, d.newC), newV: Math.max(mine.newV, d.newV), ms: Math.max(mine.ms, d.ms) }
      : d;
  }
  s.unlocked = [...new Set([...s.unlocked, ...inc.unlocked])];
  s.seenTenses = { ...inc.seenTenses, ...s.seenTenses };
  s.lastExport = Math.max(s.lastExport || 0, inc.lastExport || 0);
  if (!s.profile.name) s.profile.name = inc.profile.name;
  if (!s.profile.avatar) s.profile.avatar = inc.profile.avatar;
}

export function importData(incoming, mode = 'merge') {
  if (mode === 'replace') {
    state = upgrade({ ...incoming, onboarded: true, appVersion: APP_VERSION });
    save(true);
    return;
  }
  mergeProgress(state, incoming);
  state.onboarded = true;
  save(true);
}

// ---------- резервные копии (IndexedDB, см. backup.js) ----------
const countCards = (s) => Object.keys(s?.cards || {}).length;

// Копия текущего прогресса (или переданной строки raw). Пустой прогресс не копируется.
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
    cards: countCards(s),
    verbs: Object.keys(s.verbs || {}).length,
    data,
  }).then(() => true, (e) => {
    console.warn('Резервная копия не сохранена', e);
    return false;
  });
}

export { listSnapshots };

// Заменить прогресс копией (перед этим сохраняется копия текущего)
export async function restoreSnapshot(snap) {
  const data = parseImport(snap.data);
  await snapshot('safety', 'Перед восстановлением копии');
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
        console.warn('Копия не читается', e);
      }
    }
  }
  // Первый запуск новой версии — сохраняем данные в том виде, в каком их оставила прежняя
  if (storedRaw && state.appVersion !== APP_VERSION) await snapshot('update', `Перед обновлением до ${APP_VERSION}`, storedRaw);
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
