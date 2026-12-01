// Локальное хранилище прогресса (localStorage) + экспорт/импорт.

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
  };
}

function upgrade(s) {
  const base = fresh();
  const out = { ...base, ...s };
  out.settings = { ...base.settings, ...(s.settings || {}) };
  out.settings.ex = { ...base.settings.ex, ...((s.settings && s.settings.ex) || {}) };
  for (const k of ['cards', 'verbs', 'days', 'seenTenses']) out[k] = s[k] || {};
  if (!Array.isArray(out.unlocked) || !out.unlocked.length) out.unlocked = ['pres'];
  return out;
}

// Если сохранённые данные не читаются, сохраняем их копию, а не затираем молча
export let loadError = false;
export let state = load();

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) return upgrade(JSON.parse(raw));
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
export function save(immediate = false) {
  clearTimeout(saveTimer);
  const write = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Не удалось сохранить прогресс', e);
    }
  };
  if (immediate) write();
  else saveTimer = setTimeout(write, 300);
}
addEventListener('pagehide', () => save(true));
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });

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

export function importData(incoming, mode = 'merge') {
  if (mode === 'replace') {
    state = upgrade({ ...incoming, onboarded: true });
    save(true);
    return;
  }
  const s = state;
  for (const [id, c] of Object.entries(incoming.cards)) {
    const mine = s.cards[id];
    if (!mine || (c.last || 0) > (mine.last || 0)) s.cards[id] = c;
  }
  for (const [inf, v] of Object.entries(incoming.verbs)) {
    const mine = s.verbs[inf];
    s.verbs[inf] = mine ? { ...v, ...mine, intro: Math.min(mine.intro || Infinity, v.intro || Infinity) } : v;
  }
  for (const [k, d] of Object.entries(incoming.days)) {
    const mine = s.days[k];
    s.days[k] = mine
      ? { n: Math.max(mine.n, d.n), ok: Math.max(mine.ok, d.ok), newC: Math.max(mine.newC, d.newC), newV: Math.max(mine.newV, d.newV), ms: Math.max(mine.ms, d.ms) }
      : d;
  }
  s.unlocked = [...new Set([...s.unlocked, ...incoming.unlocked])];
  s.seenTenses = { ...incoming.seenTenses, ...s.seenTenses };
  s.onboarded = true;
  save(true);
}
