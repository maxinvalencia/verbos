// Точка входа: роутинг, онбординг, service worker.
import { route, startRouter, navigate, render, currentRoute } from './router.js';
import { h, icon, toast, pl, plural } from './ui/dom.js';
import { state, save, loadError, startBackups } from './store.js';
import { applyTheme } from './theme.js';
import { renderToday } from './ui/today.js';
import { renderSession, leaveSession, startDaily } from './ui/session.js';
import { renderVerbs, renderVerb } from './ui/verbs.js';
import { renderTenses, renderTense } from './ui/tenses.js';
import { renderPractice } from './ui/practice.js';
import { renderMore } from './ui/more.js';
import { TENSES } from './data/tenses.js';
import { canRecognize, canSpeak } from './speech.js';
import { EXAMPLE_COUNT } from './data/examples.js';
import { startSync, onSyncStatus } from './sync.js';

applyTheme();

const guard = (fn) => (root, params) => {
  if (!state.onboarded) {
    navigate('#/welcome');
    return undefined;
  }
  return fn(root, params);
};

route('/', guard(renderToday), { tab: 'today' });
route('/session', (root) => {
  renderSession(root);
  return leaveSession;
}, { tab: 'session' });
route('/practice', guard(renderPractice), { tab: 'practice' });
route('/verbs', guard(renderVerbs), { tab: 'verbs' });
route('/verb/:inf', guard(renderVerb), { tab: 'verbs' });
route('/tenses', guard(renderTenses), { tab: 'tenses' });
route('/tense/:id', guard(renderTense), { tab: 'tenses' });
route('/more', guard(renderMore), { tab: 'more' });
route('/welcome', renderWelcome, { tab: 'welcome' });

// Нижняя панель вкладок
const TABS = [
  ['today', '#/', 'home', 'Сегодня'],
  ['practice', '#/practice', 'dumbbell', 'Тренировка'],
  ['verbs', '#/verbs', 'book', 'Глаголы'],
  ['tenses', '#/tenses', 'clock', 'Времена'],
  ['more', '#/more', 'more', 'Ещё'],
];
document.getElementById('tabs').replaceChildren(...TABS.map(([id, href, ic, label]) =>
  h('a', { href, dataset: { tab: id } }, icon(ic, 22), h('span', label))));

// ---------- онбординг ----------
const LEVELS = [
  ['zero', 'Начинаю с нуля', 'Начнём с настоящего времени', ['pres']],
  ['a1', 'Знаю основы (A1)', 'Настоящее, estar + gerundio, прошедшие perfecto и indefinido', ['pres', 'prog', 'perf', 'indef']],
  ['a2', 'Продолжающий (A2–B1)', 'Все времена изъявительного наклонения и императив', ['pres', 'prog', 'perf', 'indef', 'imperf', 'fut', 'imp', 'cond', 'plusc']],
  ['b1', 'Уверенный (B1–B2)', 'Плюс субхунтив', ['pres', 'prog', 'perf', 'indef', 'imperf', 'fut', 'imp', 'cond', 'plusc', 'subj', 'impneg', 'subjperf', 'subjimp']],
];

function renderWelcome(root) {
  if (state.onboarded) {
    navigate('#/');
    return undefined;
  }
  document.body.classList.add('in-session');
  let step = 0;
  let level = 'zero';
  let pace = 5;

  const draw = () => {
    const page = h('div.page.welcome');
    if (step === 0) {
      page.append(
        h('div.logo', 'V'),
        h('h1', 'Verbos'),
        h('p.lead', 'Испанские глаголы — все времена и формы — с помощью интервальных повторений.'),
        h('ul.features',
          h('li', h('b', '392 глагола'), ` по частотности, 16 времён, ${EXAMPLE_COUNT.toLocaleString('ru-RU')} ${plural(EXAMPLE_COUNT, 'пример', 'примера', 'примеров')}`),
          h('li', h('b', 'Алгоритм FSRS'), ' — повторение именно тогда, когда пора'),
          h('li', h('b', 'Пишите, слушайте и говорите'), ' — озвучка и проверка произношения'),
          h('li', h('b', 'Работает офлайн'), ', прогресс на устройстве, экспорт и импорт')),
        h('button.btn.primary.big', { type: 'button', onclick: () => { step = 1; draw(); } }, 'Начать'),
        h('button.link', { type: 'button', onclick: () => importFirst('Вставьте токен в разделе «Синхронизация».') }, 'Синхронизация уже настроена на другом устройстве'),
        h('button.link', { type: 'button', onclick: () => importFirst('Нажмите «Импорт» и выберите файл.') }, 'У меня есть файл прогресса'));
    } else if (step === 1) {
      page.append(
        h('h2', 'Ваш уровень'),
        h('p.muted', 'Определяет, какие времена будут в занятиях сразу. Остальные откроются по мере прогресса.'),
        h('div.choices', LEVELS.map(([id, t, d]) => h('button.choice' + (level === id ? '.on' : ''), { type: 'button', onclick: () => { level = id; draw(); } }, h('b', t), h('small', d)))),
        h('button.btn.primary.big', { type: 'button', onclick: () => { step = 2; draw(); } }, 'Далее'));
    } else if (step === 2) {
      page.append(
        h('h2', 'Темп'),
        h('p.muted', 'Сколько новых глаголов в день? Можно изменить в настройках.'),
        h('div.choices', [[3, 'Спокойно', '~10 минут в день'], [5, 'Стандарт', '~15 минут в день'], [8, 'Интенсивно', '~25 минут в день'], [12, 'Марафон', '40+ минут в день']].map(([n, t, d]) =>
          h('button.choice' + (pace === n ? '.on' : ''), { type: 'button', onclick: () => { pace = n; draw(); } }, h('b', `${pl(n, 'глагол', 'глагола', 'глаголов')} — ${t}`), h('small', d)))),
        h('div.small.muted', canSpeak() ? '🔊 Озвучка доступна. ' : '🔇 Озвучка недоступна в этом браузере. ', canRecognize() ? '🎤 Распознавание речи доступно.' : '🎤 Распознавание речи недоступно — задания на речь будут пропущены.'),
        h('button.btn.primary.big', { type: 'button', onclick: finish }, 'Первое занятие'));
    }
    root.replaceChildren(page);
  };

  function finish() {
    const lv = LEVELS.find((l) => l[0] === level);
    state.unlocked = TENSES.filter((t) => lv[3].includes(t.id)).map((t) => t.id);
    state.settings.newVerbsPerDay = pace;
    state.settings.newCardsPerDay = Math.max(20, pace * 4);
    if (level !== 'zero') for (const t of state.unlocked) if (t !== state.unlocked[0]) state.seenTenses[t] = Date.now();
    state.onboarded = true;
    save(true);
    document.body.classList.remove('in-session');
    startDaily();
  }

  function importFirst(hint) {
    state.onboarded = true;
    save(true);
    document.body.classList.remove('in-session');
    navigate('#/more');
    toast(hint, { ms: 5000 });
  }

  draw();
  return () => document.body.classList.remove('in-session');
}

startRouter();

if (loadError) {
  toast('Сохранённый прогресс не удалось прочитать. Его можно восстановить: «Ещё» → «Резервные копии».', { ms: 0, action: 'Открыть', onAction: () => navigate('#/more') });
}
addEventListener('verbos:save-error', () => {
  toast('Не удалось сохранить прогресс: браузеру не хватает места. Сделайте экспорт («Ещё» → «Экспорт»).', { ms: 0, action: 'Понятно', onAction: () => {} });
});

// Резервные копии; если хранилище оказалось пустым — восстановление из копии
const RESTORED = 'verbos.restored';
startBackups().then((snap) => {
  if (snap) {
    sessionStorage.setItem(RESTORED, String(snap.at));
    history.replaceState(null, '', '#/');
    location.reload();
    return;
  }
  startSync();
}).catch((e) => {
  console.warn('Резервные копии недоступны', e);
  startSync();
});
if (sessionStorage.getItem(RESTORED)) {
  const at = new Date(+sessionStorage.getItem(RESTORED));
  sessionStorage.removeItem(RESTORED);
  toast(`Прогресс восстановлен из резервной копии от ${at.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`, { ms: 6000 });
}

// ---------- синхронизация ----------
// Запускается после резервных копий (см. выше): копия «перед обновлением» успевает сохраниться раньше.
const SYNCED = 'verbos.synced';
const inSession = () => currentRoute()?.tab === 'session';
onSyncStatus((info, out) => {
  if (!out) return;
  if (out.adopted) {
    // Прогресс целиком взят из облака: экраны держат ссылки на старые данные
    if (inSession()) return;
    sessionStorage.setItem(SYNCED, '1');
    history.replaceState(null, '', '#/');
    location.reload();
  } else if (out.merged && currentRoute()?.tab === 'today') render();
});
if (sessionStorage.getItem(SYNCED)) {
  sessionStorage.removeItem(SYNCED);
  toast('Прогресс загружен из облака.', { ms: 5000 });
}

// ---------- service worker и обновления ----------
// На localhost SW не регистрируем, чтобы правки были видны сразу (включить: ?sw)
const devHost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !location.search.includes('sw');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !devHost) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const promptUpdate = (w) => toast('Доступна новая версия', {
      action: 'Обновить',
      ms: 0,
      onAction: () => w.postMessage('skipWaiting'),
    });
    if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(w);
      });
    });
    setInterval(() => reg.update().catch(() => {}), 3600 * 1000);
  }).catch((e) => console.warn('SW не зарегистрирован', e));
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadController) return;
    reloaded = true;
    location.reload();
  });
}

// Просим браузер не удалять данные (особенно важно для iOS)
navigator.storage?.persist?.().catch(() => {});
