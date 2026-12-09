// Времена: список и теория.
import { h, icon, toast, confirmDialog } from './dom.js';
import { audioBtn, bar, conjTable, say, personShort, exampleNode, plainExample } from './common.js';
import { recordIconBtn } from './voice.js';
import { VERBS, conjugate, irregularPersons, highlight } from '../engine/conjugate.js';
import { TENSES, TENSE, IMPERATIVE } from '../data/tenses.js';
import { exampleTr, tenseText } from '../data/lang.js';
import { state, save } from '../store.js';
import { tenseMastery, unlockTense, buildPractice, isIntroduced, examplesOf, shuffle } from '../scheduler.js';
import { startSession } from './session.js';
import { segs } from './dom.js';
import { t } from '../i18n.js';
import { isLockedTense, isLockedVerb, canTrial, TRIAL_COUNT } from '../pro.js';
import { openPro, proBadge } from './pro.js';

// Наклонение (поле mood в data/tenses.js) → ключ названия
const MOODS = { Indicativo: 'tense.mood.indicativo', Subjuntivo: 'tense.mood.subjuntivo', Imperativo: 'tense.mood.imperativo', Perífrasis: 'tense.mood.perifrasis' };

export function renderTenses(root) {
  const mastery = tenseMastery();
  const items = TENSES.map((tense) => {
    const on = state.unlocked.includes(tense.id);
    const m = mastery[tense.id];
    // Теория открыта всем; метка Pro — у времени, которое без Pro не добавить в занятия
    const pro = !on && isLockedTense(tense.id);
    return h('a.tense-row' + (on ? '.on' : ''), { href: '#/tense/' + tense.id },
      h('div.tr-main',
        h('div.tr-name', tense.es, ' ', h('span.chip.small', tense.lvl), pro ? proBadge() : on ? null : h('span.tr-lock', icon('lock', 14))),
        h('div.tr-ru.muted.small', tenseText(tense.id).name),
        on && m.total ? h('div.tr-bar', bar(m.mastered / m.total, 'ok'), h('small.muted', t('tenses.progress', { mastered: m.mastered, total: m.total, started: m.started }))) : null),
      h('span.tr-model', tense.model));
  });
  root.append(h('div.page',
    h('h1', t('tenses.title')),
    h('p.muted.small', t('tenses.text')),
    h('div.tense-list', items)));
}

const MODELS = ['hablar', 'comer', 'vivir'];
const AUX_RE = /^(he|has|ha|hemos|habéis|han|había|habías|habíamos|habíais|habían|habré|habrás|habrá|habremos|habréis|habrán|habría|habrías|habríamos|habríais|habrían|haya|hayas|hayamos|hayáis|hayan|hubiera|hubieras|hubiéramos|hubierais|hubieran|hubiese|hubieses|hubiésemos|hubieseis|hubiesen|estoy|estás|está|estamos|estáis|están) /;

function endingNode(inf, t, f) {
  const aux = f.match(AUX_RE);
  if (aux) {
    const rest = f.slice(aux[0].length);
    const m = rest.match(/^(.*?)(ado|ido|ando|iendo)$/);
    return h('span', h('b.end', aux[1]), ' ', m ? [m[1], h('b.end', m[2])] : rest);
  }
  const neg = f.startsWith('no ') ? 'no ' : '';
  const g = f.slice(neg.length);
  const stem = t === 'fut' || t === 'cond' ? inf : inf.slice(0, -2);
  if (g.startsWith(stem)) return h('span', neg, stem, h('b.end', g.slice(stem.length)));
  return h('span', f);
}

export function renderTense(root, { id }) {
  const T = TENSE[id];
  if (!T) {
    root.append(h('div.page', h('p', t('tense.notFound'))));
    return;
  }
  const X = tenseText(id);
  const on = state.unlocked.includes(id);
  const locked = isLockedTense(id);
  const m = tenseMastery()[id];

  // Таблица окончаний на трёх моделях
  const C = MODELS.map((inf) => conjugate(inf).T[id]);
  const rows = [];
  for (let p = 0; p < 6; p++) {
    if (!C[0][p]) continue;
    rows.push(h('tr', h('th', personShort(id, p)), MODELS.map((inf, i) => h('td', {
      onclick: () => say(C[i][p][0]),
    }, endingNode(inf, id, C[i][p][0])))));
  }
  const endTable = h('table.end-table', h('thead', h('tr', h('th', ''), MODELS.map((x) => h('th', x)))), h('tbody', rows));

  // Неправильные глаголы этого времени (вычисляются движком)
  const irrBox = h('div.chips');
  const irrDetails = h('details.irr-details', {
    ontoggle: (e) => {
      if (!e.target.open || irrBox.childElementCount) return;
      const list = [];
      for (const v of VERBS) {
        const ps = irregularPersons(v.inf, id);
        if (!ps.length) continue;
        const p = ps.includes(0) ? 0 : ps[0];
        list.push(h('a.chip.small', { href: '#/verb/' + encodeURIComponent(v.inf) }, h('b', v.inf), ' → ', segs(highlight(v.inf, id, p))));
      }
      irrBox.replaceChildren(...list);
      irrCount.textContent = ` (${list.length})`;
    },
  });
  const irrCount = h('span');
  irrDetails.append(h('summary', t('tense.irregular.all'), irrCount), h('p.muted.small', t('tense.irregular.hint')), irrBox);

  const unlockBtn = on
    ? h('button.btn.ghost', {
      type: 'button',
      onclick: async () => {
        if (state.unlocked.length <= 1) return toast(t('tense.remove.last'));
        const ok = await confirmDialog(t('tense.remove.title'), t('tense.remove.text'), t('tense.remove.ok'));
        if (!ok) return;
        state.unlocked = state.unlocked.filter((x) => x !== id);
        (state.unlockedAt ||= {})[id] = Date.now();
        save(true);
        root.replaceChildren();
        renderTense(root, { id });
      },
    }, t('tense.remove'))
    : locked ? h('button.btn.primary', { type: 'button', onclick: () => openPro() }, t('tense.add'), proBadge())
    : h('button.btn.primary', {
      type: 'button',
      onclick: () => {
        unlockTense(id);
        toast(t('tense.added', { name: T.es }));
        root.replaceChildren();
        renderTense(root, { id });
      },
    }, t('tense.add'));

  const practiceVerbs = () => {
    const intro = VERBS.filter((v) => isIntroduced(v.inf)).map((v) => v.inf);
    return intro.length >= 8 ? intro : VERBS.slice(0, 30).map((v) => v.inf);
  };
  // Закрытое время: одна пробная тренировка на знакомых бесплатных глаголах (следов в расписании не оставляет),
  // дальше — лист покупки
  const trial = () => {
    const free = VERBS.filter((v) => !isLockedVerb(v.inf));
    const intro = free.filter((v) => isIntroduced(v.inf)).map((v) => v.inf);
    const queue = buildPractice({
      tenses: [id], verbs: intro.length >= 8 ? intro : free.slice(0, 30).map((v) => v.inf),
      count: TRIAL_COUNT, exercises: ['type', 'choice', 'context', 'cloze'], trial: true,
    });
    // Проба отмечается использованной на первом ответе (js/ui/session.js)
    startSession(queue, { mode: 'trial', title: T.es, trial: id });
  };
  const practiceBtn = locked ? (canTrial(id)
    ? h('button.btn.ghost', { type: 'button', onclick: trial }, t('pro.trial.try')) // проба бесплатна — без замка
    : h('button.btn.ghost', { type: 'button', onclick: () => openPro() }, t('tense.practice'), proBadge())) : h('button.btn.ghost', {
    type: 'button',
    onclick: () => startSession(buildPractice({ tenses: [id], verbs: practiceVerbs(), count: 20, exercises: ['type', 'choice', 'context', 'cloze', 'type'] }), { mode: 'practice' }),
  }, t('tense.practice'));

  // Примеры из разных глаголов: из уже изученных, а если их мало — из самых частотных
  const exPool = (verbs) => verbs.flatMap((inf) => examplesOf(inf)
    .filter((e) => e.t === id && (state.settings.vosotros || e.p !== 4)).map((e) => [inf, e]));
  let pool = exPool(VERBS.filter((v) => isIntroduced(v.inf)).map((v) => v.inf));
  if (pool.length < 10) pool = exPool(VERBS.slice(0, 60).map((v) => v.inf));
  const exBox = h('div');
  const drawExamples = () => exBox.replaceChildren(...shuffle(pool).slice(0, 5).map(([inf, ex]) => {
    const rcSlot = h('div.rc-slot');
    return h('div.example',
      h('div.ex-es', exampleNode(ex), ' ', audioBtn(() => plainExample(ex)), recordIconBtn(() => plainExample(ex), rcSlot)),
      h('div.ex-ru', exampleTr(ex)),
      h('a.ex-meta', { href: '#/verb/' + encodeURIComponent(inf) }, inf),
      rcSlot);
  }));
  drawExamples();
  const examplesCard = pool.length ? h('section.card', h('div.card-title', t('tense.examples')), exBox,
    pool.length > 5 ? h('button.link', { type: 'button', onclick: drawExamples }, t('tense.examples.more')) : null) : null;

  const idx = TENSES.findIndex((t) => t.id === id);
  const prev = TENSES[idx - 1];
  const next = TENSES[idx + 1];

  root.append(h('div.page.tense-page',
    h('div.verb-head', h('a.icon-btn', { href: '#/tenses', 'aria-label': t('common.back') }, icon('back')),
      h('div', h('h1', T.es), h('div.muted', X.name))),
    h('div.chips', h('span.chip.small', T.lvl), h('span.chip.small', MOODS[T.mood] ? t(MOODS[T.mood]) : T.mood), h('span.chip.small' + (on ? '.ok' : ''), t(on ? 'tense.on' : 'tense.off'))),
    on && m.total ? h('div.tr-bar', bar(m.mastered / m.total, 'ok'), h('small.muted', t('tense.mastered', { mastered: m.mastered, total: m.total }))) : null,
    h('div.btn-row.wrap', unlockBtn, practiceBtn),
    h('section.card', h('div.card-title', t('tense.what')), h('p', X.what)),
    h('section.card', h('div.card-title', t('tense.use')),
      X.use.map((u) => h('div.example', h('div.small.muted', u.t), h('div.ex-es', u.es, ' ', audioBtn(u.es)), h('div.ex-ru', u.tr)))),
    h('section.card', h('div.card-title', t('tense.form')), h('p', X.form), endTable,
      h('p.muted.small', t('tense.tapToHear'))),
    X.irr.length ? h('section.card', h('div.card-title', t('tense.irregular')), h('ul', X.irr.map((x) => h('li', x))), irrDetails) : h('section.card', irrDetails),
    h('section.card', h('div.card-title', t('tense.markers')), h('div.chips', X.markers.map((x) => h('span.chip.small', x)))),
    examplesCard,
    X.tips.length ? h('section.card', h('div.card-title', icon('bulb', 16), ' ' + t('tense.tips')), h('ul', X.tips.map((x) => h('li', x)))) : null,
    h('section.card', h('div.card-title', t('tense.serTener')),
      h('div.two-col', conjTable('ser', id, { compact: true }), conjTable('tener', id, { compact: true }))),
    h('div.btn-row.nav-row',
      prev ? h('a.btn.ghost', { href: '#/tense/' + prev.id }, '← ' + prev.es) : h('span'),
      next ? h('a.btn.ghost', { href: '#/tense/' + next.id }, next.es + ' →') : h('span'))));
}

