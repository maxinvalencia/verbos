// Список глаголов и страница глагола.
import { h, icon, toast } from './dom.js';
import {
  audioBtn, conjTable, exampleNode, plainExample, exampleForm, tenseChip, bar, say, exName, personShort, groupName, speechErrorText,
} from './common.js';
import { logRange } from '../log.js';
import { VERBS, BY_INF, conjugate, verbGroups, GROUPS, hasTense, isIrregularIn } from '../engine/conjugate.js';
import { TENSES, TENSE } from '../data/tenses.js';
import { meaning, exampleTr, tenseText } from '../data/lang.js';
import { state, save } from '../store.js';
import {
  verbStatus, examplesOf, idM, idC, isIntroduced, learnVerbQueue, buildPractice, unlockedTenses, MASTERED_S,
} from '../scheduler.js';
import { startSession } from './session.js';
import { compareSpeech } from '../check.js';
import { listen, canRecognize } from '../speech.js';
import { recordIconBtn } from './voice.js';
import { fmtDays } from './dom.js';
import { t, tn, fmtDateTime } from '../i18n.js';
import { isLockedVerb, isPro } from '../pro.js';
import { openPro, proBadge } from './pro.js';

// Статус глагола → ключ названия, класс точки
const STATUS = {
  new: ['verbs.status.new', 'st-new'],
  learning: ['verbs.status.learning', 'st-learning'],
  known: ['verbs.status.known', 'st-known'],
  leech: ['verbs.status.leech', 'st-leech'],
  susp: ['verbs.status.susp', 'st-susp'],
};

const filters = { q: '', status: 'all', lvl: 'all', group: 'all' };

export function renderVerbs(root) {
  const list = h('div.verb-list');
  const summary = h('div.muted.small');
  const search = h('input.search', {
    type: 'search', placeholder: t('verbs.search'), value: filters.q, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    oninput: (e) => { filters.q = e.target.value; draw(); },
  });
  const chipRow = (key, opts) => h('div.chips.scroll', opts.map(([v, label]) => h('button.chip' + (filters[key] === v ? '.on' : ''), {
    type: 'button',
    onclick: (e) => {
      filters[key] = v;
      e.target.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      e.target.classList.add('on');
      draw();
    },
  }, label)));
  const groupSel = h('select.select', { onchange: (e) => { filters.group = e.target.value; draw(); } },
    h('option', { value: 'all' }, t('verbs.filter.allGroups')),
    Object.keys(GROUPS).map((k) => h('option', { value: k, selected: filters.group === k }, groupName(k))));

  root.append(h('div.page',
    h('h1', t('verbs.title')),
    h('div.search-wrap', icon('search', 18), search),
    chipRow('status', [['all', t('verbs.filter.all')], ['learning', t('verbs.filter.learning')], ['known', t('verbs.filter.known')], ['new', t('verbs.filter.new')], ['leech', t('verbs.filter.leech')], ['susp', t('verbs.filter.susp')]]),
    chipRow('lvl', [['all', t('verbs.filter.allLevels')], ['A1', 'A1'], ['A2', 'A2'], ['B1', 'B1'], ['B2', 'B2']]),
    groupSel,
    summary,
    list));

  function draw() {
    // Поиск не различает диакритику и вид апострофа: «etre» находит «être», «пам'ятати» — «пам’ятати».
    const foldText = (x) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’ʼ`´]/g, "'");
    const qf = foldText(filters.q.trim());
    const rows = [];
    let n = 0;
    for (const v of VERBS) {
      if (filters.lvl !== 'all' && v.lvl !== filters.lvl) continue;
      const st = verbStatus(v.inf);
      if (filters.status !== 'all' && st !== filters.status) continue;
      if (qf) {
        if (!foldText(v.inf).includes(qf) && !foldText(meaning(v.inf)).includes(qf)) continue;
      }
      if (filters.group !== 'all' && !verbGroups(v.inf).includes(filters.group)) continue;
      n++;
      if (rows.length < 400) {
        const [label, cls] = STATUS[st];
        // Закрытый без Pro и ещё не начатый глагол: замок, нажатие — лист Pro (из него — на страницу спряжения)
        const locked = st === 'new' && isLockedVerb(v.inf);
        rows.push(h('a.verb-row', {
          href: '#/verb/' + encodeURIComponent(v.inf),
          onclick: locked ? (e) => { e.preventDefault(); openPro({ verb: v.inf }); } : null,
        },
        h('span.dot.' + cls, { title: t(label) }),
        h('span.vr-inf', v.inf),
        h('span.vr-ru', meaning(v.inf)),
        h('span.vr-lvl', locked ? [h('span.tr-lock', { title: t('pro.locked') }, icon('lock', 12)), ' '] : null, v.lvl)));
      }
    }
    summary.textContent = t('verbs.found', { verbs: t('count.verbs', { n }) });
    list.replaceChildren(...rows);
  }
  draw();
}

export function renderVerb(root, { inf }) {
  const v = BY_INF[inf];
  if (!v) {
    root.append(h('div.page', h('p', t('verb.notFound')), h('a.btn', { href: '#/verbs' }, t('verb.toList'))));
    return;
  }
  const C = conjugate(inf);
  const st = verbStatus(inf);
  const groups = verbGroups(inf);
  const unlocked = unlockedTenses();

  const head = h('div.verb-head',
    h('a.icon-btn', { href: '#/verbs', 'aria-label': t('common.back') }, icon('back')),
    h('div',
      h('div.verb-title', h('span.verb-inf.xl', inf), audioBtn(inf), audioBtn(inf, { slow: true, label: t('common.slow') })),
      h('div.verb-ru', meaning(inf))));

  const chips = h('div.chips',
    h('span.chip.small', v.lvl),
    h('span.chip.small.' + STATUS[st][1], t(STATUS[st][0])),
    groups.map((g) => h('span.chip.small.group', groupName(g))));

  const forms = h('div.kv',
    h('div', h('small.muted', t('verb.gerund')), h('b', C.ger), audioBtn(C.ger)),
    h('div', h('small.muted', t('verb.participle')), h('b', C.pp), audioBtn(C.pp)));

  // Прогресс по временам
  const prog = [];
  if (isIntroduced(inf)) {
    const m = state.cards[idM(inf)];
    prog.push(progRow(t('verb.meaning'), m));
    for (const t of TENSES) {
      const c = state.cards[idC(inf, t.id)];
      if (c && c.reps) prog.push(progRow(t.es, c));
    }
  }

  // Без Pro страница закрытого глагола открыта для чтения (спряжение, примеры), а учить и тренировать — Pro
  const locked = isLockedVerb(inf);
  const actions = h('div.btn-row.wrap',
    locked
      ? h('button.btn.primary', { type: 'button', onclick: () => openPro() }, t(isIntroduced(inf) ? 'verb.practice' : 'verb.learn'), proBadge())
      : !isIntroduced(inf)
      ? h('button.btn.primary', { type: 'button', onclick: () => startSession(learnVerbQueue(inf), { mode: 'learn' }) }, t('verb.learn'))
      : h('button.btn.primary', { type: 'button', onclick: () => startSession(buildPractice({ tenses: unlocked, verbs: [inf], count: 12, exercises: ['type', 'type', 'choice', 'cloze'] }), { mode: 'practice' }) }, t('verb.practice')),
    isIntroduced(inf) ? h('button.btn.ghost', {
      type: 'button',
      onclick: (e) => {
        const s = state.verbs[inf];
        s.susp = !s.susp;
        s.suspAt = Date.now();
        save(true);
        e.target.textContent = t(s.susp ? 'verb.resume' : 'verb.pause');
        toast(t(s.susp ? 'verb.paused' : 'verb.resumed'));
      },
    }, t(state.verbs[inf].susp ? 'verb.resume' : 'verb.pause')) : null);

  // Примеры с озвучкой и «шэдоуингом»: наверху — по одному на изучаемое время, остальные — в блоках времён
  const allEx = examplesOf(inf);
  const exRow = (ex, meta = true) => {
    const result = h('div.shadow-result');
    const rcSlot = h('div.rc-slot');
    return h('div.example',
      h('div.ex-es', exampleNode(ex), ' ', audioBtn(() => plainExample(ex)), audioBtn(() => plainExample(ex), { slow: true, label: t('common.slow') }),
        canRecognize() ? h('button.icon-btn', { type: 'button', 'aria-label': t('verb.shadow.label'), title: t('verb.shadow.title'), onclick: (e) => shadow(ex, result, e.currentTarget) }, icon('mic', 20)) : null,
        recordIconBtn(() => plainExample(ex), rcSlot)),
      h('div.ex-ru', exampleTr(ex)),
      meta ? h('div.ex-meta', TENSE[ex.t].es) : null,
      result,
      rcSlot);
  };
  const okP = (e) => state.settings.vosotros || e.p !== 4;
  const featured = [];
  const order = [...unlocked, ...TENSES.map((t) => t.id).filter((t) => !unlocked.includes(t))];
  for (const t of order) {
    if (featured.length >= 6 || (featured.length >= 3 && !unlocked.includes(t))) break;
    const ex = allEx.find((e) => e.t === t && okP(e)) || allEx.find((e) => e.t === t);
    if (ex) featured.push(ex);
  }
  const exs = featured.map((ex) => exRow(ex));

  // Все времена
  const tables = TENSES.filter((x) => hasTense(inf, x.id)).map((tense) => {
    const irr = isIrregularIn(inf, tense.id);
    const tEx = allEx.filter((e) => e.t === tense.id);
    return h('details.tense-block', { open: unlocked.includes(tense.id) && unlocked.length <= 4 },
      h('summary', h('span', tense.es), irr ? h('span.chip.small.warn', t('verb.irregular')) : null, h('small.muted', ' ' + tenseText(tense.id).name)),
      conjTable(inf, tense.id),
      tEx.length ? h('div.tense-examples', tEx.map((ex) => exRow(ex, false))) : null);
  });

  root.append(h('div.page',
    head, chips, forms, actions,
    prog.length ? h('section.card', h('div.card-title', t('verb.progress')), prog) : null,
    isIntroduced(inf) ? (isPro() ? historyBlock(inf) : lockedHistory()) : null,
    exs.length ? h('section', h('h2', t('verb.examples')), h('p.muted.small', allEx.length > exs.length ? t('verb.examples.hint.more', { n: allEx.length - exs.length }) : t('verb.examples.hint')), exs) : null,
    h('section', h('h2', t('verb.conjugation')), h('p.muted.small', tn('verb.conjugation.legend', { irr: (c) => h('span.irr', c), orth: (c) => h('span.orth', c) })), tables)));
}

// Без Pro: журнал ведётся, а история по глаголу — в Pro
function lockedHistory() {
  return h('button.tense-block.locked-block', { type: 'button', onclick: () => openPro() }, h('span', t('verb.history')), proBadge());
}

// История ответов по глаголу из журнала (загружается при раскрытии)
function historyBlock(inf) {
  const list = h('div.history', h('p.small.muted', t('common.loading')));
  const mine = (id) => id === idM(inf) || id.startsWith(`c:${inf}:`);
  const when = (ts) => fmtDateTime(ts, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const draw = async () => {
    let rows;
    try {
      rows = (await logRange()).filter((r) => mine(r.id)).reverse();
    } catch {
      list.replaceChildren(h('p.small.muted', t('log.unavailable')));
      return;
    }
    if (!rows.length) {
      list.replaceChildren(h('p.small.muted', t('verb.history.empty')));
      return;
    }
    list.replaceChildren(...[
      ...rows.slice(0, 30).map((r) => {
        const tense = r.id.split(':')[2];
        const what = tense && TENSE[tense] ? TENSE[tense].es + (r.p != null ? ' · ' + personShort(tense, r.p) : '') : t('verb.meaning');
        return h('div.hist-row',
          h('span.hist-mark' + (r.g > 1 ? '.ok' : '.bad'), { 'aria-label': t(r.g > 1 ? 'verb.history.ok' : 'verb.history.bad') }, r.g > 1 ? '✓' : '✗'),
          h('div', h('div', what), h('small.muted', `${when(r.t)} · ${exName(r.ex)}`)));
      }),
      rows.length > 30 ? h('p.small.muted', t('verb.history.more', { shown: 30, total: rows.length })) : null,
    ].filter(Boolean));
  };
  const box = h('details.tense-block', { ontoggle: () => { if (box.open) draw(); } }, h('summary', t('verb.history')), list);
  return box;
}

function progRow(label, c) {
  const s = c?.s || 0;
  const due = c?.due ? (c.due - Date.now()) / 86400000 : 0;
  return h('div.prog-row',
    h('span.pr-label', label),
    bar(Math.min(1, s / MASTERED_S), s >= MASTERED_S ? 'ok' : ''),
    h('small.muted', c?.reps ? (due <= 0 ? t('verb.due.today') : t('verb.due.in', { time: fmtDays(due) })) : '—'));
}

async function shadow(ex, out, btn) {
  const text = plainExample(ex);
  btn.classList.add('rec');
  out.replaceChildren(h('span.muted.small', t('verb.shadow.speak')));
  try {
    const alts = await listen({ lang: state.settings.recogLang, timeout: 12000 });
    btn.classList.remove('rec');
    if (!alts.length) {
      out.replaceChildren(h('span.muted.small', t('verb.shadow.nothing')));
      return;
    }
    const r = compareSpeech(alts, text, exampleForm(ex));
    const pct = Math.round(r.score * 100);
    out.replaceChildren(
      h('div.shadow-words', r.words.map((w) => h('span.' + (w.ok ? 'w-ok' : 'w-bad') + (w.verb ? '.w-verb' : ''), w.w + ' '))),
      r.words.some((w) => w.verb && !w.ok) ? h('div.small.muted', t('verb.shadow.verbOff')) : null,
      h('div.small', h('b', pct + '%'), ' ', pct >= 90 ? '¡Excelente!' : t(pct >= 70 ? 'verb.shadow.good' : 'verb.shadow.again')),
    );
  } catch (e) {
    btn.classList.remove('rec');
    out.replaceChildren(h('span.muted.small', speechErrorText(e)));
  }
}

