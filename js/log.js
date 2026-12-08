// Журнал ответов: каждая запись — один ответ в занятии или тренировке.
//
// Прогресс (js/store.js) хранит только итоговое состояние карточек; журнал хранит историю.
// От него не зависит расписание: если журнал недоступен или потерян, занятия идут как раньше.
// Записи только добавляются и никогда не меняются, поэтому объединение двух журналов —
// простое объединение множеств (ключ записи — время ответа и карточка).
//
// Хранится в IndexedDB отдельно от прогресса: за год набирается 1–2 МБ, в localStorage столько не поместится.
// Без IndexedDB (старые браузеры, тесты) журнал живёт в памяти до закрытия страницы.

const DB_NAME = 'verbos-log';
const STORE = 'answers';

// Признаки ответа (поле f — сумма)
export const F = {
  SCHED: 1, // ответ изменил расписание карточки (плановое повторение или новая карточка)
  RETRY: 2, // повтор после ошибки в том же занятии
  NEW: 4, // первый ответ по карточке
  HINT: 8, // с подсказкой
  OVERRIDE: 16, // «засчитать»: ответ признан верным вручную
  FREE: 32, // свободная тренировка
};

// Порядок полей в компактной записи (экспорт, синхронизация)
const COLS = ['t', 'id', 'g', 'ex', 'p', 'ms', 'el', 'f'];
export const packRow = (r) => COLS.map((c) => r[c] ?? null);
export function unpackRow(a) {
  if (!Array.isArray(a) || typeof a[0] !== 'number' || typeof a[1] !== 'string') return null;
  const r = {};
  COLS.forEach((c, i) => { if (a[i] != null) r[c] = a[i]; });
  return r;
}

// Ключ упорядочен по времени: 13 цифр хватит до 2286 года
const keyOf = (r) => String(r.t).padStart(13, '0') + '|' + r.id;
const keyFrom = (t) => String(Math.max(0, Math.floor(t))).padStart(13, '0');
/** Месяц записи по всемирному времени — одинаков на всех устройствах. */
export const monthOf = (t) => new Date(t).toISOString().slice(0, 7);
const monthOfKey = (k) => monthOf(Number(k.slice(0, 13)));

const mem = new Map(); // запасное хранилище: ключ → запись
const hasIdb = () => typeof indexedDB !== 'undefined';

// Каждая операция открывает своё соединение: на iOS оно может оборваться, пока приложение в фоне
function run(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'k' });
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
    req.onsuccess = () => {
      const conn = req.result;
      try {
        const tx = conn.transaction(STORE, mode);
        const out = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          conn.close();
          resolve(out && typeof out === 'object' && 'readyState' in out ? out.result : out);
        };
        tx.onerror = tx.onabort = () => {
          conn.close();
          reject(tx.error || new Error('Transaction aborted'));
        };
      } catch (e) {
        conn.close();
        reject(e);
      }
    };
  });
}

const clean = (r) => {
  const out = { k: keyOf(r) };
  for (const c of COLS) if (r[c] != null) out[c] = r[c];
  return out;
};
const valid = (r) => r && Number.isFinite(r.t) && r.t > 0 && typeof r.id === 'string' && r.id;

/** Добавить записи (уже существующие остаются как были). */
export function logAdd(rows) {
  const list = rows.filter(valid).map(clean);
  if (!list.length) return Promise.resolve();
  if (!hasIdb()) {
    for (const r of list) if (!mem.has(r.k)) mem.set(r.k, r);
    return Promise.resolve();
  }
  return run('readwrite', (st) => {
    for (const r of list) {
      // add, а не put: запись с тем же ключом уже есть — оставляем её
      const req = st.add(r);
      req.onerror = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
    }
  });
}

/** Записать ответ. Ошибки не мешают занятию. */
export function logAnswer(row) {
  return logAdd([row]).catch((e) => console.warn('Answer not logged', e));
}

/** Записи за период [from, to), по порядку времени. */
export function logRange(from = 0, to = Infinity) {
  const lo = keyFrom(from);
  const hi = Number.isFinite(to) ? keyFrom(to) : '￿';
  if (!hasIdb()) return Promise.resolve([...mem.values()].filter((r) => r.k >= lo && r.k < hi).sort((a, b) => (a.k < b.k ? -1 : 1)));
  return run('readonly', (st) => st.getAll(IDBKeyRange.bound(lo, hi, false, true)));
}

/** Записи одного месяца ('2026-12', всемирное время). */
export function logMonth(month) {
  const from = Date.parse(month + '-01T00:00:00Z');
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return logRange(from, d.getTime());
}

/** Сколько записей в каждом месяце: { '2026-12': 340 }. */
export async function logMonths() {
  const keys = hasIdb() ? await run('readonly', (st) => st.getAllKeys()) : [...mem.keys()];
  const out = {};
  for (const k of keys) {
    const m = monthOfKey(k);
    out[m] = (out[m] || 0) + 1;
  }
  return out;
}

/** Сводка: число записей и время первой. */
export async function logInfo() {
  if (!hasIdb()) {
    const keys = [...mem.keys()].sort();
    return { count: keys.length, first: keys.length ? Number(keys[0].slice(0, 13)) : 0 };
  }
  const [count, first] = await Promise.all([
    run('readonly', (st) => st.count()),
    run('readonly', (st) => st.getAllKeys(null, 1)),
  ]);
  return { count, first: first.length ? Number(first[0].slice(0, 13)) : 0 };
}

/** Очистить журнал на этом устройстве (при удалении прогресса). */
export function logClear() {
  mem.clear();
  if (!hasIdb()) return Promise.resolve();
  return run('readwrite', (st) => { st.clear(); });
}

// ---------- сводка для статистики ----------
/**
 * Точность по журналу.
 * retention — доля вспомненных на плановых повторениях (карточку не видели хотя бы день):
 * её и сравнивают с целевой вероятностью вспомнить.
 */
export function summarize(rows, tenseOf) {
  const cell = () => ({ n: 0, ok: 0 });
  const add = (c, ok) => {
    c.n += 1;
    if (ok) c.ok += 1;
  };
  const out = { all: cell(), retention: cell(), tenses: {}, exercises: {} };
  for (const r of rows) {
    if (r.f & F.RETRY) continue; // повтор после ошибки — та же попытка
    const ok = r.g > 1;
    add(out.all, ok);
    const t = tenseOf(r.id);
    add(out.tenses[t] ||= cell(), ok);
    if (r.ex) add(out.exercises[r.ex] ||= cell(), ok);
    if ((r.f & F.SCHED) && !(r.f & F.NEW) && (r.el || 0) >= 1) add(out.retention, ok);
  }
  return out;
}

// ---------- упаковка для экспорта и синхронизации ----------
const bytesToB64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const canGzip = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
const pipe = (data, stream) => new Response(new Blob([data]).stream().pipeThrough(stream));

/** Текст → сжатый gzip и закодированный в base64 (или null, если браузер не умеет сжимать). */
export async function gzipText(text) {
  if (!canGzip()) return null;
  return bytesToB64(new Uint8Array(await pipe(text, new CompressionStream('gzip')).arrayBuffer()));
}
/** Обратное к gzipText. */
export async function gunzipText(b64) {
  if (!canGzip()) throw new Error('This browser cannot decompress');
  return pipe(b64ToBytes(b64), new DecompressionStream('gzip')).text();
}

/** Записи → текст файла. Сжимается, если браузер умеет: журнал очень однообразен и сжимается в 5–10 раз. */
export async function encodeLog(rows, meta = {}) {
  const packed = rows.map(packRow);
  const head = { app: 'verbos-es', kind: 'log', ...meta, n: packed.length };
  if (!canGzip()) return JSON.stringify({ ...head, enc: 'json', data: packed });
  const gz = new Uint8Array(await pipe(JSON.stringify(packed), new CompressionStream('gzip')).arrayBuffer());
  return JSON.stringify({ ...head, enc: 'gz', data: bytesToB64(gz) });
}

/** Текст файла → записи. Бросает ошибку, если файл не читается на этом устройстве. */
export async function decodeLog(text) {
  const file = typeof text === 'string' ? JSON.parse(text) : text;
  if (!file || file.kind !== 'log') throw new Error('Not a Verbos answer log');
  let packed = file.data;
  if (file.enc === 'gz') {
    if (!canGzip()) throw new Error('This browser cannot decompress the log');
    packed = JSON.parse(await pipe(b64ToBytes(file.data), new DecompressionStream('gzip')).text());
  }
  if (!Array.isArray(packed)) throw new Error('Answer log is damaged');
  return packed.map(unpackRow).filter(valid);
}
