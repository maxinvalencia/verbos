// Свободная тренировка: выбор времён, глаголов, упражнений.
import { h, icon, toast } from './dom.js';
import { groupName } from './common.js';
import { VERBS, GROUPS, verbGroups, BY_INF, hasTense } from '../engine/conjugate.js';
import { TENSES } from '../data/tenses.js';
import { state } from '../store.js';
import { buildPractice, isIntroduced, hardestVerbs, unlockedTenses } from '../scheduler.js';
import { canRecognize, canSpeak } from '../speech.js';
import { startSession } from './session.js';
import { t } from '../i18n.js';
import { isLockedVerb, isLockedTense, isPro } from '../pro.js';
import { openPro } from './pro.js';

const cfg = {
  tenses: null,
  verbs: 'learning',
  group: 'e-ie',
  custom: '',
  ex: ['type', 'choice', 'context', 'cloze'],
  count: 20,
};

// Упражнение → ключ подписи
const EX = [
  ['type', 'practice.ex.type'],
  ['choice', 'practice.ex.choice'],
  ['context', 'practice.ex.context'],
  ['cloze', 'practice.ex.cloze'],
  ['build', 'practice.ex.build'],
  ['translate', 'practice.ex.translate'],
  ['listen', 'practice.ex.listen'],
  ['speak', 'practice.ex.speak'],
  ['analyze', 'practice.ex.analyze'],
  ['table', 'practice.ex.table'],
];

function verbPool() {
  switch (cfg.verbs) {
    case 'learning': return VERBS.filter((v) => isIntroduced(v.inf)).map((v) => v.inf);
    case 'hard': return hardestVerbs(30);
    case 'top50': return VERBS.slice(0, 50).map((v) => v.inf);
    case 'group': return VERBS.filter((v) => verbGroups(v.inf).includes(cfg.group)).map((v) => v.inf);
    case 'custom': return cfg.custom.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter((s) => BY_INF[s]);
    default: return VERBS.map((v) => v.inf);
  }
}

// Без Pro закрытые глаголы и времена в тренировку не входят (их отбрасывает и buildPractice);
// «Трудные» и «Все 392» — Pro
const PRO_VERB_OPTS = new Set(['hard', 'all']);
const openTenseIds = (ids) => ids.filter((x) => !isLockedTense(x));

export function renderPractice(root) {
  if (!cfg.tenses) cfg.tenses = openTenseIds(unlockedTenses());
  if (!isPro() && PRO_VERB_OPTS.has(cfg.verbs)) cfg.verbs = 'learning';
  const info = h('div.muted.small');
  const update = () => {
    const vs = verbPool().filter((inf) => !isLockedVerb(inf));
    const ts = openTenseIds(cfg.tenses);
    const n = vs.reduce((s, inf) => s + ts.filter((t) => hasTense(inf, t)).length, 0);
    info.textContent = t('practice.combos', { verbs: t('count.verbs', { n: vs.length }), tenses: t('count.tenses', { n: ts.length }), n });
  };

  // Закрытый вариант: замок, нажатие открывает лист Pro
  const lockedChip = (label) => h('button.chip.locked', { type: 'button', onclick: () => openPro() }, icon('lock', 14), label);

  const toggleChip = (arr, v, label, disabled = false) => (isLockedTense(v) && arr === cfg.tenses ? lockedChip(label) : h('button.chip' + (arr.includes(v) ? '.on' : ''), {
    type: 'button',
    disabled,
    onclick: (e) => {
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1);
      else arr.push(v);
      e.currentTarget.classList.toggle('on');
      update();
    },
  }, label));

  const tenseChips = h('div.chips', TENSES.map((t) => toggleChip(cfg.tenses, t.id, t.es)));
  const quick = h('div.btn-row.wrap.small-btns',
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = openTenseIds(unlockedTenses()); redraw(); } }, t('practice.tenses.learning')),
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = openTenseIds(TENSES.map((x) => x.id)); redraw(); } }, t('practice.tenses.all')),
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = ['indef', 'imperf']; redraw(); } }, 'Indefinido vs Imperfecto'),
    isLockedTense('subj')
      ? h('button.btn.ghost.sm', { type: 'button', onclick: () => openPro() }, icon('lock', 14), t('practice.tenses.subj'))
      : h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = ['subj', 'subjimp']; redraw(); } }, t('practice.tenses.subj')));

  const verbOpts = [['learning', 'practice.verbs.learning'], ['hard', 'practice.verbs.hard'], ['top50', 'practice.verbs.top50'], ['group', 'practice.verbs.group'], ['custom', 'practice.verbs.custom'], ['all', 'practice.verbs.all']];
  const groupSel = h('select.select', { hidden: cfg.verbs !== 'group', onchange: (e) => { cfg.group = e.target.value; update(); } },
    Object.keys(GROUPS).map((k) => h('option', { value: k, selected: cfg.group === k }, groupName(k))));
  const customIn = h('input.search', {
    hidden: cfg.verbs !== 'custom', value: cfg.custom, placeholder: 'tener, hacer, ir', autocapitalize: 'off', spellcheck: 'false',
    oninput: (e) => { cfg.custom = e.target.value; update(); },
  });
  const verbChips = h('div.chips', verbOpts.map(([v, label]) => (!isPro() && PRO_VERB_OPTS.has(v) ? lockedChip(t(label)) : h('button.chip' + (cfg.verbs === v ? '.on' : ''), {
    type: 'button',
    onclick: (e) => {
      cfg.verbs = v;
      verbChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      e.currentTarget.classList.add('on');
      groupSel.hidden = v !== 'group';
      customIn.hidden = v !== 'custom';
      update();
    },
  }, t(label)))));

  const exChips = h('div.chips', EX.map(([v, label]) => toggleChip(cfg.ex, v, t(label), (v === 'speak' && !canRecognize()) || (v === 'listen' && !canSpeak()))));
  const countChips = h('div.chips', [10, 20, 40].map((n) => h('button.chip' + (cfg.count === n ? '.on' : ''), {
    type: 'button',
    onclick: (e) => {
      cfg.count = n;
      countChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      e.currentTarget.classList.add('on');
    },
  }, String(n))));

  const start = () => {
    const verbs = verbPool().filter((inf) => !isLockedVerb(inf));
    const tenses = openTenseIds(cfg.tenses);
    if (!tenses.length) return toast(t('practice.noTenses'));
    if (!verbs.length) return toast(t(cfg.verbs === 'learning' ? 'practice.noLearning' : 'practice.noVerbs'));
    const ex = cfg.ex.filter((x) => !(x === 'speak' && !canRecognize()) && !(x === 'listen' && !canSpeak()));
    const q = buildPractice({ tenses, verbs, count: cfg.count, exercises: ex.length ? ex : ['type'] });
    startSession(q, { mode: 'practice' });
  };

  function redraw() {
    root.replaceChildren();
    renderPractice(root);
  }

  root.append(h('div.page',
    h('h1', t('practice.title')),
    h('p.muted.small', t('practice.text')),
    h('section.card', h('div.card-title', t('practice.tenses')), quick, tenseChips),
    h('section.card', h('div.card-title', t('practice.verbs')), verbChips, groupSel, customIn, info),
    h('section.card', h('div.card-title', t('practice.exercises')), exChips),
    h('section.card', h('div.card-title', t('practice.count')), countChips),
    h('button.btn.primary.big', { type: 'button', onclick: start }, t('practice.start'))));
  update();
}

