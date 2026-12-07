// Резервные копии прогресса в IndexedDB — отдельно от localStorage, где лежит рабочая копия.
// Хранятся: по одной копии за каждый из последних 7 дней и последние 8 «особых» копий
// (перед обновлением приложения, импортом, восстановлением, сбросом).
const DB_NAME = 'verbos-backup';
const STORE = 'snaps';
const KEEP_DAYS = 7;
const KEEP_OTHER = 8;

// Каждая операция открывает своё соединение: на iOS соединение с IndexedDB
// может оборваться, пока приложение в фоне.
function run(mode, fn) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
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

const byDate = (a, b) => b.at - a.at;

// snap: { id, kind: 'day' | 'update' | 'safety', at, label (код повода, см. snapshot в store.js), app, by, cards, verbs, data: JSON-строка }
export function putSnapshot(snap) {
  return run('readwrite', (st) => {
    st.put(snap);
    const all = st.getAll();
    all.onsuccess = () => {
      const list = all.result.sort(byDate);
      const days = list.filter((s) => s.kind === 'day').slice(KEEP_DAYS);
      const other = list.filter((s) => s.kind !== 'day').slice(KEEP_OTHER);
      for (const s of [...days, ...other]) st.delete(s.id);
    };
  });
}

// Новые сверху
export const listSnapshots = () => run('readonly', (st) => st.getAll()).then((list) => list.sort(byDate));
