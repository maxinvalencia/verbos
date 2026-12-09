// Точка входа: язык, роутинг, онбординг, service worker.
import { route, startRouter, navigate, render, currentRoute } from './router.js';
import { h, icon, toast } from './ui/dom.js';
import { state, save, loadError, startBackups } from './store.js';
import { applyTheme } from './theme.js';
import { renderToday } from './ui/today.js';
import { renderSession, leaveSession, startDaily, startSession } from './ui/session.js';
import { buildSession } from './scheduler.js';
import { renderVerbs, renderVerb } from './ui/verbs.js';
import { renderTenses, renderTense } from './ui/tenses.js';
import { renderPractice } from './ui/practice.js';
import { renderMore } from './ui/more.js';
import { renderAchievements } from './ui/achievements.js';
import { TENSES } from './data/tenses.js';
import { canRecognize, canSpeak } from './speech.js';
import { startSync, onSyncStatus } from './sync.js';
import { applyTestSwitch, onProChange, isLockedTense } from './pro.js';
import { proBadge } from './ui/pro.js';
import { isNative } from './platform.js';
import { leaveOldHome, arriveFromOldHome } from './move.js';
import {
  t, setLang, getLang, detectLang, onLangChange, localeCodes, LOCALES, fmtDateTime,
} from './i18n.js';

// Веб-версия переехала на сайт студии: старый адрес отправляет туда вместе с прогрессом (js/move.js)
if (await leaveOldHome()) await new Promise(() => {});
const moved = await arriveFromOldHome();

// Язык интерфейса свой у каждого устройства; при первом запуске — по языкам браузера.
// Записывается вместе с прогрессом при ближайшем сохранении.
const browserLangs = () => (navigator.languages?.length ? navigator.languages : [navigator.language]);
if (!state.settings.lang) state.settings.lang = detectLang(browserLangs());
// Языка нет в этой версии (выбран в более новой) — показываем по браузеру, настройку не трогаем.
// Файлы языка не загрузились (без сети, а в офлайн-кэше другой язык) — первый язык, который загрузится;
// настройка остаётся, и при следующем запуске с сетью язык будет выбранный.
async function startLang(code) {
  for (const c of [code, ...localeCodes().filter((x) => x !== code)]) {
    try {
      return await setLang(c);
    } catch (e) {
      console.warn(`Language ${c} not loaded`, e);
    }
  }
  throw new Error('No language loaded');
}
await startLang(LOCALES[state.settings.lang] ? state.settings.lang : detectLang(browserLangs()));

applyTheme();
// Тестовый переключатель Pro в веб-версии: ?pro=0 | ?pro=1 | ?pro=default (js/pro.js)
applyTestSwitch();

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
route('/achievements', guard(renderAchievements), { tab: 'more' });
route('/welcome', renderWelcome, { tab: 'welcome' });

// Нижняя панель вкладок
const TABS = [
  ['today', '#/', 'home', 'tabs.today'],
  ['practice', '#/practice', 'dumbbell', 'tabs.practice'],
  ['verbs', '#/verbs', 'book', 'tabs.verbs'],
  ['tenses', '#/tenses', 'clock', 'tabs.tenses'],
  ['more', '#/more', 'more', 'tabs.more'],
];

// Всё, что вне экранов: язык документа, заголовок, панель вкладок
function applyLanguage() {
  document.documentElement.lang = getLang();
  document.title = t('app.title');
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.description'));
  const tabs = document.getElementById('tabs');
  tabs.setAttribute('aria-label', t('app.sections'));
  tabs.replaceChildren(...TABS.map(([id, href, ic, key]) =>
    h('a', { href, dataset: { tab: id } }, icon(ic, 22), h('span', t(key)))));
}
applyLanguage();
// Язык сменили: экран перерисовывается на месте
onLangChange(() => {
  applyLanguage();
  render();
});

// Pro куплен или восстановлен: экран перерисовывается, всё открывается без перезагрузки.
// Занятие не трогаем — оно перестроится само при следующем запуске.
onProChange(() => {
  if (currentRoute()?.tab !== 'session') render();
});

// ---------- онбординг ----------
// Сначала дело: «Начать» сразу открывает короткое знакомство — два первых глагола (TASTE_SIZE новых карточек).
// Вопросы об уровне и темпе — после него; до ответа на них приложение считается не настроенным (onboarded).
const TASTE_SIZE = 4;
// Знакомство уже было (в том числе в прошлый запуск): продолжаем с вопросов
const tasted = () => Object.keys(state.verbs).length > 0;
const LEVELS = [
  ['zero', 'welcome.level.zero', 'welcome.level.zero.hint', ['pres']],
  ['a1', 'welcome.level.a1', 'welcome.level.a1.hint', ['pres', 'prog', 'perf', 'indef']],
  ['a2', 'welcome.level.a2', 'welcome.level.a2.hint', ['pres', 'prog', 'perf', 'indef', 'imperf', 'fut', 'imp', 'cond', 'plusc']],
  ['b1', 'welcome.level.b1', 'welcome.level.b1.hint', ['pres', 'prog', 'perf', 'indef', 'imperf', 'fut', 'imp', 'cond', 'plusc', 'subj', 'impneg', 'subjperf', 'subjimp']],
];
const PACES = [
  [3, 'welcome.pace.calm', 'welcome.pace.calm.hint'],
  [5, 'welcome.pace.standard', 'welcome.pace.standard.hint'],
  [8, 'welcome.pace.intense', 'welcome.pace.intense.hint'],
  [12, 'welcome.pace.marathon', 'welcome.pace.marathon.hint'],
];

// Выбор языка на первом экране — только если есть из чего выбирать
function langPicker() {
  if (localeCodes().length < 2) return null;
  return h('select.select', {
    'aria-label': t('more.settings.language'),
    onchange: (e) => {
      const prev = state.settings.lang;
      state.settings.lang = e.target.value;
      // Без сети файлов нового языка может не быть: остаётся прежний
      setLang(e.target.value).catch(() => {
        state.settings.lang = prev;
        e.target.value = getLang();
        toast(t('more.settings.language.error'));
      });
    },
  }, localeCodes().map((c) => h('option', { value: c, selected: c === getLang() }, LOCALES[c].name)));
}

function renderWelcome(root) {
  if (state.onboarded) {
    navigate('#/');
    return undefined;
  }
  document.body.classList.add('in-session');
  let step = tasted() ? 1 : 0;
  let level = 'zero';
  let pace = 5;

  const draw = () => {
    const page = h('div.page.welcome');
    if (step === 0) {
      page.append(...[
        langPicker(),
        h('div.logo', 'V'),
        h('h1', 'Verbos'),
        h('p.lead', t('welcome.lead')),
        h('button.btn.primary.big', { type: 'button', onclick: () => startSession(buildSession(TASTE_SIZE), { mode: 'first' }) }, t('welcome.start')),
        // В магазинной сборке подключать нечего: iCloud (iOS) и резервная копия Android возвращают прогресс сами
        isNative() ? null : h('button.link', { type: 'button', onclick: () => importFirst(t('welcome.haveSync.hint')) }, t('welcome.haveSync')),
        h('button.link', { type: 'button', onclick: () => importFirst(t('welcome.haveFile.hint')) }, t('welcome.haveFile')),
      ].filter(Boolean));
    } else if (step === 1) {
      page.append(
        h('h2', t('welcome.level.title')),
        h('p.muted', t('welcome.level.text')),
        // Уровень с временами из Pro без покупки: метка Pro (откроются только бесплатные времена)
        h('div.choices', LEVELS.map(([id, name, hint, tenses]) => h('button.choice' + (level === id ? '.on' : ''), { type: 'button', onclick: () => { level = id; draw(); } },
          h('b', t(name), tenses.some(isLockedTense) ? [' ', proBadge()] : null), h('small', t(hint))))),
        h('button.btn.primary.big', { type: 'button', onclick: () => { step = 2; draw(); } }, t('common.next')));
    } else if (step === 2) {
      page.append(
        h('h2', t('welcome.pace.title')),
        h('p.muted', t('welcome.pace.text')),
        h('div.choices', PACES.map(([n, name, hint]) =>
          h('button.choice' + (pace === n ? '.on' : ''), { type: 'button', onclick: () => { pace = n; draw(); } }, h('b', t('welcome.pace.option', { verbs: t('count.verbs', { n }), name: t(name) })), h('small', t(hint))))),
        h('div.small.muted', t('welcome.speech', {
          tts: t(canSpeak() ? 'welcome.speech.tts' : 'welcome.speech.noTts'),
          recog: t(canRecognize() ? 'welcome.speech.recog' : 'welcome.speech.noRecog'),
        })),
        h('button.btn.primary.big', { type: 'button', onclick: finish }, t('welcome.firstSession')));
    }
    root.replaceChildren(page);
  };

  function finish() {
    const lv = LEVELS.find((l) => l[0] === level);
    // Без Pro — только бесплатные времена выбранного уровня
    state.unlocked = TENSES.filter((t) => lv[3].includes(t.id) && !isLockedTense(t.id)).map((t) => t.id);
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
  toast(t('app.loadError'), { ms: 0, action: t('app.loadError.open'), onAction: () => navigate('#/more') });
}
addEventListener('verbos:save-error', () => {
  toast(t('app.saveError'), { ms: 0, action: t('app.saveError.ok'), onAction: () => {} });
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
  console.warn('Backups unavailable', e);
  startSync();
});
if (moved) toast(t('app.moved'), { ms: 6000 });
if (sessionStorage.getItem(RESTORED)) {
  const at = new Date(+sessionStorage.getItem(RESTORED));
  sessionStorage.removeItem(RESTORED);
  toast(t('app.restored', { date: fmtDateTime(at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) }), { ms: 6000 });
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
  toast(t('app.synced'), { ms: 5000 });
}

// ---------- service worker и обновления ----------
// На localhost SW не регистрируем, чтобы правки были видны сразу (включить: ?sw).
// В магазинной сборке тоже: файлы приложения уже лежат в нём, а обновления приходят через магазин.
const devHost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !location.search.includes('sw');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !devHost && !isNative()) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const promptUpdate = (w) => toast(t('app.update'), {
      action: t('app.update.action'),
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
  }).catch((e) => console.warn('Service worker not registered', e));
  // Данные языка кэшируются только для выбранного языка: сообщаем его при запуске и после смены
  const cacheLang = () => navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ lang: getLang() }));
  cacheLang();
  onLangChange(cacheLang);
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
