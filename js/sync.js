// Синхронизация прогресса между устройствами через закрытый Gist на GitHub (без своего сервера).
//
// В Gist лежит один файл — тот же JSON, что даёт «Экспорт», плюс поле sync.
// Каждый цикл: взять копию из облака → объединить с прогрессом устройства (mergeProgress:
// по каждой карточке более свежая, ничего не удаляется) → отправить результат, если он отличается.
// Объединение симметрично, поэтому устройства сходятся к одному состоянию, даже если
// одно из них перезаписало отправку другого.
//
// Поколение (sync.gen) меняется, когда на устройстве прогресс заменили целиком (восстановление
// копии, импорт «Заменить всё»). Устройство, увидевшее чужое поколение, не объединяет, а берёт
// копию из облака и накладывает на неё только свои ещё не отправленные ответы.
//
// Токен и служебные данные хранятся отдельно от прогресса (verbos.sync): в экспорт,
// резервные копии и в сам Gist токен не попадает.
import { state, save, onSaved, parseImport, mergeProgress, adoptRemote, snapshot, DATA_VERSION } from './store.js';
import { APP_VERSION } from './version.js';
import { logAdd, logMonth, logMonths, monthOf, encodeLog, decodeLog } from './log.js';

const CFG_KEY = 'verbos.sync';
const API = 'https://api.github.com';
export const SYNC_FILE = 'verbos-progress.json';
// Журнал ответов лежит в том же Gist по месяцам: отправляется только изменившийся месяц
const LOG_RE = /^verbos-log-(\d{4}-\d{2})\.json$/;
const logFile = (month) => `verbos-log-${month}.json`;
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Verbos';

class SyncError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const TEXT = {
  auth: 'GitHub не принял токен: он отозван или истёк. Создайте новый и введите его в разделе «Синхронизация».',
  forbidden: 'Токену не хватает права gist. Создайте токен с отметкой «gist».',
  network: 'Нет связи с GitHub. Синхронизация повторится, когда появится интернет.',
  rate: 'GitHub временно ограничил запросы. Синхронизация повторится позже.',
  'bad-remote': 'Копия в облаке не читается. Её можно перезаписать прогрессом этого устройства.',
  newer: 'Копия в облаке сделана более новой версией приложения. Обновите приложение на этом устройстве.',
};
export const syncErrorText = (code) => TEXT[code] || 'Не удалось синхронизировать. Попытка повторится позже.';
// Ошибки, которые не пройдут сами: о них стоит сказать на главном экране
export const syncNeedsAttention = (code) => ['auth', 'forbidden', 'bad-remote', 'newer'].includes(code);

// ---------- служебные данные ----------
// { token, gistId, url, version, gen, sig, syncedAt, force, error: { code, at },
//   log: { '2026-12': { size, n } } — размер файла месяца в облаке и число записей в нём }
function loadCfg() {
  try {
    return JSON.parse(localStorage.getItem(CFG_KEY)) || {};
  } catch {
    return {};
  }
}
function storeCfg(cfg) {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  } catch { /* места нет — синхронизация повторится */ }
}

const listeners = new Set();
export function onSyncStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
// out — итог только что завершившейся синхронизации (или null, если изменилось только состояние)
function emit(out = null) {
  const info = syncInfo();
  for (const fn of [...listeners]) fn(info, out);
}

let running = null;
export function syncInfo() {
  const c = loadCfg();
  return { connected: !!c.token, busy: !!running, syncedAt: c.syncedAt || 0, error: c.error?.code || '', url: c.url || '' };
}
export const syncToken = () => loadCfg().token || '';

// ---------- отпечаток прогресса ----------
// Одинаков у двух копий с одинаковым прогрессом, в каком бы порядке ни шли ключи.
// Настройки в него не входят: они у каждого устройства свои.
function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  }
  return JSON.stringify(v) ?? 'null';
}
function hash(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36) + ':' + str.length;
}
export function progressSig(s) {
  return hash(stable({
    cards: s.cards,
    verbs: s.verbs,
    days: s.days,
    unlocked: [...s.unlocked].sort(),
    unlockedAt: s.unlockedAt || {},
    seenTenses: s.seenTenses,
    profile: s.profile,
  }));
}

// ---------- GitHub ----------
async function api(token, path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      method,
      cache: 'no-store', // ответы GitHub разрешено кэшировать на минуту — нам нужна свежая копия
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new SyncError('network');
  }
  if (res.ok) return res.json();
  if (res.status === 401) throw new SyncError('auth');
  if (res.status === 404) throw new SyncError('gone');
  if (res.status === 429 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('retry-after')))) throw new SyncError('rate');
  if (res.status === 403) throw new SyncError('forbidden');
  throw new SyncError('http');
}

// Ищем уже созданную копию среди Gist пользователя
async function locate(cfg) {
  for (let page = 1; page <= 10; page++) {
    const list = await api(cfg.token, `/gists?per_page=100&page=${page}`);
    const hit = list.find((g) => g.files && g.files[SYNC_FILE]);
    if (hit) {
      cfg.gistId = hit.id;
      cfg.url = hit.html_url;
      cfg.version = null;
      return;
    }
    if (list.length < 100) return;
  }
}

// Файлы больше 1 МБ GitHub отдаёт обрезанными — берём целиком по прямой ссылке
async function fileText(f) {
  if (!f.truncated && f.content != null) return f.content;
  try {
    const res = await fetch(f.raw_url, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    return await res.text();
  } catch {
    throw new SyncError('network');
  }
}

async function readRemote(gist) {
  const f = gist.files?.[SYNC_FILE];
  if (!f) return null;
  const text = await fileText(f);
  let data;
  try {
    data = parseImport(text);
  } catch {
    throw new SyncError('bad-remote');
  }
  // Формат новее, чем понимает эта версия приложения: не трогаем, чтобы ничего не испортить
  if ((data.v || 1) > DATA_VERSION) throw new SyncError('newer');
  return data;
}

const newGen = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const payload = (gen) => JSON.stringify({ ...state, exportedAt: new Date().toISOString(), sync: { gen, at: Date.now(), app: APP_VERSION } });
const cardCount = (s) => Object.keys(s.cards || {}).length;

// ---------- журнал ответов ----------
// Записи журнала только добавляются, поэтому объединение — это объединение множеств:
// всё из облака добавляем себе, а месяц, где у нас записей больше, чем в облаке, отправляем целиком.
// Сбой здесь не должен мешать синхронизации прогресса.
async function pullLog(cfg, gist) {
  const seen = cfg.log || (cfg.log = {});
  for (const [name, f] of Object.entries(gist.files || {})) {
    const month = name.match(LOG_RE)?.[1];
    if (!month || seen[month]?.size === f.size) continue;
    try {
      const rows = await decodeLog(await fileText(f));
      await logAdd(rows);
      seen[month] = { size: f.size, n: rows.filter((r) => monthOf(r.t) === month).length };
    } catch (e) {
      console.warn('Журнал за ' + month + ' не прочитан', e);
    }
  }
}

async function pendingLog(cfg) {
  const files = {};
  const counts = {};
  try {
    for (const [month, n] of Object.entries(await logMonths())) {
      if (n <= (cfg.log?.[month]?.n || 0)) continue;
      const rows = await logMonth(month);
      files[logFile(month)] = { content: await encodeLog(rows, { month }) };
      counts[month] = rows.length;
    }
  } catch (e) {
    console.warn('Журнал не отправлен', e);
    return { files: {}, counts: {} };
  }
  return { files, counts };
}

// ---------- цикл синхронизации ----------
async function pull(cfg, out) {
  if (!cfg.gistId || cfg.force) return;
  if (cfg.version) {
    // Лёгкая проверка: изменилась ли копия с прошлого раза
    const head = await api(cfg.token, `/gists/${cfg.gistId}/commits?per_page=1`);
    if (head[0]?.version === cfg.version) return;
  }
  const gist = await api(cfg.token, `/gists/${cfg.gistId}`);
  const remote = await readRemote(gist);
  // Отпечаток считаем до объединения: дальше прогресс устройства и копия делят одни объекты
  const remoteSig = remote ? progressSig(remote) : '';
  cfg.url = gist.html_url || cfg.url;
  if (remote) {
    const gen = remote.sync?.gen || '';
    if (!cfg.gen && !cardCount(state) && cardCount(remote)) {
      // Новое устройство: берём копию из облака целиком, вместе с настройками
      adoptRemote(remote, { full: true });
      out.adopted = true;
    } else if (cfg.gen && gen && gen !== cfg.gen) {
      // На другом устройстве прогресс заменили целиком
      await snapshot('safety', 'Перед заменой копией из облака');
      adoptRemote(remote, { since: cfg.syncedAt || 0 });
      out.adopted = true;
    } else {
      if (!cfg.gen) await snapshot('safety', 'Перед первой синхронизацией');
      const before = progressSig(state);
      mergeProgress(state, remote);
      if (progressSig(state) !== before) {
        save(true);
        out.merged = true;
      }
    }
    if (gen) cfg.gen = gen;
    out.pulled = true;
  }
  await pullLog(cfg, gist);
  cfg.version = gist.history?.[0]?.version || null;
  cfg.sig = remoteSig;
}

async function push(cfg, out) {
  if (cfg.force || !cfg.gen) cfg.gen = newGen();
  const content = payload(cfg.gen);
  const sig = progressSig(state);
  const progress = { [SYNC_FILE]: { content } };
  let log = { files: {}, counts: {} };
  let gist;
  if (cfg.gistId) {
    log = await pendingLog(cfg);
    const changed = cfg.force || sig !== cfg.sig;
    if (!changed && !Object.keys(log.files).length) return;
    try {
      gist = await api(cfg.token, `/gists/${cfg.gistId}`, { method: 'PATCH', body: { files: { ...(changed ? progress : {}), ...log.files } } });
    } catch (e) {
      if (e.code !== 'gone') throw e;
      cfg.gistId = null; // копию удалили на GitHub — создаём заново
    }
  }
  if (!cfg.gistId) {
    delete cfg.log; // в новой копии журнала ещё нет — отправляем весь
    log = await pendingLog(cfg);
    try {
      gist = await api(cfg.token, '/gists', {
        method: 'POST',
        body: { description: 'Verbos: прогресс (синхронизация между устройствами)', public: false, files: { ...progress, ...log.files } },
      });
    } catch (e) {
      // Токену без права gist GitHub отвечает «не найдено»
      throw e.code === 'gone' ? new SyncError('forbidden') : e;
    }
    cfg.gistId = gist.id;
    out.created = true;
  }
  cfg.url = gist.html_url || cfg.url;
  cfg.version = gist.history?.[0]?.version || null;
  cfg.sig = sig;
  for (const [month, n] of Object.entries(log.counts)) {
    (cfg.log ||= {})[month] = { size: gist.files?.[logFile(month)]?.size ?? -1, n };
  }
  delete cfg.force;
  out.pushed = true;
}

async function cycle(cfg, out) {
  if (!cfg.gistId) await locate(cfg);
  try {
    await pull(cfg, out);
  } catch (e) {
    if (e.code !== 'gone') throw e;
    // Копию удалили на GitHub: ищем другую или создаём заново из прогресса устройства
    cfg.gistId = null;
    cfg.version = null;
    cfg.sig = '';
    delete cfg.log;
    await locate(cfg);
    await pull(cfg, out);
  }
  await push(cfg, out);
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

async function run({ manual = false } = {}) {
  const cfg = loadCfg();
  if (!cfg.token) return { skipped: 'off' };
  // С негодным токеном сами не стучимся: только по кнопке
  if (!manual && cfg.error?.code === 'auth') return { skipped: 'auth' };
  if (offline()) return { skipped: 'offline' };
  const forced = !!cfg.force;
  const out = { pulled: false, pushed: false, merged: false, adopted: false, created: false, error: '' };
  try {
    await cycle(cfg, out);
    cfg.syncedAt = Date.now();
    delete cfg.error;
  } catch (e) {
    if (!(e instanceof SyncError)) console.error('Синхронизация не удалась', e);
    out.error = e instanceof SyncError ? e.code : 'unknown';
    cfg.error = { code: out.error, at: Date.now() };
  }
  // Пока шёл обмен, синхронизацию могли отключить или отметить замену прогресса
  const cur = loadCfg();
  if (!cur.token) return { skipped: 'off' };
  if (cur.force && !forced) cfg.force = true;
  storeCfg(cfg);
  return out;
}

/** Синхронизировать сейчас. Параллельные вызовы получают один и тот же результат. */
export function syncNow(opts) {
  if (!running) {
    running = run(opts).then((out) => {
      running = null;
      emit(out);
      return out;
    }, (e) => {
      running = null;
      emit();
      throw e;
    });
    emit();
  }
  return running;
}

/** Подключить синхронизацию. При неудаче ничего не сохраняется и бросается ошибка с полем code. */
export async function connect(token) {
  token = String(token || '').trim();
  if (!token) throw new SyncError('auth');
  if (running) await running.catch(() => {});
  // При замене негодного токена прежняя копия и поколение остаются
  const prev = loadCfg();
  const cfg = { token };
  if (prev.token && prev.gistId) Object.assign(cfg, { gistId: prev.gistId, url: prev.url, gen: prev.gen, syncedAt: prev.syncedAt, log: prev.log });
  else await locate(cfg); // заодно проверяет токен
  storeCfg(cfg);
  const out = await syncNow({ manual: true });
  if (out.error) {
    disconnect();
    throw new SyncError(out.error);
  }
  return out;
}

/** Отключить на этом устройстве. Копия в облаке остаётся. */
export function disconnect() {
  clearTimeout(timer);
  timer = null;
  try {
    localStorage.removeItem(CFG_KEY);
  } catch { /* нечего удалять */ }
  emit();
}

/** Прогресс на устройстве заменили целиком: следующая отправка заменит и копию в облаке. */
export function markReplaced() {
  const cfg = loadCfg();
  if (!cfg.token) return;
  cfg.force = true;
  storeCfg(cfg);
}

/** Перезаписать копию в облаке прогрессом этого устройства (когда копия не читается). */
export function overwriteRemote() {
  markReplaced();
  return syncNow({ manual: true });
}

// ---------- автоматический запуск ----------
let timer = null;
let started = false;
const SAVE_DELAY = 60 * 1000; // после последнего ответа
const STALE = 5 * 60 * 1000; // при возвращении в приложение

function auto() {
  clearTimeout(timer);
  timer = null;
  return syncNow().catch((e) => {
    console.warn('Синхронизация не удалась', e);
    return null;
  });
}

export function startSync() {
  if (started) return null;
  started = true;
  onSaved(() => {
    if (!loadCfg().token) return;
    clearTimeout(timer);
    timer = setTimeout(auto, SAVE_DELAY);
  });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      // Приложение сворачивают: отправляем то, что ждало своей минуты
      if (timer) auto();
    } else if (Date.now() - (loadCfg().syncedAt || 0) > STALE) auto();
  });
  addEventListener('online', auto);
  return auto();
}
