// Экран занятия: очередь карточек, упражнения, обратная связь.
import { h, icon, accentBar, textInput, segs, diffInput, toast, pl, confirmDialog } from './dom.js';
import {
  say, spokenForm, audioBtn, personLabel, tenseChip, conjTable, exampleNode, plainExample, exampleForm, verbTitle,
} from './common.js';
import {
  conjugate, conjugateRegular, conjugateNaive, highlight, BY_INF, VERBS, TENSE_IDS, personsFor, verbGroups, GROUPS,
} from '../engine/conjugate.js';
import { TENSE, TENSES, SUBJECTS, ADDRESSEE, IMPERATIVE } from '../data/tenses.js';
import { state, save } from '../store.js';
import {
  chooseExercise, choosePracticeExercise, record, requeue, gradeFor, introduceVerb, markTenseSeen, pick, shuffle,
  idM, examplesOf, exampleFor, sessionStats, buildSession, unlockedTenses,
} from '../scheduler.js';
import { checkForm, checkInfinitive, normalize, stripSubject, matchSpokenForm } from '../check.js';
import { phraseBank, checkBuilt, checkPhrase, phraseWords } from '../phrase.js';
import { listen, canRecognize, speechErrorText, stopSpeaking } from '../speech.js';
import { recordCompare, recordIconBtn } from './voice.js';
import { navigate } from '../router.js';

let S = null; // текущее занятие

addEventListener('pagehide', () => {
  if (S?.pending) {
    commitPending();
    save(true);
  }
});

export function startSession(queue, { mode = 'daily', title = 'Занятие' } = {}) {
  if (!queue.length) {
    toast('Нечего повторять — всё сделано!');
    return;
  }
  S = {
    queue,
    mode,
    title,
    answered: 0,
    correct: 0,
    startedAt: Date.now(),
    mistakes: [],
    newVerbs: [],
    introShown: new Set(),
    pending: null,
    view: null,
    timer: null,
  };
  navigate('#/session');
}

export const hasSession = () => !!S;

const isP3 = (inf, tense) => personsFor(inf, tense, true).length <= 2;
function personText(inf, tense, p) {
  if (BY_INF[inf].tags.aux && personsFor(inf, tense, true).length === 1) return 'безличная форма (3 л. ед. ч.)';
  if (isP3(inf, tense)) return p === 2 ? '3 л. ед. ч. (одна вещь)' : '3 л. мн. ч. (несколько вещей)';
  return personLabel(tense, p);
}

export function renderSession(root) {
  document.body.classList.add('in-session');
  if (!S) {
    navigate('#/');
    return;
  }
  const remaining = () => S.queue.filter((x) => x.kind !== 'intro').length;
  const progFill = h('div.bar-fill');
  const counter = h('span.counter');
  const top = h('div.session-top',
    h('button.icon-btn', { 'aria-label': 'Закончить', onclick: () => finishEarly() }, icon('close')),
    h('div.bar.session-bar', progFill),
    counter);
  const stage = h('div.stage');
  root.replaceChildren(h('div.session', top, stage));

  const updateProgress = () => {
    const total = S.answered + remaining();
    progFill.style.width = (total ? (S.answered / total) * 100 : 0) + '%';
    counter.textContent = `${S.answered}/${total}`;
  };

  S.view = { stage, updateProgress };
  next();
}

export function leaveSession() {
  document.body.classList.remove('in-session');
  document.removeEventListener('keydown', onKey);
  if (S) {
    clearTimeout(S.timer);
    commitPending();
  }
  stopSpeaking();
}

async function finishEarly() {
  commitPending();
  if (S.answered && S.queue.some((x) => x.kind !== 'intro')) {
    const ok = await confirmDialog('Закончить занятие?', 'Прогресс по отвеченным карточкам сохранён.', 'Закончить');
    if (!ok) return;
  }
  showSummary();
}

// ---------- клавиатура ----------
let keyHandler = null;
function onKey(e) {
  if (keyHandler) keyHandler(e);
}
function setKeys(fn) {
  keyHandler = fn;
  document.removeEventListener('keydown', onKey);
  document.addEventListener('keydown', onKey);
}

// ---------- цикл ----------
function next() {
  clearTimeout(S.timer);
  commitPending();
  stopSpeaking();
  S.view.updateProgress();
  const it = S.queue.shift();
  if (!it) return showSummary();
  if (it.kind === 'intro') return showIntro(it);
  if (it.kind === 'c' && !state.seenTenses[it.tense] && !it.practice) {
    return showTenseIntro(it.tense, () => { markTenseSeen(it.tense); S.queue.unshift(it); next(); });
  }
  const card = state.cards[it.id];
  const needLearn = it.kind === 'c' && !it.practice && !it.retry && !it.step
    && ((it.isNew && !S.introShown.has(it.inf + ':' + it.tense)) || (card?.leech && !card.streak && !it.learned));
  if (needLearn) {
    return showLearn(it, () => { it.learned = true; runExercise(it); });
  }
  runExercise(it);
}

function runExercise(it) {
  const choice = it.practice ? choosePracticeExercise(it) : chooseExercise(it);
  it.p = choice.p;
  it.ex = choice.ex;
  const ctx = { it, ...choice, t0: performance.now() };
  const R = RENDER[choice.ex] || RENDER.type;
  S.view.stage.replaceChildren();
  R(ctx);
  window.scrollTo(0, 0);
  S.view.stage.querySelector('input.answer:not(:disabled)')?.focus({ preventScroll: true });
}

function commitPending() {
  const P = S?.pending;
  if (!P) return;
  S.pending = null;
  const { it, result } = P;
  const hinted = !!(result.hinted || (it.learned && !it.isNew));
  const grade = result.override ? 2 : gradeFor({ ...result, hinted });
  record(it, grade, result.ms, { free: it.practice, hinted, override: !!result.override });
  if (!it.retry && !it.step) {
    S.answered++;
    if (grade > 1) S.correct++;
    else if (it.kind === 'c') S.mistakes.push({ inf: it.inf, tense: result.tense || it.tense, p: result.p ?? it.p, expected: result.expectedText });
    else S.mistakes.push({ inf: it.inf, meaning: true });
  }
  requeue(S.queue, it, grade);
}

// ---------- общая разметка упражнения ----------
const EX_LABEL = {
  choice: 'Выберите форму', type: 'Напишите форму', context: 'Вставьте глагол', cloze: 'Восстановите пример',
  build: 'Соберите фразу', translate: 'Переведите фразу',
  listen: 'Диктант', speak: 'Скажите вслух', analyze: 'Узнайте форму', table: 'Заполните таблицу',
  'm-choice-es': 'Что значит?', 'm-choice-ru': 'Как по-испански?', 'm-type': 'Как по-испански?',
  'm-listen': 'Что вы услышали?', 'm-speak': 'Скажите по-испански',
};

function shell(ctx, ...body) {
  const fb = h('div.feedback');
  const actions = h('div.actions');
  const tag = h('div.ex-tag', EX_LABEL[ctx.ex] || '', ctx.it.retry ? h('span.chip.small.warn', 'ещё раз') : null,
    ctx.it.step ? h('span.chip.small', 'закрепление') : null,
    state.cards[ctx.it.id]?.leech ? h('span.chip.small.warn', 'трудный') : null);
  const card = h('div.ex-card', tag, ...body, fb);
  S.view.stage.append(card, actions);
  // add — вставить элемент перед блоком обратной связи
  return { card, fb, actions, add: (...n) => fb.before(...n) };
}

function conjPrompt(ctx, { showTense = true, showPerson = true } = {}) {
  const { inf, tense } = ctx.it;
  return h('div.prompt',
    h('div.prompt-verb', h('span.verb-inf', inf), audioBtn(inf)),
    h('div.prompt-ru', BY_INF[inf].ru),
    h('div.prompt-chips',
      showTense ? tenseChip(tense) : null,
      showPerson ? h('span.chip.person', personText(inf, tense, ctx.p)) : null));
}

function inputRow(ctx, onSubmit, { placeholder = 'форма глагола', hintBtn, multiline = false } = {}) {
  // Целая фраза не помещается в одну строку на телефоне
  const input = multiline
    ? h('textarea.answer.phrase', { rows: '2', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', lang: 'es', enterkeyhint: 'done', placeholder, 'aria-label': placeholder })
    : textInput({ placeholder, 'aria-label': placeholder });
  const submit = () => {
    if (!input.value.trim()) {
      input.focus();
      return;
    }
    input.disabled = true;
    onSubmit(input.value);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      submit();
    }
  });
  const btns = h('div.btn-row',
    h('button.btn.ghost', { type: 'button', onclick: () => { input.disabled = true; onSubmit('', { gaveUp: true }); } }, 'Не знаю'),
    hintBtn || null,
    h('button.btn.primary', { type: 'button', onclick: submit }, 'Проверить'));
  setTimeout(() => input.focus(), 60);
  setKeys(null);
  return { node: h('div.answer-box', input, accentBar(input), btns), input, btns };
}

function cellOf(inf, tense, p) {
  return conjugate(inf).T[tense][p];
}

// ---------- обратная связь ----------
/**
 * result: { status, ms, choice, hinted, note, input, expected (строка), tense, p, extra (узел), typo }
 */
function showFeedback(ctx, ui, result) {
  const { it } = ctx;
  result.ms = result.ms ?? performance.now() - ctx.t0;
  result.expectedText = result.expected;
  S.pending = { it, result };
  const ok = result.status === 'correct';
  const almost = result.status === 'accent';
  ui.card.classList.add(ok ? 'is-ok' : almost ? 'is-almost' : 'is-bad');

  const tense = result.tense || it.tense;
  const p = result.p ?? ctx.p;
  const lines = [];
  // Запись себя рядом с образцом: в заданиях на речь — сразу панелью, в остальных — по кнопке ⏺
  const rcSlot = h('div.rc-slot');
  const recText = () => result.speakText || (it.kind === 'c' ? spokenForm(tense, p, result.expected) : result.expected);
  const speakEx = ctx.ex === 'speak' || ctx.ex === 'm-speak';
  const recBtn = speakEx || !result.expected ? null : recordIconBtn(recText, rcSlot);
  if (speakEx && !result.selfRated && result.expected) {
    const rc = recordCompare(recText, { hint: 'Запишите себя и сравните с образцом' });
    if (rc) rcSlot.replaceChildren(rc);
  }
  lines.push(h('div.fb-status', icon(ok ? 'check' : almost ? 'bulb' : 'close', 20), ok ? pick(['Верно!', '¡Muy bien!', '¡Correcto!', '¡Perfecto!']) : almost ? 'Почти верно' : result.gaveUp ? 'Ответ' : 'Неверно'));

  if (it.kind === 'c' && result.expected) {
    const hl = cellOf(it.inf, tense, p) ? highlight(it.inf, tense, p, Math.max(0, cellOf(it.inf, tense, p).indexOf(result.expected))) : [[result.expected, null]];
    if (!ok && result.input && !result.choice && !result.noDiff) lines.push(h('div.fb-yours', h('span.muted', 'Ваш ответ: '), diffInput(result.input, result.expected)));
    lines.push(h('div.fb-answer', segs(hl || [[result.expected, null]]), audioBtn(() => spokenForm(tense, p, result.expected)), recBtn));
    const all = cellOf(it.inf, tense, p);
    if (all && all.length > 1) lines.push(h('div.muted.small', 'Также верно: ' + all.filter((f) => f !== result.expected).join(', ')));
    if (hl && hl.some(([, c]) => c === 'irr')) lines.push(h('div.small.muted', h('span.irr', 'выделено'), ' — отличие от правильного спряжения'));
    if (!['choice', 'type', 'speak', 'translate'].includes(ctx.ex)) lines.push(h('div.fb-meta', tenseChip(tense), h('span.chip.person', personText(it.inf, tense, p))));
  } else if (result.expected && result.showAnswer !== false) {
    lines.push(h('div.fb-answer', h('b', result.expected), audioBtn(result.expected), recBtn));
    if (it.kind === 'm') lines.push(h('div.muted', BY_INF[it.inf].ru));
  }
  lines.push(rcSlot);
  if (result.note) lines.push(h('div.fb-note', result.note));
  if (result.extra) lines.push(result.extra);

  // Таблица времени — сразу при ошибке, по кнопке при верном ответе
  if (it.kind === 'c') {
    const tbl = h('div.fb-table', { hidden: ok || almost }, conjTable(it.inf, tense, { compact: true }));
    if (ok || almost) lines.push(h('button.link', { type: 'button', onclick: (e) => { tbl.hidden = !tbl.hidden; e.target.textContent = tbl.hidden ? 'Вся таблица' : 'Скрыть таблицу'; } }, 'Вся таблица'));
    lines.push(tbl);
  }
  ui.fb.replaceChildren(...lines);

  const nextBtn = h('button.btn.primary.wide', { type: 'button', onclick: () => next() }, 'Далее');
  const btns = [];
  if (result.status === 'wrong' && !result.choice && !result.gaveUp && result.input) {
    btns.push(h('button.btn.ghost', {
      type: 'button',
      onclick: (e) => {
        result.override = true;
        e.target.disabled = true;
        e.target.textContent = 'Засчитано';
        ui.card.classList.remove('is-bad');
        ui.card.classList.add('is-almost');
      },
    }, result.typo ? 'Опечатка — засчитать' : 'Я ответил верно'));
  }
  btns.push(nextBtn);
  ui.actions.replaceChildren(h('div.btn-row', btns));
  setKeys((e) => {
    if (e.key === 'Enter' && !e.repeat) {
      e.preventDefault();
      next();
    }
  });
  setTimeout(() => nextBtn.focus({ preventScroll: true }), 30);

  // Озвучка верной формы / примера
  if (state.settings.autoplay && result.speak !== false) {
    const txt = result.speakText || (it.kind === 'c' ? spokenForm(tense, p, result.expected) : result.expected);
    if (txt) setTimeout(() => say(txt), 150);
  }
  if (ok && state.settings.autoAdvance) {
    const delay = speakEx && rcSlot.firstChild ? 4000
      : PHRASE_EX.has(ctx.ex) ? 3500
        : ['cloze', 'context', 'listen', 'analyze'].includes(ctx.ex) ? 2600 : 1300;
    S.timer = setTimeout(() => { if (S.pending && S.pending.it === it) next(); }, delay);
    ui.card.addEventListener('pointerdown', () => clearTimeout(S.timer), { once: true });
  }
}

// ---------- перевод фразы ----------
const PHRASE_EX = new Set(['build', 'translate']);

// Образец в обратной связи: фраза, озвучка, перевод.
// words — слова образца с отметкой, нашлись ли они в ответе (см. checkPhrase)
function phraseExtra(ex, { words = null, yours = '', partial = false } = {}) {
  const tokens = plainExample(ex).split(/\s+/).filter(Boolean);
  let body = exampleNode(ex);
  let missed = false;
  if (words && tokens.filter((t) => normalize(t)).length === words.length) {
    let k = 0;
    body = h('span', tokens.map((t, i) => {
      const w = normalize(t) ? words[k++] : null;
      if (w && !w.ok && !w.verb) missed = true;
      return [i ? ' ' : '', w?.verb ? h('b.ex-form', t) : w && !w.ok ? h('span.miss', t) : t];
    }));
  }
  return h('div.fb-phrase',
    h('div.ex-es', body, ' ', audioBtn(() => plainExample(ex), { label: 'Прослушать фразу' })),
    h('div.ex-ru', ex.ru),
    yours ? h('div.fb-mine', h('span.muted', 'Ваш перевод: '), yours) : null,
    yours && missed ? h('div.small.muted', h('span.miss', 'Подчёркнуты'), ' слова образца, которых нет в вашем переводе.',
      partial ? '' : ' На оценку они не влияют: ту же мысль можно выразить иначе.') : null);
}

// ---------- варианты ответа ----------
function choiceList(options, onPick) {
  const btns = options.map((o, i) => h('button.option', {
    type: 'button',
    onclick: () => {
      btns.forEach((b) => { b.disabled = true; });
      onPick(o, btns[i]);
    },
  }, h('span.opt-n', String(i + 1)), h('span.opt-t', o.label)));
  setKeys((e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= btns.length && !btns[n - 1].disabled) btns[n - 1].click();
  });
  return { node: h('div.options', btns), btns };
}

function markOptions(btns, options, isRight, picked) {
  options.forEach((o, i) => {
    if (isRight(o)) btns[i].classList.add('right');
    else if (o === picked) btns[i].classList.add('wrong');
  });
}

function formDistractors(inf, tense, p) {
  const cell = cellOf(inf, tense, p);
  const bad = new Set(cell);
  const out = [];
  const add = (f) => {
    if (f && !bad.has(f) && !out.includes(f)) out.push(f);
  };
  const reg = conjugateRegular(inf).T[tense][p];
  if (reg) add(reg[0]);
  const nv = conjugateNaive(inf).T[tense][p];
  if (nv) add(nv[0]);
  const T = conjugate(inf).T;
  const others = shuffle(personsFor(inf, tense, true).filter((q) => q !== p));
  if (others.length) add(T[tense][others[0]][0]);
  // То же лицо, соседнее время
  const near = shuffle(TENSE_IDS.filter((t) => t !== tense && T[t][p] && Math.abs(TENSE[t].order - TENSE[tense].order) <= 4));
  for (const t of near.slice(0, 2)) add(T[t][p][0]);
  for (const q of others.slice(1)) add(T[tense][q][0]);
  return out.slice(0, 3);
}

function meaningDistractors(inf, n = 3) {
  const v = BY_INF[inf];
  const pool = VERBS.filter((x) => x.inf !== inf && x.ru !== v.ru && Math.abs(x.rank - v.rank) < 120);
  const intro = pool.filter((x) => state.verbs[x.inf]);
  const src = intro.length >= n + 2 ? intro : pool;
  return shuffle(src).slice(0, n);
}

// ---------- упражнения ----------
const RENDER = {
  // Выбор формы из 4
  choice(ctx) {
    const { inf, tense } = ctx.it;
    const cell = cellOf(inf, tense, ctx.p);
    const opts = shuffle([cell[0], ...formDistractors(inf, tense, ctx.p)]).map((f) => ({ label: f, f }));
    const ui = shell(ctx, conjPrompt(ctx));
    const { node, btns } = choiceList(opts, (o) => {
      const ok = cell.includes(o.f);
      markOptions(btns, opts, (x) => cell.includes(x.f), o);
      showFeedback(ctx, ui, { status: ok ? 'correct' : 'wrong', choice: true, expected: cell[0], input: o.f, note: ok ? '' : diagnose(o.f, ctx) });
    });
    ui.add(node);
  },

  // Ввод формы
  type(ctx) {
    const ui = shell(ctx, conjPrompt(ctx));
    const { node } = inputRow(ctx, (val, o = {}) => submitForm(ctx, ui, val, o));
    ui.add(node);
  },

  // Контекстная рамка: время нужно понять из контекста
  context(ctx) {
    const { inf, tense } = ctx.it;
    const frames = TENSE[tense].frames.filter((f) => !f.noP?.includes(ctx.p));
    if (!frames.length) return RENDER.type({ ...ctx, ex: 'type' });
    const fr = pick(frames);
    const subj = IMPERATIVE.has(tense) ? ADDRESSEE[ctx.p] : pick(SUBJECTS[ctx.p]);
    const parts = fr.es.replace('{S}', subj).split('___');
    let txt0 = parts[0];
    if (txt0.length) txt0 = txt0[0].toUpperCase() + txt0.slice(1);
    const sentence = h('div.sentence', txt0, h('span.blank', ' '.repeat(8)), parts[1] || '');
    const tenseBox = h('div.prompt-chips', { hidden: true });
    let hinted = false;
    const hintBtn = h('button.btn.ghost', {
      type: 'button',
      onclick: (e) => {
        hinted = true;
        tenseBox.hidden = false;
        tenseBox.replaceChildren(tenseChip(tense));
        e.target.disabled = true;
      },
    }, 'Время?');
    const ui = shell(ctx, h('div.prompt',
      sentence,
      h('div.prompt-ru', h('span.verb-inf.small', `(${inf})`), ' ', BY_INF[inf].ru),
      tenseBox));
    const altNote = h('div.fb-note.alt-note', { hidden: true });
    const { node, input } = inputRow(ctx, (val, o = {}) => {
      // Ответ в другом времени, которое здесь тоже уместно, — не ошибка: просим нужное время
      if (!o.gaveUp && fr.alt?.length && checkForm(val, { inf, tense, p: ctx.p }).status === 'wrong') {
        const t = fr.alt.find((a) => cellOf(inf, a, ctx.p) && checkForm(val, { inf, tense: a, p: ctx.p }).status !== 'wrong');
        if (t) {
          altNote.hidden = false;
          altNote.replaceChildren(`«${stripSubject(normalize(val))}» (${TENSE[t].es}) здесь тоже звучит естественно. Но тренируем другое время — напишите форму: `, tenseChip(tense));
          hintBtn.disabled = true;
          input.disabled = false;
          input.select();
          input.focus();
          return;
        }
      }
      submitForm(ctx, ui, val, {
        ...o,
        hinted,
        extra: h('div.fb-why', icon('bulb', 16), ' ', fr.why),
        speakText: fr.es.replace('{S}', subj).replace('___', cellOf(inf, tense, ctx.p)[0]).replace(/\s*\([^)]*\)/, ''),
      });
    }, { hintBtn });
    ui.add(altNote, node);
  },

  // Пример из базы с пропуском
  cloze(ctx) {
    const ex = ctx.example;
    const { inf } = ctx.it;
    let hinted = false;
    const tenseBox = h('div.prompt-chips', { hidden: true });
    const hintBtn = h('button.btn.ghost', {
      type: 'button',
      onclick: (e) => {
        hinted = true;
        tenseBox.hidden = false;
        tenseBox.replaceChildren(tenseChip(ex.t), h('span.chip.person', personText(inf, ex.t, ex.p)));
        e.target.disabled = true;
      },
    }, 'Подсказка');
    const sentence = h('div.sentence', exampleNode(ex, { blank: true }));
    const ui = shell(ctx, h('div.prompt',
      sentence,
      h('div.prompt-ru.ex-ru', ex.ru),
      h('div.prompt-ru', h('span.verb-inf.small', `(${inf})`)),
      tenseBox));
    const { node } = inputRow(ctx, (val, o = {}) => {
      sentence.replaceChildren(exampleNode(ex));
      submitForm(ctx, ui, val, { ...o, hinted, tense: ex.t, p: ex.p, expected: exampleForm(ex), speakText: plainExample(ex) });
    }, { hintBtn });
    ui.add(node);
  },

  // Собрать перевод фразы из слов; среди плиток — неверные формы того же глагола
  build(ctx) {
    const ex = ctx.example;
    const { inf } = ctx.it;
    const bank = phraseBank(ex, inf, { vosotros: state.settings.vosotros });
    const line = h('div.build-line', { 'aria-label': 'Ваша фраза' });
    const pool = h('div.build-bank', { 'aria-label': 'Слова' });
    const chosen = [];
    let done = false;
    const checkBtn = h('button.btn.primary', { type: 'button', disabled: true, onclick: () => finish(false) }, 'Проверить');
    const giveUp = h('button.btn.ghost', { type: 'button', onclick: () => finish(true) }, 'Не знаю');
    const refresh = () => {
      line.replaceChildren(...chosen.map((t) => t.picked));
      line.classList.toggle('empty', !chosen.length);
      checkBtn.disabled = !chosen.length;
    };
    const put = (t) => {
      if (done || chosen.includes(t)) return;
      chosen.push(t);
      t.btn.classList.add('used');
      t.btn.disabled = true;
      refresh();
    };
    const take = (t) => {
      if (done) return;
      chosen.splice(chosen.indexOf(t), 1);
      t.btn.classList.remove('used');
      t.btn.disabled = false;
      refresh();
    };
    // У каждого слова две кнопки: в наборе (остаётся на месте) и в собранной фразе
    const tiles = bank.tiles.map((w) => {
      const t = { w };
      t.btn = h('button.tile', { type: 'button', lang: 'es', onclick: () => put(t) }, w);
      t.picked = h('button.tile.on', { type: 'button', lang: 'es', onclick: () => take(t) }, w);
      return t;
    });
    pool.append(...tiles.map((t) => t.btn));
    const ui = shell(ctx, h('div.prompt',
      h('div.sentence.ru', ex.ru),
      h('div.prompt-ru', h('span.verb-inf.small', `(${inf})`), ' ', BY_INF[inf].ru)));
    const box = h('div.answer-box', line, pool, h('div.btn-row', giveUp, checkBtn));
    ui.add(box);
    refresh();

    function finish(gaveUp) {
      if (done) return;
      done = true;
      const r = gaveUp ? { status: 'wrong', expected: bank.expected, note: '' } : checkBuilt(chosen.map((t) => t.w), bank, ex, inf);
      for (const t of tiles) t.picked.disabled = true;
      line.classList.add(r.status === 'correct' ? 'ok' : r.status === 'accent' ? 'almost' : 'bad');
      // Набор слов больше не нужен — место под разбор ответа
      pool.remove();
      box.lastChild.remove();
      showFeedback(ctx, ui, { ...r, choice: true, gaveUp, tense: ex.t, p: ex.p, speakText: plainExample(ex), extra: phraseExtra(ex) });
    }
    setKeys((e) => {
      if (done) return;
      if (e.key === 'Enter' && chosen.length) {
        e.preventDefault();
        finish(false);
      } else if (e.key === 'Backspace' && chosen.length) {
        e.preventDefault();
        take(chosen[chosen.length - 1]);
      }
    });
  },

  // Перевести фразу целиком: оценивается форма глагола, остальное сравнивается с образцом как подсказка
  translate(ctx) {
    const ex = ctx.example;
    const { inf } = ctx.it;
    let hinted = false;
    let warned = false; // про «вы» уже напомнили
    const personChip = () => h('span.chip.person', personText(inf, ex.t, ex.p));
    const chips = h('div.prompt-chips', tenseChip(ex.t));
    const showPerson = () => {
      if (chips.childElementCount < 2) chips.append(personChip());
      hintBtn.disabled = true;
    };
    const hintBtn = h('button.btn.ghost', { type: 'button', onclick: () => { hinted = true; showPerson(); } }, 'Лицо?');
    // Диктовка: распознанная фраза попадает в поле, её можно поправить перед проверкой
    const mic = canRecognize() ? h('button.icon-btn', { type: 'button', 'aria-label': 'Продиктовать', title: 'Продиктовать' }, icon('mic', 20)) : null;
    const ui = shell(ctx, h('div.prompt',
      h('div.sentence.ru', ex.ru),
      h('div.prompt-ru', h('span.verb-inf.small', `(${inf})`), ' ', BY_INF[inf].ru),
      chips));
    const altNote = h('div.fb-note.alt-note', { hidden: true });
    const { node, input, btns } = inputRow(ctx, (val, o = {}) => {
      const r = o.gaveUp
        ? { status: 'wrong', expected: checkPhrase('', ex, inf).expected, note: '', attempted: '', words: null, exact: false }
        : checkPhrase(val, ex, inf, { accentMode: state.settings.accentMode });
      // «Вы» по-русски — и usted, и vosotros, и ustedes: один раз просим нужное лицо, ошибкой не считаем
      if (r.status === 'person' && !warned) {
        warned = true;
        altNote.hidden = false;
        const YOU = { 2: 'usted', 4: 'vosotros', 5: 'ustedes' };
        altNote.replaceChildren(`«${r.attempted}» — это форма для ${YOU[r.person]}. По-русски «вы» — и usted, и vosotros, и ustedes; здесь нужна форма для `, h('b', YOU[ex.p]), '.');
        showPerson();
        input.disabled = false;
        input.focus();
        return;
      }
      // Разбор фразы длинный — кнопки ввода больше не нужны; время и лицо остаются в задании
      showPerson();
      altNote.hidden = true;
      node.querySelector('.accent-bar')?.remove();
      btns.remove();
      const typed = normalize(val);
      showFeedback(ctx, ui, {
        status: r.status === 'person' ? 'wrong' : r.status,
        expected: r.expected,
        note: r.note,
        typo: r.typo,
        input: r.attempted || typed,
        noDiff: !r.attempted || r.formExact,
        gaveUp: o.gaveUp,
        hinted,
        tense: ex.t,
        p: ex.p,
        slowMs: 20000 + 3500 * phraseWords(plainExample(ex)).length,
        speakText: plainExample(ex),
        extra: phraseExtra(ex, { words: r.words, yours: !o.gaveUp && !r.exact ? val.trim() : '', partial: r.partial }),
      });
    }, { placeholder: 'фраза по-испански', hintBtn: [mic, hintBtn], multiline: true });
    if (mic) {
      mic.addEventListener('click', async () => {
        if (mic.classList.contains('rec') || input.disabled) return;
        mic.classList.add('rec');
        try {
          const alts = await listen({ lang: state.settings.recogLang });
          if (alts.length && !input.disabled) input.value = alts[0];
          else if (!alts.length) toast('Ничего не услышал — попробуйте ещё раз.');
        } catch (e) {
          toast(speechErrorText(e), { ms: 5000 });
        }
        mic.classList.remove('rec');
        if (!input.disabled) input.focus();
      });
    }
    ui.add(altNote, node);
  },

  // Диктант: услышать форму и написать
  listen(ctx) {
    const { inf, tense } = ctx.it;
    const f = cellOf(inf, tense, ctx.p)[0];
    const txt = spokenForm(tense, ctx.p, f);
    const ui = shell(ctx, h('div.prompt',
      h('div.listen-row',
        h('button.big-audio', { type: 'button', onclick: () => say(txt), 'aria-label': 'Прослушать' }, icon('play', 34)),
        h('button.icon-btn', { type: 'button', onclick: () => say(txt, true), 'aria-label': 'Медленно' }, icon('turtle'))),
      h('div.prompt-ru', 'Глагол: ', h('b', inf), ' — ', BY_INF[inf].ru),
      h('div.muted.small', 'Напишите только форму глагола')));
    const { node } = inputRow(ctx, (val, o = {}) => submitForm(ctx, ui, val, { ...o, speak: false }));
    ui.add(node);
    setTimeout(() => say(txt), 250);
  },

  // Сказать форму вслух
  speak(ctx) {
    const { inf, tense } = ctx.it;
    const cell = cellOf(inf, tense, ctx.p);
    const heard = h('div.heard');
    const ui = shell(ctx, conjPrompt(ctx), heard);
    let tries = 0;
    const mic = micButton(async (alts) => {
      tries++;
      const m = matchSpeech(alts, cell, inf);
      heard.replaceChildren(h('span.muted', 'Услышано: '), h('b', alts[0] || '—'));
      if (m.status === 'ok' || m.status === 'accent') {
        showFeedback(ctx, ui, { status: m.status === 'accent' ? 'accent' : 'correct', expected: cell[0], speak: false, note: m.note || '' });
        mic.remove();
        extra.remove();
      } else if (m.status === 'other') {
        heard.append(h('div.fb-note', m.note));
        if (tries >= 2) extra.replaceChildren(selfAssess(ctx, ui, cell[0]));
      } else if (tries >= 2) {
        extra.replaceChildren(selfAssess(ctx, ui, cell[0]));
      }
    });
    const extra = h('div.btn-row',
      h('button.btn.ghost', { type: 'button', onclick: () => cantSpeak(ctx) }, 'Не могу говорить'),
      h('button.btn.ghost', { type: 'button', onclick: () => { extra.replaceChildren(selfAssess(ctx, ui, cell[0])); } }, 'Оценить себя'));
    ui.add(h('div.mic-wrap', mic, h('div.muted.small', 'Нажмите и скажите форму (можно с местоимением)')));
    ui.actions.append(extra);
    setKeys(null);
  },

  // Узнать время и лицо по форме
  analyze(ctx) {
    const { inf, tense } = ctx.it;
    const f = cellOf(inf, tense, ctx.p)[0];
    const T = conjugate(inf).T;
    const fits = (t, q) => !!T[t][q] && T[t][q].includes(f);
    const label = (t, q) => `${TENSE[t].es} · ${personText(inf, t, q)}`;
    const opts = [{ t: tense, q: ctx.p }];
    const seen = new Set([tense + ctx.p]);
    const tryAdd = (t, q) => {
      if (opts.length >= 4 || seen.has(t + q) || !T[t][q] || fits(t, q)) return;
      seen.add(t + q);
      opts.push({ t, q });
    };
    const pool = unlockedTenses().length >= 3 ? unlockedTenses() : TENSE_IDS.slice(0, 6);
    for (const q of shuffle(personsFor(inf, tense, true))) tryAdd(tense, q);
    opts.splice(2);
    for (const t of shuffle(pool)) tryAdd(t, ctx.p);
    for (const t of shuffle(TENSE_IDS)) tryAdd(t, pick([0, 1, 2, 3, 4, 5]));
    const list = shuffle(opts).map((o) => ({ ...o, label: label(o.t, o.q) }));
    const ui = shell(ctx, h('div.prompt',
      h('div.prompt-verb', h('span.verb-inf', f), audioBtn(() => spokenForm(tense, ctx.p, f))),
      h('div.prompt-ru', h('b', inf), ' — ', BY_INF[inf].ru)));
    const { node, btns } = choiceList(list, (o) => {
      const ok = fits(o.t, o.q);
      markOptions(btns, list, (x) => fits(x.t, x.q), o);
      showFeedback(ctx, ui, { status: ok ? 'correct' : 'wrong', choice: true, expected: f, note: ok ? '' : `«${f}» — это ${label(tense, ctx.p)}.` });
    });
    ui.add(node);
  },

  // ---- значение глагола ----
  'm-choice-es'(ctx) {
    const v = BY_INF[ctx.it.inf];
    const opts = shuffle([v, ...meaningDistractors(v.inf)]).map((x) => ({ label: x.ru, v: x }));
    const ui = shell(ctx, h('div.prompt', h('div.prompt-verb', h('span.verb-inf', v.inf), audioBtn(v.inf))));
    const { node, btns } = choiceList(opts, (o) => {
      const ok = o.v === v;
      markOptions(btns, opts, (x) => x.v === v, o);
      showFeedback(ctx, ui, { status: ok ? 'correct' : 'wrong', choice: true, expected: v.inf, showAnswer: false, note: ok ? '' : `${v.inf} — ${v.ru}` });
    });
    ui.add(node);
    if (state.settings.autoplay) setTimeout(() => say(v.inf), 200);
  },

  'm-choice-ru'(ctx) {
    const v = BY_INF[ctx.it.inf];
    const opts = shuffle([v, ...meaningDistractors(v.inf)]).map((x) => ({ label: x.inf, v: x }));
    const ui = shell(ctx, h('div.prompt', h('div.prompt-big', v.ru)));
    const { node, btns } = choiceList(opts, (o) => {
      const ok = o.v === v;
      markOptions(btns, opts, (x) => x.v === v, o);
      showFeedback(ctx, ui, { status: ok ? 'correct' : 'wrong', choice: true, expected: v.inf, showAnswer: !ok, note: ok ? '' : `Вы выбрали: ${o.v.inf} — ${o.v.ru}` });
    });
    ui.add(node);
  },

  'm-type'(ctx) {
    const v = BY_INF[ctx.it.inf];
    const ui = shell(ctx, h('div.prompt', h('div.prompt-big', v.ru), h('div.muted.small', 'Инфинитив по-испански')));
    const { node } = inputRow(ctx, (val, o = {}) => {
      const r = o.gaveUp ? { status: 'wrong', expected: v.inf } : checkInfinitive(val, v.inf);
      showFeedback(ctx, ui, { ...r, input: val, gaveUp: o.gaveUp });
    }, { placeholder: 'инфинитив' });
    ui.add(node);
  },

  'm-listen'(ctx) {
    const v = BY_INF[ctx.it.inf];
    const opts = shuffle([v, ...meaningDistractors(v.inf)]).map((x) => ({ label: x.ru, v: x }));
    const ui = shell(ctx, h('div.prompt', h('div.listen-row',
      h('button.big-audio', { type: 'button', onclick: () => say(v.inf), 'aria-label': 'Прослушать' }, icon('play', 34)),
      h('button.icon-btn', { type: 'button', onclick: () => say(v.inf, true), 'aria-label': 'Медленно' }, icon('turtle')))));
    const { node, btns } = choiceList(opts, (o) => {
      const ok = o.v === v;
      markOptions(btns, opts, (x) => x.v === v, o);
      showFeedback(ctx, ui, { status: ok ? 'correct' : 'wrong', choice: true, expected: v.inf });
    });
    ui.add(node);
    setTimeout(() => say(v.inf), 250);
  },

  'm-speak'(ctx) {
    const v = BY_INF[ctx.it.inf];
    const heard = h('div.heard');
    const ui = shell(ctx, h('div.prompt', h('div.prompt-big', v.ru)), heard);
    let tries = 0;
    const accept = v.refl ? [v.inf, v.inf.slice(0, -2)] : [v.inf];
    const mic = micButton((alts) => {
      tries++;
      const m = matchSpeech(alts, accept);
      heard.replaceChildren(h('span.muted', 'Услышано: '), h('b', alts[0] || '—'));
      if (m.status === 'ok' || m.status === 'accent') {
        showFeedback(ctx, ui, { status: 'correct', expected: v.inf, speak: false });
        mic.remove();
        extra.remove();
      } else if (tries >= 2) extra.replaceChildren(selfAssess(ctx, ui, v.inf));
    });
    const extra = h('div.btn-row',
      h('button.btn.ghost', { type: 'button', onclick: () => cantSpeak(ctx) }, 'Не могу говорить'),
      h('button.btn.ghost', { type: 'button', onclick: () => extra.replaceChildren(selfAssess(ctx, ui, v.inf)) }, 'Оценить себя'));
    ui.add(h('div.mic-wrap', mic, h('div.muted.small', 'Нажмите и скажите инфинитив')));
    ui.actions.append(extra);
    setKeys(null);
  },

  // Таблица целиком (только свободная тренировка)
  table(ctx) {
    const { inf, tense } = ctx.it;
    const ps = personsFor(inf, tense, state.settings.vosotros);
    const inputs = ps.map((p) => {
      const inp = textInput({ placeholder: personText(inf, tense, p), 'aria-label': personText(inf, tense, p) });
      return { p, inp };
    });
    let focused = inputs[0]?.inp;
    inputs.forEach(({ inp }, i) => {
      inp.addEventListener('focus', () => { focused = inp; bar.replaceWith(bar = accentBar(focused)); });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (i < inputs.length - 1) inputs[i + 1].inp.focus();
          else submit();
        }
      });
    });
    let bar = accentBar(focused);
    const rows = h('div.table-inputs', inputs.map(({ p, inp }) => h('label.ti-row', h('span.conj-p', personText(inf, tense, p).split(' (')[0]), inp)));
    const ui = shell(ctx, h('div.prompt',
      h('div.prompt-verb', h('span.verb-inf', inf), audioBtn(inf)),
      h('div.prompt-ru', BY_INF[inf].ru),
      h('div.prompt-chips', tenseChip(tense))), rows);
    const submit = () => {
      let good = 0;
      const t0 = ctx.t0;
      for (const { p, inp } of inputs) {
        const r = checkForm(inp.value, { inf, tense, p, accentMode: state.settings.accentMode });
        inp.disabled = true;
        inp.classList.add(r.status === 'correct' ? 'ok' : r.status === 'accent' ? 'almost' : 'bad');
        if (r.status !== 'correct') inp.after(h('div.ti-fix', segs(highlight(inf, tense, p))));
        if (r.status === 'correct') good++;
      }
      const all = good === inputs.length;
      const most = good >= inputs.length - 1;
      showFeedback(ctx, ui, {
        status: all ? 'correct' : most ? 'accent' : 'wrong',
        ms: performance.now() - t0,
        expected: null,
        note: `Верно ${good} из ${inputs.length}.`,
        speak: false,
      });
    };
    ui.add(h('div.answer-box', bar, h('div.btn-row', h('button.btn.primary', { type: 'button', onclick: submit }, 'Проверить'))));
    setTimeout(() => focused?.focus(), 60);
    setKeys(null);
  },
};

function diagnose(input, ctx) {
  const r = checkForm(input, { inf: ctx.it.inf, tense: ctx.it.tense, p: ctx.p, accentMode: 'strict' });
  return r.note || '';
}

function submitForm(ctx, ui, val, o = {}) {
  const tense = o.tense || ctx.it.tense;
  const p = o.p ?? ctx.p;
  const cell = cellOf(ctx.it.inf, tense, p);
  let r;
  if (o.gaveUp) r = { status: 'wrong', expected: o.expected || cell[0], note: '' };
  else {
    r = checkForm(val, { inf: ctx.it.inf, tense, p, accentMode: state.settings.accentMode });
    const exp = o.expected?.toLowerCase();
    const shown = exp && cell.includes(exp) ? exp : null;
    // Если ответ — другой верный вариант (напр. -se вместо -ra), показываем его
    if (r.status !== 'wrong' && cell.includes(normalize(stripSubject(val)))) r.expected = normalize(stripSubject(val));
    else if (shown) r.expected = shown;
  }
  showFeedback(ctx, ui, {
    ...r,
    input: o.gaveUp ? '' : stripSubject(normalize(val)),
    gaveUp: o.gaveUp,
    hinted: o.hinted,
    tense,
    p,
    extra: o.extra,
    speakText: o.speakText,
    speak: o.speak,
  });
}

// ---------- речь ----------
function micButton(onResult) {
  const btn = h('button.mic', { type: 'button', 'aria-label': 'Говорить' }, icon('mic', 34));
  btn.addEventListener('click', async () => {
    if (btn.classList.contains('rec')) return;
    btn.classList.add('rec');
    try {
      const alts = await listen({ lang: state.settings.recogLang });
      btn.classList.remove('rec');
      if (!alts.length) {
        toast('Ничего не услышал — попробуйте ещё раз.');
        return;
      }
      onResult(alts);
    } catch (e) {
      btn.classList.remove('rec');
      toast(speechErrorText(e), { ms: 5000 });
    }
  });
  return btn;
}

// Распознанная речь → { status: ok | other | accent | no, note }
function matchSpeech(alts, forms, inf = null) {
  const m = matchSpokenForm(alts, forms, inf);
  if (m.status === 'other') {
    const o = m.other;
    return { status: 'other', note: `Распозналось «${o.f}» — это ${TENSE[o.t].es}, ${personText(inf, o.t, o.q)}. Проверьте ударение и окончание.` };
  }
  if (m.status === 'accent') return { status: 'accent', note: 'Проверьте ударение в слове.' };
  return m;
}

// «¡Bravo!» → «¡Bravo, Максим!»
const withName = (s) => (state.profile.name ? s.replace(/!$/, `, ${state.profile.name}!`) : s);

function selfAssess(ctx, ui, answer) {
  return h('div.self',
    h('div', 'Правильно: ', h('b', answer), ' ', audioBtn(answer)),
    recordCompare(answer, { hint: 'Запишите себя, сравните с образцом и оцените' }),
    h('div.btn-row',
      h('button.btn.ghost', { type: 'button', onclick: () => showFeedback(ctx, ui, { status: 'wrong', expected: answer, gaveUp: true, speak: false, selfRated: true }) }, 'Я ошибся'),
      h('button.btn.primary', { type: 'button', onclick: () => showFeedback(ctx, ui, { status: 'correct', expected: answer, ms: 0, speak: false, selfRated: true }) }, 'Я сказал верно')));
}

function cantSpeak(ctx) {
  state.speakOffUntil = Date.now() + 3600 * 1000;
  save();
  toast('Хорошо, час без заданий на речь.');
  const ex = ctx.it.kind === 'm' ? 'm-type' : 'type';
  const nctx = { ...ctx, ex, t0: performance.now() };
  S.view.stage.replaceChildren();
  RENDER[ex](nctx);
}

// ---------- знакомство с глаголом ----------
function showIntro(it) {
  const { inf, tense } = it;
  const v = BY_INF[inf];
  const groups = verbGroups(inf).filter((g) => g !== 'regular');
  const ex = exampleFor(inf, tense) || examplesOf(inf)[0];
  S.introShown.add(inf + ':' + tense);
  const card = h('div.ex-card.intro',
    h('div.ex-tag', 'Новый глагол', h('span.chip.small', v.lvl)),
    verbTitle(inf),
    groups.length ? h('div.chips', groups.map((g) => h('span.chip.small.group', GROUPS[g]))) : h('div.chips', h('span.chip.small.ok', 'Правильный глагол')),
    h('div.learn-title', tenseChip(tense)),
    conjTable(inf, tense, { compact: true }),
    ex ? h('div.example',
      h('div.ex-es', exampleNode(ex), ' ', audioBtn(() => plainExample(ex))),
      h('div.ex-ru', ex.ru)) : null,
    h('p.muted.small', 'Прочитайте вслух каждую форму — проговаривание помогает запомнить.'));
  const actions = h('div.btn-row',
    h('button.btn.ghost', {
      type: 'button',
      onclick: () => {
        // Уже знаю: карточка значения сразу получает «легко», спряжение проверим
        introduceVerb(inf);
        const mi = S.queue.findIndex((x) => x.id === idM(inf));
        if (mi >= 0) {
          const [m] = S.queue.splice(mi, 1);
          m.ex = 'known';
          record(m, 4, 0);
        }
        S.newVerbs.push(inf);
        next();
      },
    }, 'Уже знаю'),
    h('button.btn.primary', { type: 'button', onclick: () => { introduceVerb(inf); S.newVerbs.push(inf); next(); } }, 'Запомнил →'));
  S.view.stage.replaceChildren(card, h('div.actions', actions));
  setKeys((e) => { if (e.key === 'Enter') { e.preventDefault(); actions.lastChild.click(); } });
  if (state.settings.autoplay) setTimeout(() => say(inf), 250);
}

function showLearn(it, done) {
  const { inf, tense } = it;
  const leech = state.cards[it.id]?.leech;
  const T = TENSE[tense];
  const card = h('div.ex-card.intro',
    h('div.ex-tag', leech ? 'Повторим внимательно' : 'Новое время для глагола'),
    verbTitle(inf),
    h('div.learn-title', tenseChip(tense)),
    conjTable(inf, tense, { compact: true }),
    h('p.muted.small', leech
      ? 'Эта форма часто вызывает ошибки. Посмотрите на выделенные буквы и проговорите формы вслух.'
      : `Модель: ${T.model}. Выделено то, что отличается от правильного спряжения.`));
  const btn = h('button.btn.primary.wide', { type: 'button', onclick: done }, 'Понятно →');
  S.view.stage.replaceChildren(card, h('div.actions', btn));
  setKeys((e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
}

function showTenseIntro(t, done) {
  const T = TENSE[t];
  const card = h('div.ex-card.intro',
    h('div.ex-tag', 'Новое время', h('span.chip.small', T.lvl)),
    h('h2.tense-name', T.es),
    h('div.muted', T.ru),
    h('p', T.what),
    h('div.box', h('b', 'Как образуется. '), T.form),
    h('div.learn-sub', 'Примеры'),
    T.use.slice(0, 3).map((u) => h('div.example', h('div.small.muted', u.t), h('div.ex-es', u.es, ' ', audioBtn(u.es)), h('div.ex-ru', u.ru))),
    h('div.learn-sub', 'Слова-маркеры'),
    h('div.chips', T.markers.slice(0, 6).map((m) => h('span.chip.small', m))),
    h('p.muted.small', 'Полная теория — во вкладке «Времена».'));
  const btn = h('button.btn.primary.wide', { type: 'button', onclick: done }, 'Понятно, начнём →');
  S.view.stage.replaceChildren(card, h('div.actions', btn));
  setKeys((e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
}

// ---------- итоги ----------
function showSummary() {
  commitPending();
  clearTimeout(S.timer);
  setKeys(null);
  const mins = Math.max(1, Math.round((Date.now() - S.startedAt) / 60000));
  const acc = S.answered ? Math.round((S.correct / S.answered) * 100) : 0;
  const st = sessionStats();
  const more = S.mode === 'daily' && (st.due > 0 || st.newVerbs > 0 || st.gaps > 0);
  const seen = new Set();
  const mistakes = S.mistakes.filter((m) => {
    const k = m.inf + (m.tense || '') + (m.p ?? '');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const mode = S.mode;
  S.view.stage.replaceChildren(
    h('div.ex-card.summary',
      h('h2', !S.answered ? 'Занятие закрыто' : withName(acc >= 85 ? pick(['¡Excelente!', '¡Perfecto!', '¡Bravo!']) : acc >= 60 ? pick(['¡Muy bien!', '¡Buen trabajo!']) : '¡Sigue así!')),
      S.answered && acc < 60 ? h('p.muted.small', { style: { textAlign: 'center' } }, 'Ошибки — это нормально: трудные формы вернутся раньше и закрепятся.') : null,
      h('div.stats-row',
        h('div.stat', h('b', String(S.answered)), h('small', 'ответов')),
        h('div.stat', h('b', acc + '%'), h('small', 'верно')),
        h('div.stat', h('b', String(mins)), h('small', 'мин'))),
      S.newVerbs.length ? h('div', h('div.learn-sub', 'Новые глаголы'), h('div.chips', S.newVerbs.map((inf) => h('a.chip', { href: '#/verb/' + encodeURIComponent(inf) }, inf)))) : null,
      mistakes.length ? h('div', h('div.learn-sub', 'Стоит повторить'),
        h('div.mistakes', mistakes.slice(0, 12).map((m) => h('a.mistake', { href: '#/verb/' + encodeURIComponent(m.inf) },
          h('b', m.inf),
          m.meaning ? h('span.muted', ' — ' + BY_INF[m.inf].ru) : h('span', ' · ', TENSE[m.tense].es, ' · ', personLabel(m.tense, m.p), ' → ', h('b.irr-soft', m.expected || '')))))) : null),
    h('div.actions', h('div.btn-row',
      h('button.btn.ghost', { type: 'button', onclick: () => { S = null; navigate('#/'); } }, 'Готово'),
      more ? h('button.btn.primary', { type: 'button', onclick: () => startSession(buildSession(), { mode }) }, 'Ещё занятие') : null)),
  );
  S.queue = [];
  S.view.updateProgress();
}

export function startDaily() {
  startSession(buildSession(), { mode: 'daily' });
}
