// Нативная копия прогресса магазинной сборки. iOS может очистить хранилище WebView (localStorage и IndexedDB),
// поэтому прогресс (ключ verbos.v1, как есть) и статус Pro (verbos.pro) после каждого сохранения пишутся
// ещё и в файл приложения (Capacitor Filesystem, каталог Library: на iOS — Library/, на Android — files/).
// При запуске, если в localStorage прогресса нет, а копия есть, он возвращается до того, как приложение
// его прочитает (js/native/boot.js). Формат прогресса не меняется: в файле лежит та же строка.
//
// Файлов два, пишутся по очереди: если запись оборвётся, останется предыдущая целая копия.
// Чистая логика: модуль Filesystem и хранилище передаются параметрами (в тестах — заглушки).

export const PROGRESS_KEY = 'verbos.v1'; // = KEY в js/store.js (проверяет тест)
export const PRO_KEY = 'verbos.pro'; // = PRO_KEY в js/pro.js
export const MIRROR_FILES = ['verbos/progress-a.json', 'verbos/progress-b.json'];
const DIRECTORY = 'LIBRARY';
const FORMAT = 1;

/** Разбор файла копии; null — файла нет или он испорчен. */
export function parseCopy(text) {
  if (typeof text !== 'string' || !text) return null;
  let c;
  try {
    c = JSON.parse(text);
  } catch {
    return null;
  }
  if (!c || c.format !== FORMAT || typeof c.at !== 'number' || typeof c.progress !== 'string') return null;
  try {
    const p = JSON.parse(c.progress);
    if (!p || typeof p !== 'object' || typeof p.cards !== 'object') return null;
  } catch {
    return null;
  }
  return { at: c.at, progress: c.progress, pro: c.pro === '1' || c.pro === '0' ? c.pro : null };
}

/** Самая свежая целая копия из прочитанных файлов (тексты; null — файла нет). */
export function latestCopy(texts) {
  let best = null;
  texts.forEach((text, slot) => {
    const c = parseCopy(text);
    if (c && (!best || c.at > best.at)) best = { ...c, slot };
  });
  return best;
}

/**
 * Что вернуть из копии: { progress, pro } — строки для localStorage или null (ничего не трогать).
 * Прогресс — только если в localStorage его нет совсем; статус Pro — только если его нет.
 */
export function restorePlan(local, copy) {
  if (!copy) return { progress: null, pro: null };
  return {
    progress: local.progress == null ? copy.progress : null,
    pro: local.pro == null && copy.pro != null ? copy.pro : null,
  };
}

/** fs — Capacitor Filesystem (readFile / writeFile), storage — localStorage. */
export function createMirror(fs, storage, { now = () => Date.now() } = {}) {
  let next = 0; // в какой файл писать следующую копию
  let last = null; // что записано последним: progress + pro
  let writing = null;
  let again = false;

  const read = (path) => fs.readFile({ path, directory: DIRECTORY, encoding: 'utf8' }).then((r) => r.data, () => null);

  async function load() {
    const texts = await Promise.all(MIRROR_FILES.map(read));
    const best = latestCopy(texts);
    // Следующая запись — в другой файл, чтобы свежая копия осталась целой
    next = best ? (best.slot + 1) % MIRROR_FILES.length : 0;
    if (best) last = best.progress + '\n' + best.pro;
    return best;
  }

  /** При запуске: вернуть прогресс и статус Pro из копии, если их нет в localStorage. */
  async function restore() {
    const copy = await load();
    const plan = restorePlan({ progress: storage.getItem(PROGRESS_KEY), pro: storage.getItem(PRO_KEY) }, copy);
    if (plan.progress != null) storage.setItem(PROGRESS_KEY, plan.progress);
    if (plan.pro != null) storage.setItem(PRO_KEY, plan.pro);
    return { ...plan, at: copy?.at ?? null };
  }

  async function writeOnce() {
    const progress = storage.getItem(PROGRESS_KEY);
    if (progress == null) return; // прогресса ещё нет — пустым не затираем
    const pro = storage.getItem(PRO_KEY);
    const key = progress + '\n' + pro;
    if (key === last) return;
    const path = MIRROR_FILES[next];
    await fs.writeFile({
      path,
      directory: DIRECTORY,
      encoding: 'utf8',
      recursive: true,
      data: JSON.stringify({ format: FORMAT, at: now(), progress, pro }),
    });
    last = key;
    next = (next + 1) % MIRROR_FILES.length;
  }

  /** После сохранения: записать копию. Пока идёт запись, новые просьбы сливаются в одну. */
  function save() {
    if (writing) {
      again = true;
      return writing;
    }
    writing = (async () => {
      try {
        do {
          again = false;
          await writeOnce();
        } while (again);
      } catch (e) {
        console.warn('Native progress copy not saved', e);
      } finally {
        writing = null;
      }
    })();
    return writing;
  }

  return { restore, save, load };
}
