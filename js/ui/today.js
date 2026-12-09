// Главная: «Сегодня».
import { h, icon, dialog, toast } from './dom.js';
import { progressRing, syncErrorText, bar } from './common.js';
import { state, today, streak, save, dayQuota, FREEZE_MAX, FREEZE_EVERY } from '../store.js';
import { sessionStats, nextNewVerbs, unlockSuggestion, counts, unlockedTenses, freeVerbsDone, gapCards, settleDay } from '../scheduler.js';
import { startDaily } from './session.js';
import { TENSE } from '../data/tenses.js';
import { meaning, tenseText } from '../data/lang.js';
import { avatarImg } from './avatar.js';
import { syncInfo, syncNeedsAttention } from '../sync.js';
import { t, tn } from '../i18n.js';
import {
  isLockedTense, isPro, PRO_VERB_COUNT, PRO_TENSE_COUNT, showProHint, proHintHidden, hideProHint, canTrial,
} from '../pro.js';
import { openPro, proCard, proBadge } from './pro.js';
import { goalState, goalOptions } from '../streak-goal.js';
import { syncAchievements } from './achievements.js';
import { weeklyCard } from './weekly.js';

// Окно серии: сколько дней, когда день засчитывается, заморозки
function streakInfo(sk) {
  const p = (...c) => h('p.small', ...c);
  dialog({
    title: t('freeze.title', { n: sk.days }),
    content: h('div.streak-info',
      p(t('freeze.rule', { n: dayQuota() })),
      p(icon('snow', 16), ' ', t('freeze.stock', { n: sk.freezes, max: FREEZE_MAX }), ' ',
        sk.toNext ? t('freeze.next', { n: sk.toNext }) : t('freeze.full')),
      p(t('freeze.how', { n: FREEZE_EVERY }))),
  });
}

// Заморозка сработала: сообщаем один раз за каждый замороженный день. Последний показанный день — настройка
// устройства (в прогресс не попадает: на другом устройстве сообщение покажется тоже)
const FREEZE_SEEN_KEY = 'verbos.freezeSeen';
function freezeNotice(sk) {
  const last = sk.frozen[sk.frozen.length - 1];
  if (!last) return;
  let seen = '';
  try {
    seen = localStorage.getItem(FREEZE_SEEN_KEY) || '';
  } catch { /* хранилище недоступно — покажем */ }
  if (last <= seen) return;
  try {
    localStorage.setItem(FREEZE_SEEN_KEY, last);
  } catch { /* не страшно: покажем ещё раз */ }
  toast(t('freeze.saved'));
}

export function renderToday(root) {
  // Всё на сегодня сделано — день засчитан в серию, даже если ответов меньше нормы
  settleDay();
  // Достижения, заработанные не в занятии (импорт, другое устройство, обновление), записываются молча
  syncAchievements();
  const d = today();
  const st = sessionStats();
  const sk = streak();
  const c = counts();
  const goal = state.settings.dailyGoal;
  const hasWork = st.due > 0 || st.newVerbs > 0 || st.gaps > 0;
  const next = nextNewVerbs(Math.max(st.newVerbs, 0));
  // Без Pro бесплатные глаголы кончились: вместо новых глаголов — предложение Pro
  const verbsDone = freeVerbsDone();

  const av = avatarImg(state.profile.avatar, 52, { animate: true, stopAfter: 8000 });
  const hello = h('div.hello',
    h('a.hello-av', { href: '#/more', 'aria-label': t(state.profile.avatar ? 'today.profile' : 'today.profile.empty') }, av),
    h('div.hello-main', h('h1', greeting(state.profile.name)), h('div.muted', t('today.summary', { learning: t('count.verbs', { n: c.introduced }), known: t('today.known', { n: c.known }) }))),
    h('button.streak' + (sk.todayDone ? '.on' : ''), {
      type: 'button', title: t('today.streak'), onclick: () => streakInfo(sk),
      // Без имени экранный диктор читает «5 2, кнопка»
      'aria-label': t('freeze.title', { n: sk.days }) + (sk.freezes ? '. ' + t('freeze.stock', { n: sk.freezes, max: FREEZE_MAX }) : ''),
    },
      icon('flame', 22), h('b', String(sk.days)),
      sk.freezes ? h('span.streak-freeze', icon('snow', 18), h('b', String(sk.freezes))) : null));
  freezeNotice(sk);

  const ring = progressRing(d.n, goal, 132, t('today.goal', { goal }));
  const lines = h('div.today-lines',
    line(t('today.due'), st.due, t('today.due.hint')),
    line(t('today.newVerbs'), st.newVerbs, t('today.newVerbs.hint', { n: state.settings.newVerbsPerDay })),
    line(t('today.newForms'), st.gaps, t('today.newForms.hint')));

  const startBtn = hasWork
    ? h('button.btn.primary.big', { type: 'button', onclick: startDaily }, t(d.n ? 'today.continue' : 'today.start'))
    : h('div.done-box',
      h('div', tn('today.allDone')),
      h('div.btn-row',
        verbsDone && !gapCards(1).length
          ? h('button.btn.ghost', { type: 'button', onclick: () => openPro() }, t('pro.more'))
          : h('button.btn.ghost', { type: 'button', onclick: () => { addBonus(); } }, t('today.bonus')),
        h('a.btn.primary', { href: '#/practice' }, t('today.practice'))));

  const main = h('section.card.today-main', h('div.today-top', ring, lines), startBtn);

  const blocks = [hello, main];

  // Карточка Pro после первого удачного занятия — пока её не закрыли. Если ниже уже есть другая карточка Pro
  // (бесплатные глаголы кончились, следующее время закрыто), вторую подряд не показываем.
  const sugTense = unlockSuggestion();
  const otherPro = (!next.length && verbsDone) || (sugTense && isLockedTense(sugTense.id));
  if (!otherPro && showProHint({ pro: isPro(), days: state.days, hidden: proHintHidden() })) {
    const hint = h('section.card.pro-card.pro-hint',
      h('div.pro-head',
        h('div.card-title', icon('star', 18), ' ' + t('pro.title')),
        h('button.icon-btn', { type: 'button', 'aria-label': t('pro.hint.hide'), title: t('pro.hint.hide'), onclick: () => { hideProHint(); hint.remove(); } }, icon('close'))),
      h('p.small', t('pro.hint.text', { verbs: t('count.verbs', { n: PRO_VERB_COUNT }), tenses: t('count.tenses', { n: PRO_TENSE_COUNT }) })),
      h('button.btn.ghost', { type: 'button', onclick: () => openPro() }, t('pro.more')));
    blocks.push(hint);
  }

  if (next.length) {
    blocks.push(h('section.card',
      h('div.card-title', t('today.next')),
      h('div.chips', next.map((inf) => h('a.chip', { href: '#/verb/' + encodeURIComponent(inf) }, h('b', inf), h('small', ' ' + shortMeaning(meaning(inf))))))));
  } else if (verbsDone) {
    blocks.push(proCard(t('today.proVerbs'), t('today.proVerbs.text', { verbs: t('count.verbs', { n: PRO_VERB_COUNT }) })));
  }

  // Следующее время закрыто (без Pro): вместо «Посмотреть и открыть» — лист покупки
  const sug = unlockSuggestion();
  if (sug) {
    const locked = isLockedTense(sug.id);
    blocks.push(h('section.card.suggest',
      h('div.card-title', icon('star', 18), ' ' + t('today.suggest'), locked ? proBadge() : null),
      h('p', tn('today.suggest.text', { name: sug.es, gloss: tenseText(sug.id).name, what: tenseText(sug.id).what })),
      locked ? h('p.small.muted', t('today.suggest.pro')) : null,
      locked
        ? h('div.btn-row',
          h('button.btn.primary', { type: 'button', onclick: () => openPro() }, t('pro.more')),
          // Пробная тренировка — на странице времени (одна на каждое закрытое время)
          canTrial(sug.id) ? h('a.btn.ghost', { href: '#/tense/' + sug.id }, t('pro.trial.try')) : null)
        : h('a.btn.primary', { href: '#/tense/' + sug.id }, t('today.suggest.open'))));
  }

  const sync = syncInfo();
  if (sync.connected && syncNeedsAttention(sync.error)) {
    blocks.push(h('section.card.warn-card',
      h('div.card-title', icon('refresh', 18), ' ' + t('today.syncStopped')),
      h('p.small', syncErrorText(sync.error)),
      h('a.btn.ghost', { href: '#/more' }, t('today.syncStopped.open'))));
  }

  // Удачная синхронизация — тоже копия вне устройства
  const lastExp = Math.max(state.lastExport || state.created, sync.connected ? sync.syncedAt : 0);
  if (c.cards >= 30 && Date.now() - lastExp > 14 * 86400000) {
    blocks.push(h('section.card.warn-card',
      h('div.card-title', icon('download', 18), ' ' + t('today.backup')),
      h('p.small', t('today.backup.text')),
      h('a.btn.ghost', { href: '#/more' }, t('today.backup.open'))));
  }

  // Цель серии — третьей карточкой, сразу после главной
  const goalCard = streakGoalCard(sk.days);
  if (goalCard) blocks.splice(2, 0, goalCard);
  // Итог прошедшей недели — сразу после главной, пока его не закрыли
  const weekly = weeklyCard({ dismissable: true });
  if (weekly) blocks.splice(2, 0, weekly);

  const unlocked = unlockedTenses().map((t) => TENSE[t].es);
  blocks.push(h('section.card.small-card',
    h('div.card-title', t('today.tenses')),
    h('div.chips', unlocked.map((name) => h('span.chip.small', name))),
    h('a.link', { href: '#/tenses' }, t('today.tenses.all'))));

  root.append(h('div.page', blocks));

  function line(label, n, hint) {
    return h('div.tl', h('b', String(n)), h('div', h('div', label), h('small.muted', hint)));
  }
}

// Цель серии: нет цели — выбрать; идёт — «день X из N» и полоска; взята — поздравление и следующая.
// Серия прервалась — цель остаётся, отсчёт от текущей серии. editing — показать варианты, чтобы сменить цель.
function streakGoalCard(days, editing = false) {
  const g = goalState(state.streakGoal, days);
  if (g.kind === 'none' && days < 1) return null;
  const card = h('section.card.goal-card', h('div.card-title', icon('flame', 18), ' ' + t('streak.goal.title')));
  const redraw = (edit) => card.replaceWith(streakGoalCard(days, edit) || '');
  const choose = (n) => {
    state.streakGoal = { days: n, at: Date.now() };
    save();
    redraw(false);
  };
  const options = () => h('div.chips.goal-opts', goalOptions(days).map((n) =>
    h('button.chip' + (n === g.days ? '.on' : ''), { type: 'button', onclick: () => choose(n) }, t('count.days', { n }))));
  if (g.kind === 'none') card.append(h('p.small', t('streak.goal.pick')), options());
  else if (g.kind === 'done') {
    card.append(h('p', h('b', t('streak.goal.reached', { days: t('count.days', { n: g.days }) }))), h('p.small.muted', t('streak.goal.next')), options());
  } else {
    card.append(h('div', t('streak.goal.day', { x: g.current, n: g.days })), bar(g.frac));
    card.append(editing ? options() : h('button.link', { type: 'button', onclick: () => redraw(true) }, t('streak.goal.change')));
  }
  return card;
}

// Разовый бонус на сегодня: ещё 5 новых глаголов (лимит в настройках не меняется)
function addBonus() {
  const d = today();
  d.bonusV = (d.bonusV || 0) + 5;
  d.bonusC = (d.bonusC || 0) + 10;
  save();
  startDaily();
}

function greeting(name = '') {
  const hr = new Date().getHours();
  const g = hr < 5 ? 'Buenas noches' : hr < 12 ? 'Buenos días' : hr < 20 ? 'Buenas tardes' : 'Buenas noches';
  return name ? `¡${g}, ${name}!` : `¡${g}!`;
}

const shortMeaning = (s) => s.split(/[;,(]/)[0].trim();
