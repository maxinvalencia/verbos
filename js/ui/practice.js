// Свободная тренировка: выбор времён, глаголов, упражнений.
import { h, pl, toast } from './dom.js';
import { VERBS, GROUPS, verbGroups, BY_INF, hasTense } from '../engine/conjugate.js';
import { TENSES } from '../data/tenses.js';
import { state } from '../store.js';
import { buildPractice, isIntroduced, hardestVerbs, unlockedTenses } from '../scheduler.js';
import { canRecognize, canSpeak } from '../speech.js';
import { startSession } from './session.js';

const cfg = {
  tenses: null,
  verbs: 'learning',
  group: 'e-ie',
  custom: '',
  ex: ['type', 'choice', 'context', 'cloze'],
  count: 20,
};

const EX = [
  ['type', 'Ввод формы'],
  ['choice', 'Выбор из 4'],
  ['context', 'Контекст'],
  ['cloze', 'Примеры'],
  ['build', 'Сборка фразы'],
  ['translate', 'Перевод фразы'],
  ['listen', 'Диктант'],
  ['speak', 'Речь'],
  ['analyze', 'Узнать форму'],
  ['table', 'Вся таблица'],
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

export function renderPractice(root) {
  if (!cfg.tenses) cfg.tenses = unlockedTenses();
  const info = h('div.muted.small');
  const update = () => {
    const vs = verbPool();
    const n = vs.reduce((s, inf) => s + cfg.tenses.filter((t) => hasTense(inf, t)).length, 0);
    info.textContent = `${pl(vs.length, 'глагол', 'глагола', 'глаголов')} × ${pl(cfg.tenses.length, 'время', 'времени', 'времён')} = ${n} комбинаций`;
  };

  const toggleChip = (arr, v, label, disabled = false) => h('button.chip' + (arr.includes(v) ? '.on' : ''), {
    type: 'button',
    disabled,
    onclick: (e) => {
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1);
      else arr.push(v);
      e.currentTarget.classList.toggle('on');
      update();
    },
  }, label);

  const tenseChips = h('div.chips', TENSES.map((t) => toggleChip(cfg.tenses, t.id, t.es)));
  const quick = h('div.btn-row.wrap.small-btns',
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = unlockedTenses(); redraw(); } }, 'Изучаемые'),
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = TENSES.map((t) => t.id); redraw(); } }, 'Все'),
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = ['indef', 'imperf']; redraw(); } }, 'Indefinido vs Imperfecto'),
    h('button.btn.ghost.sm', { type: 'button', onclick: () => { cfg.tenses = ['subj', 'subjimp']; redraw(); } }, 'Субхунтив'));

  const verbOpts = [['learning', 'Изучаемые'], ['hard', 'Трудные'], ['top50', 'Топ-50'], ['group', 'Группа'], ['custom', 'Свой список'], ['all', 'Все 392']];
  const groupSel = h('select.select', { hidden: cfg.verbs !== 'group', onchange: (e) => { cfg.group = e.target.value; update(); } },
    Object.entries(GROUPS).map(([k, v]) => h('option', { value: k, selected: cfg.group === k }, v)));
  const customIn = h('input.search', {
    hidden: cfg.verbs !== 'custom', value: cfg.custom, placeholder: 'tener, hacer, ir', autocapitalize: 'off', spellcheck: 'false',
    oninput: (e) => { cfg.custom = e.target.value; update(); },
  });
  const verbChips = h('div.chips', verbOpts.map(([v, label]) => h('button.chip' + (cfg.verbs === v ? '.on' : ''), {
    type: 'button',
    onclick: (e) => {
      cfg.verbs = v;
      verbChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      e.currentTarget.classList.add('on');
      groupSel.hidden = v !== 'group';
      customIn.hidden = v !== 'custom';
      update();
    },
  }, label)));

  const exChips = h('div.chips', EX.map(([v, label]) => toggleChip(cfg.ex, v, label, (v === 'speak' && !canRecognize()) || (v === 'listen' && !canSpeak()))));
  const countChips = h('div.chips', [10, 20, 40].map((n) => h('button.chip' + (cfg.count === n ? '.on' : ''), {
    type: 'button',
    onclick: (e) => {
      cfg.count = n;
      countChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      e.currentTarget.classList.add('on');
    },
  }, String(n))));

  const start = () => {
    const verbs = verbPool();
    if (!cfg.tenses.length) return toast('Выберите хотя бы одно время.');
    if (!verbs.length) return toast(cfg.verbs === 'learning' ? 'Пока нет изучаемых глаголов — начните с занятия на главной.' : 'Нет подходящих глаголов.');
    const ex = cfg.ex.filter((x) => !(x === 'speak' && !canRecognize()) && !(x === 'listen' && !canSpeak()));
    const q = buildPractice({ tenses: cfg.tenses, verbs, count: cfg.count, exercises: ex.length ? ex : ['type'] });
    startSession(q, { mode: 'practice' });
  };

  function redraw() {
    root.replaceChildren();
    renderPractice(root);
  }

  root.append(h('div.page',
    h('h1', 'Тренировка'),
    h('p.muted.small', 'Свободная практика без ограничений. Расписание повторений меняется только для карточек, которым уже пора на повторение.'),
    h('section.card', h('div.card-title', 'Времена'), quick, tenseChips),
    h('section.card', h('div.card-title', 'Глаголы'), verbChips, groupSel, customIn, info),
    h('section.card', h('div.card-title', 'Упражнения'), exChips),
    h('section.card', h('div.card-title', 'Сколько заданий'), countChips),
    h('button.btn.primary.big', { type: 'button', onclick: start }, 'Начать тренировку')));
  update();
}

