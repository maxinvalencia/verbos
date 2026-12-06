// Главная: «Сегодня».
import { h, icon, pl, plural } from './dom.js';
import { progressRing } from './common.js';
import { state, today, streak, save } from '../store.js';
import { sessionStats, nextNewVerbs, unlockSuggestion, counts, unlockedTenses } from '../scheduler.js';
import { startDaily } from './session.js';
import { BY_INF } from '../engine/conjugate.js';
import { TENSE } from '../data/tenses.js';
import { avatarImg } from './avatar.js';
import { syncInfo, syncErrorText, syncNeedsAttention } from '../sync.js';

export function renderToday(root) {
  const d = today();
  const st = sessionStats();
  const sk = streak();
  const c = counts();
  const goal = state.settings.dailyGoal;
  const hasWork = st.due > 0 || st.newVerbs > 0 || st.gaps > 0;
  const next = nextNewVerbs(Math.max(st.newVerbs, 0));

  const av = avatarImg(state.profile.avatar, 52, { animate: true, stopAfter: 8000 });
  const hello = h('div.hello',
    h('a.hello-av', { href: '#/more', 'aria-label': state.profile.avatar ? 'Профиль' : 'Выбрать аватар и имя' }, av),
    h('div.hello-main', h('h1', greeting(state.profile.name)), h('div.muted', `${pl(c.introduced, 'глагол', 'глагола', 'глаголов')} в изучении · ${c.known} ${plural(c.known, 'выучен', 'выучено', 'выучено')}`)),
    h('div.streak' + (sk.todayDone ? '.on' : ''), { title: 'Дней подряд' }, icon('flame', 22), h('b', String(sk.days))));

  const ring = progressRing(d.n, goal, 132, `из ${goal} сегодня`);
  const lines = h('div.today-lines',
    line('Повторить', st.due, 'по расписанию FSRS'),
    line('Новые глаголы', st.newVerbs, `лимит ${state.settings.newVerbsPerDay} в день`),
    line('Новые формы', st.gaps, 'новые времена для знакомых глаголов'));

  const startBtn = hasWork
    ? h('button.btn.primary.big', { type: 'button', onclick: startDaily }, d.n ? 'Продолжить занятие' : 'Начать занятие')
    : h('div.done-box',
      h('div', h('b', '¡Todo listo! '), 'На сегодня всё повторено.'),
      h('div.btn-row',
        h('button.btn.ghost', { type: 'button', onclick: () => { addBonus(); } }, '+5 новых глаголов'),
        h('a.btn.primary', { href: '#/practice' }, 'Свободная тренировка')));

  const main = h('section.card.today-main', h('div.today-top', ring, lines), startBtn);

  const blocks = [hello, main];

  if (next.length) {
    blocks.push(h('section.card',
      h('div.card-title', 'Сегодня познакомитесь'),
      h('div.chips', next.map((inf) => h('a.chip', { href: '#/verb/' + encodeURIComponent(inf) }, h('b', inf), h('small', ' ' + shortRu(BY_INF[inf].ru)))))));
  }

  const sug = unlockSuggestion();
  if (sug) {
    blocks.push(h('section.card.suggest',
      h('div.card-title', icon('star', 18), ' Готовы к новому времени'),
      h('p', h('b', sug.es), ' — ', sug.ru, '. ', sug.what),
      h('a.btn.primary', { href: '#/tense/' + sug.id }, 'Посмотреть и открыть')));
  }

  const sync = syncInfo();
  if (sync.connected && syncNeedsAttention(sync.error)) {
    blocks.push(h('section.card.warn-card',
      h('div.card-title', icon('refresh', 18), ' Синхронизация остановлена'),
      h('p.small', syncErrorText(sync.error)),
      h('a.btn.ghost', { href: '#/more' }, 'К синхронизации')));
  }

  // Удачная синхронизация — тоже копия вне устройства
  const lastExp = Math.max(state.lastExport || state.created, sync.connected ? sync.syncedAt : 0);
  if (c.cards >= 30 && Date.now() - lastExp > 14 * 86400000) {
    blocks.push(h('section.card.warn-card',
      h('div.card-title', icon('download', 18), ' Сохраните резервную копию'),
      h('p.small', 'Прогресс хранится только на этом устройстве. Включите синхронизацию или сделайте экспорт — так его не потерять при очистке браузера.'),
      h('a.btn.ghost', { href: '#/more' }, 'К синхронизации и экспорту')));
  }

  const unlocked = unlockedTenses().map((t) => TENSE[t].es);
  blocks.push(h('section.card.small-card',
    h('div.card-title', 'Времена в занятиях'),
    h('div.chips', unlocked.map((t) => h('span.chip.small', t))),
    h('a.link', { href: '#/tenses' }, 'Все времена →')));

  root.append(h('div.page', blocks));

  function line(label, n, hint) {
    return h('div.tl', h('b', String(n)), h('div', h('div', label), h('small.muted', hint)));
  }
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

const shortRu = (s) => s.split(/[;,(]/)[0].trim();
