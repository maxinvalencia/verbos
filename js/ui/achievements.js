// Достижения: экран со всеми, карточка в статистике («Ещё») и блок новых в итогах занятия.
// Логика и список — в js/achievements.js.
import { h, icon } from './dom.js';
import { bar } from './common.js';
import { state, save } from '../store.js';
import { achievements, grantAchievements, TENSE_NEED, KNOWN_S } from '../achievements.js';
import { TENSE } from '../data/tenses.js';
import { t, fmtDate } from '../i18n.js';

const GROUPS = [
  ['started', 'ach.group.started', ''],
  ['verbs', 'ach.group.verbs', 'ach.group.verbs.hint'],
  ['forms', 'ach.group.forms', 'ach.group.forms.hint'],
  ['tenses', 'ach.group.tenses', 'ach.group.tenses.hint'],
  ['levels', 'ach.group.levels', 'ach.group.levels.hint'],
];
const TITLES = { started: 'ach.started', verbs: 'ach.verbs', forms: 'ach.forms' };

/** Название достижения: у времени — его испанское название. */
export function achTitle(a) {
  if (a.group === 'tenses') return TENSE[a.tense].es;
  if (a.group === 'levels') return t('ach.level', { lvl: a.lvl });
  return t(TITLES[a.group], { n: a.n });
}

/**
 * Записать достижения, условие которых выполнено. Возвращает только что полученные.
 * Экраны зовут это молча; итоги занятия — чтобы показать новые.
 */
export function syncAchievements() {
  const fresh = grantAchievements(state);
  if (fresh.length) save();
  return fresh;
}

// Значок: число ступени, уровень или часы у времени
function medal(a, size = '') {
  const mark = a.group === 'tenses' ? icon('clock', size ? 18 : 24) : a.group === 'levels' ? a.lvl : String(a.n);
  return h('div.ach-medal' + (size ? '.' + size : '') + (a.at ? '.on' : ''), mark);
}

function tile(a) {
  return h('div.ach' + (a.at ? '.on' : ''),
    medal(a),
    h('div.ach-name', achTitle(a)),
    a.at
      ? h('small.muted', fmtDate(a.at, { day: 'numeric', month: 'short', year: 'numeric' }))
      : [bar(a.have / a.n), h('small.muted', `${a.have} / ${a.n}`)]);
}

export function renderAchievements(root) {
  syncAchievements();
  const list = achievements(state);
  const got = list.filter((a) => a.at).length;
  root.append(h('div.page',
    h('div.verb-head',
      h('a.icon-btn', { href: '#/more', 'aria-label': t('common.back') }, icon('back')),
      h('div', h('h1', t('ach.title')), h('div.muted', t('ach.count', { have: got, total: list.length })))),
    GROUPS.map(([group, title, hint]) => h('section.card',
      h('div.card-title', t(title)),
      hint ? h('p.small.muted', t(hint, { n: TENSE_NEED, days: KNOWN_S })) : null,
      h('div.ach-grid' + (group === 'tenses' || group === 'levels' ? '.wide' : ''), list.filter((a) => a.group === group).map(tile))))));
}

// Ближайшее: неполученное с наибольшей долей сделанного (при равенстве — первое по порядку показа)
function nearest(list) {
  let best = null;
  for (const a of list) if (!a.at && (!best || a.have / a.n > best.have / best.n)) best = a;
  return best;
}

/** Карточка в статистике: сколько получено, последние и ближайшее. */
export function achievementsCard() {
  syncAchievements();
  const list = achievements(state);
  const got = list.filter((a) => a.at).sort((a, b) => b.at - a.at);
  const next = nearest(list);
  return h('section.card',
    h('div.card-title', icon('star', 18), ' ' + t('ach.title'), h('small.muted.ach-count', t('ach.count', { have: got.length, total: list.length }))),
    // Последние полученные — названиями: одни числа на значках («10» и «10») не различить
    got.length ? h('div.chips', got.slice(0, 3).map((a) => h('span.chip.small.ach-chip', achTitle(a)))) : null,
    next ? h('div.ach-next',
      h('div.small', t('ach.next', { name: achTitle(next) })),
      h('div.ach-prog', bar(next.have / next.n), h('small.muted', `${next.have} / ${next.n}`))) : null,
    h('a.link', { href: '#/achievements' }, t('ach.all')));
}

/** Блок в итогах занятия: только что полученные достижения (не больше трёх, остальные — числом). */
export function newAchievementsBlock(fresh) {
  if (!fresh.length) return null;
  const rest = fresh.length - 3;
  return h('div.sum-ach',
    h('div.sum-streak-head', icon('star', 22), h('b', t(fresh.length === 1 ? 'ach.new.one' : 'ach.new.many'))),
    fresh.slice(0, 3).map((a) => h('div.ach-row', medal(a, 'sm'), h('span', achTitle(a)))),
    rest > 0 ? h('div.small.muted', t('ach.more', { n: rest })) : null,
    h('a.link', { href: '#/achievements' }, t('ach.all')));
}
