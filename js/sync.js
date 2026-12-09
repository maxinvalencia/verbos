// Синхронизация прогресса между устройствами без своего сервера.
// В веб-версии — через закрытый Gist на GitHub (токен пользователя). В магазинной сборке на iOS —
// через iCloud пользователя (js/native/icloud.js подставляет «облако файлов» через setCloudProvider):
// ничего подключать не нужно, всё идёт само под Apple ID устройства. Правила объединения одни и те же.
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
//
// Ошибки — коды (SyncError.code, syncInfo().error); текст на языке интерфейса — syncErrorText в js/ui/common.js.
import { state, save, onSaved, parseImport, mergeProgress, adoptRemote, snapshot, DATA_VERSION } from './store.js';
import { APP_VERSION } from './version.js';
import { logAdd, logMonth, logMonths, monthOf, encodeLog, decodeLog, gzipText, gunzipText } from './log.js';

const CFG_KEY = 'verbos.sync';
const API = 'https://api.github.com';
export const SYNC_FILE = 'verbos-progress.json';
// Журнал ответов лежит в том же Gist по месяцам: отправляется только изменившийся месяц
const LOG_RE = /^verbos-log-(\d{4}-\d{2})\.json$/;
const logFile = (month) => `verbos-log-${month}.json`;
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Verbos';
// Описание Gist на GitHub. Одно на всех: не зависит от языка интерфейса устройства, создавшего копию
const GIST_DESCRIPTION = 'Verbos: progress (sync between devices)';

class SyncError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

// Ошибки, которые не пройдут сами: о них стоит сказать на главном экране
export const syncNeedsAttention = (code) => ['auth', 'forbidden', 'bad-remote', 'newer', 'quota'].includes(code);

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

// ---------- облако файлов магазинной сборки ----------
// provider: { id, maxLogMonths, available(), list() → { имя: { rev, size } }, read(имя) → текст | null,
//   write({ имя: текст | null }) → { имя: { rev, size } }, onChange(fn) }.
// rev меняется вместе с содержимым файла. null в write — удалить файл.
let provider = null;
let cloudReady = true; // облако доступно (на iOS: вход в iCloud выполнен и iCloud для приложения не выключен)
/** Магазинная сборка: синхронизация через облако платформы вместо Gist. Вызывается до startSync. */
export function setCloudProvider(p) {
  provider = p;
}
/** 'icloud' — синхронизация через облако платформы, '' — через Gist (веб-версия). */
export const cloudKind = () => provider?.id || '';
const isOn = (c) => (provider ? c.cloud === provider.id : !!c.token);

let running = null;
export function syncInfo() {
  const c = loadCfg();
  return {
    connected: isOn(c),
    busy: !!running,
    syncedAt: c.syncedAt || 0,
    error: c.error?.code || '',
    url: c.url || '',
    kind: cloudKind(),
    available: provider ? cloudReady : true,
  };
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
    // Цель серии и достижения меняются и без ответов (выбор цели, достижения после обновления или импорта):
    // без них в подписи такая правка не уходила в облако до следующего ответа
    streakGoal: s.streakGoal || null,
    ach: s.ach || {},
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
      console.warn('Answer log for ' + month + ' not read', e);
    }
  }
}

async function pendingLog(cfg, from = '') {
  const files = {};
  const counts = {};
  try {
    for (const [month, n] of Object.entries(await logMonths())) {
      if (month < from || n <= (cfg.log?.[month]?.n || 0)) continue;
      const rows = await logMonth(month);
      files[logFile(month)] = { content: await encodeLog(rows, { month }) };
      counts[month] = rows.length;
    }
  } catch (e) {
    console.warn('Answer log not sent', e);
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
  if (remote) await absorb(cfg, remote, out);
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
        body: { description: GIST_DESCRIPTION, public: false, files: { ...progress, ...log.files } },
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

// ---------- цикл через облако файлов (магазинная сборка) ----------
// Прогресс в облаке сжат: на iCloud под все данные приложения дан 1 МБ.
const PROGRESS_KIND = 'progress';
async function packProgress(text) {
  const gz = await gzipText(text).catch(() => null);
  return gz ? JSON.stringify({ app: 'verbos-es', kind: PROGRESS_KIND, enc: 'gz', data: gz }) : text;
}
async function unpackProgress(text) {
  let raw = text;
  try {
    const f = JSON.parse(text);
    if (f && f.kind === PROGRESS_KIND && f.enc === 'gz') raw = await gunzipText(f.data);
  } catch {
    throw new SyncError('bad-remote');
  }
  let data;
  try {
    data = parseImport(raw);
  } catch {
    throw new SyncError('bad-remote');
  }
  if ((data.v || 1) > DATA_VERSION) throw new SyncError('newer');
  return data;
}

// Прогресс из облака → устройство (Gist и облако файлов)
async function absorb(cfg, remote, out) {
  const gen = remote.sync?.gen || '';
  if (!cfg.gen && !cardCount(state) && cardCount(remote)) {
    // Новое устройство: берём копию из облака целиком, вместе с настройками
    adoptRemote(remote, { full: true });
    out.adopted = true;
  } else if (cfg.gen && gen && gen !== cfg.gen && (!provider || cfg.seen)) {
    // На другом устройстве прогресс заменили целиком.
    // В облаке файлов — только если это устройство уже видело копию из облака: на новом iPhone iCloud
    // может отдать копию позже первой отправки, и тогда это не замена, а обычное объединение.
    await snapshot('safety', 'cloud-replace');
    adoptRemote(remote, { since: cfg.syncedAt || 0 });
    out.adopted = true;
  } else {
    if (!cfg.gen) await snapshot('safety', 'first-sync');
    const before = progressSig(state);
    mergeProgress(state, remote);
    if (progressSig(state) !== before) {
      save(true);
      out.merged = true;
    }
  }
  if (gen) cfg.gen = gen;
  if (provider) cfg.seen = true;
  out.pulled = true;
}

// Месяцы журнала, которые держим в облаке: на iCloud места мало, старые месяцы остаются только на устройствах
function logWindow(now = Date.now()) {
  const n = provider.maxLogMonths || Infinity;
  if (!Number.isFinite(n)) return '';
  const d = new Date(now);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - (n - 1));
  return monthOf(d.getTime());
}

async function fileCycle(cfg, out) {
  const list = await provider.list();
  const meta = list[SYNC_FILE];
  const from = logWindow();
  // Удалить всё (cfg.wipe): копия и журнал в облаке заменяются пустыми
  const wipe = {};
  if (cfg.wipe) for (const name of Object.keys(list)) if (LOG_RE.test(name)) wipe[name] = null;

  if (!cfg.force) {
    if (meta) {
      if (meta.rev !== cfg.rev) {
        const text = await provider.read(SYNC_FILE);
        if (text != null) {
          const remote = await unpackProgress(text);
          const remoteSig = progressSig(remote);
          await absorb(cfg, remote, out);
          cfg.sig = remoteSig;
        }
        cfg.rev = meta.rev;
      }
    } else if (cfg.rev) {
      // Копию в облаке удалили: отправляем всё заново
      cfg.rev = null;
      cfg.sig = '';
      delete cfg.log;
    }
    const seen = cfg.log || (cfg.log = {});
    for (const [name, f] of Object.entries(list)) {
      const month = name.match(LOG_RE)?.[1];
      if (!month || seen[month]?.rev === f.rev) continue;
      try {
        const rows = await decodeLog(await provider.read(name));
        await logAdd(rows);
        seen[month] = { rev: f.rev, n: rows.filter((r) => monthOf(r.t) === month).length };
      } catch (e) {
        console.warn('Answer log for ' + month + ' not read', e);
      }
    }
  }

  // Пустому устройству нечего отправлять: ждём копию из облака (на новом iPhone она приходит не сразу)
  if (!cfg.force && !meta && !cardCount(state)) return;
  if (cfg.force || !cfg.gen) cfg.gen = newGen();
  const sig = progressSig(state);
  const changed = cfg.force || !meta || sig !== cfg.sig;
  if (cfg.wipe) delete cfg.log;
  const log = await pendingLog(cfg, from);
  const files = { ...wipe };
  if (changed) files[SYNC_FILE] = await packProgress(payload(cfg.gen));
  for (const [name, f] of Object.entries(log.files)) files[name] = f.content;
  // Месяцы старше окна убираем из облака
  if (from) for (const name of Object.keys(list)) { const m = name.match(LOG_RE)?.[1]; if (m && m < from) files[name] = null; }
  if (!Object.keys(files).length) return;
  const revs = await provider.write(files);
  if (changed) {
    cfg.rev = revs[SYNC_FILE]?.rev || null;
    cfg.sig = sig;
    if (!meta) out.created = true;
  }
  for (const [month, n] of Object.entries(log.counts)) (cfg.log ||= {})[month] = { rev: revs[logFile(month)]?.rev || null, n };
  delete cfg.force;
  delete cfg.wipe;
  out.pushed = true;
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

async function run({ manual = false } = {}) {
  const cfg = loadCfg();
  if (!isOn(cfg)) return { skipped: 'off' };
  // С негодным токеном сами не стучимся: только по кнопке
  if (!manual && cfg.error?.code === 'auth') return { skipped: 'auth' };
  if (provider) {
    let ok = false;
    try {
      ok = await provider.available();
    } catch { /* нет модуля — считаем недоступным */ }
    if (ok !== cloudReady) {
      cloudReady = ok;
      emit();
    }
    if (!ok) return { skipped: 'unavailable' };
  } else if (offline()) return { skipped: 'offline' };
  const forced = !!cfg.force;
  const out = { pulled: false, pushed: false, merged: false, adopted: false, created: false, error: '' };
  try {
    await (provider ? fileCycle(cfg, out) : cycle(cfg, out));
    cfg.syncedAt = Date.now();
    delete cfg.error;
  } catch (e) {
    if (!(e instanceof SyncError)) console.error('Sync failed', e);
    out.error = e instanceof SyncError ? e.code : e?.code === 'quota' ? 'quota' : 'unknown';
    cfg.error = { code: out.error, at: Date.now() };
  }
  // Пока шёл обмен, синхронизацию могли отключить или отметить замену прогресса
  const cur = loadCfg();
  if (!isOn(cur)) return { skipped: 'off' };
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

/**
 * Перед «Удалить всё»: в веб-версии синхронизация отключается (копия в облаке остаётся),
 * в магазинной сборке копия в облаке заменяется пустой — иначе прогресс вернулся бы из iCloud.
 */
export function resetSync() {
  if (!provider) {
    disconnect();
    return;
  }
  clearTimeout(timer);
  timer = null;
  storeCfg({ cloud: provider.id, force: true, wipe: true });
  emit();
}

/** Прогресс на устройстве заменили целиком: следующая отправка заменит и копию в облаке. */
export function markReplaced() {
  const cfg = loadCfg();
  if (!isOn(cfg)) return;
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
    console.warn('Sync failed', e);
    return null;
  });
}

export function startSync() {
  if (started) return null;
  started = true;
  if (provider) {
    // В магазинной сборке синхронизация включена всегда: подключать нечего
    const cfg = loadCfg();
    if (cfg.cloud !== provider.id) storeCfg({ cloud: provider.id });
    // Копия пришла с другого устройства
    provider.onChange?.(() => auto());
  }
  onSaved(() => {
    if (!isOn(loadCfg())) return;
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
