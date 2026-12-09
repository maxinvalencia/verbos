// Итог недели: карточка с цифрами прошедшей недели — на «Сегодня» (пока её не закрыли) и в статистике («Ещё»).
// Расчёт — в js/weekly.js. Самое трудное время берётся из журнала ответов и дорисовывается, когда журнал прочитан.
import { h, icon } from './dom.js';
import { state } from '../store.js';
import { logRange } from '../log.js';
import { weekSummary, lastWeekStart, growth, hardestTense } from '../weekly.js';
import { TENSE } from '../data/tenses.js';
import { VERBS, hasTense } from '../engine/conjugate.js';
import { buildPractice, isActive } from '../scheduler.js';
import { startSession } from './session.js';
import { t, tn, intlLocale } from '../i18n.js';
import { isPro, isLockedTense, isLockedVerb } from '../pro.js';
import { openPro } from './pro.js';

// Какую неделю (ключ её понедельника) уже закрыли на «Сегодня»: настройка устройства, в прогресс не попадает
const SEEN_KEY = 'verbos.weekSeen';
const seen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) || '';
  } catch {
    return '';
  }
};
const markSeen = (key) => {
  try {
    localStorage.setItem(SEEN_KEY, key);
  } catch { /* не страшно: карточка покажется ещё раз */ }
};

function rangeText(from, to) {
  const f = new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short' });
  const last = new Date(to - 1); // воскресенье
  return typeof f.formatRange === 'function' ? f.formatRange(new Date(from), last) : `${f.format(new Date(from))} – ${f.format(last)}`;
}

const tenseOf = (id) => (id.startsWith('c:') ? id.split(':')[2] : '');

// Короткая тренировка самого трудного времени на изучаемых глаголах
function practiceTense(id) {
  const verbs = VERBS.filter((v) => isActive(v.inf) && !isLockedVerb(v.inf) && hasTense(v.inf, id)).map((v) => v.inf);
  if (!verbs.length) return;
  startSession(buildPractice({ tenses: [id], verbs, count: 10, exercises: ['type', 'choice'] }), { mode: 'practice' });
}

/**
 * Карточка итога прошедшей недели или null, если на той неделе не занимались.
 * dismissable — с крестиком (на «Сегодня»): закрытую неделю больше не показываем.
 */
export function weeklyCard({ dismissable = false, now = Date.now() } = {}) {
  const monday = lastWeekStart(now);
  const w = weekSummary(state.days, monday);
  if (!w.n) return null;
  if (dismissable && seen() >= w.key) return null;
  const prev = weekSummary(state.days, lastWeekStart(monday.getTime()));
  const up = growth(w, prev);
  const stat = (v, label) => h('div.stat', h('b', String(v)), h('small', label));
  const hard = h('div.weekly-hard');
  const card = h('section.card.weekly-card',
    h('div.pro-head',
      h('div.card-title', t('weekly.title'), h('small.muted.ach-count', rangeText(w.from, w.to))),
      dismissable ? h('button.icon-btn', {
        type: 'button', 'aria-label': t('weekly.hide'), title: t('weekly.hide'),
        onclick: () => { markSeen(w.key); card.remove(); },
      }, icon('close')) : null),
    h('div.stats-row',
      stat(w.n, t('session.summary.answers')),
      stat(w.acc + '%', t('session.summary.correct')),
      stat(`${w.active}/7`, t('weekly.days')),
      stat(w.newV, t('weekly.newVerbs'))),
    up ? h('p.small', t('weekly.up', { pct: up })) : null,
    hard);

  logRange(w.from, w.to).then((rows) => {
    const worst = hardestTense(rows, tenseOf);
    const parts = [];
    if (worst && TENSE[worst.id]) {
      parts.push(h('p.small', tn('weekly.hard', { tense: TENSE[worst.id].es, pct: worst.acc })));
      if (!isLockedTense(worst.id)) parts.push(h('button.btn.ghost.sm', { type: 'button', onclick: () => practiceTense(worst.id) }, t('weekly.practice')));
    }
    // Точность по всем временам и упражнениям — в Pro: здесь видно одно время, остальное — по ссылке.
    // В статистике ниже уже есть карточка Pro, там вторая ссылка не нужна
    if (dismissable && !isPro() && rows.length) parts.push(h('button.link', { type: 'button', onclick: () => openPro() }, t('weekly.pro')));
    hard.replaceChildren(...parts);
  }).catch(() => { /* журнал недоступен: карточка остаётся без строки о трудном времени */ });
  return card;
}
