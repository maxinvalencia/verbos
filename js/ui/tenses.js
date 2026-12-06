// Времена: список и теория.
import { h, icon, toast, confirmDialog } from './dom.js';
import { audioBtn, bar, conjTable, say, personShort, exampleNode, plainExample } from './common.js';
import { recordIconBtn } from './voice.js';
import { VERBS, conjugate, irregularPersons, highlight } from '../engine/conjugate.js';
import { TENSES, TENSE, IMPERATIVE } from '../data/tenses.js';
import { state, save } from '../store.js';
import { tenseMastery, unlockTense, buildPractice, isIntroduced, examplesOf, shuffle } from '../scheduler.js';
import { startSession } from './session.js';
import { segs } from './dom.js';

const MOODS = { Indicativo: 'Изъявительное', Subjuntivo: 'Сослагательное (субхунтив)', Imperativo: 'Повелительное', Perífrasis: 'Описательная конструкция' };

export function renderTenses(root) {
  const mastery = tenseMastery();
  const items = TENSES.map((t) => {
    const on = state.unlocked.includes(t.id);
    const m = mastery[t.id];
    return h('a.tense-row' + (on ? '.on' : ''), { href: '#/tense/' + t.id },
      h('div.tr-main',
        h('div.tr-name', t.es, ' ', h('span.chip.small', t.lvl), on ? null : h('span.tr-lock', icon('lock', 14))),
        h('div.tr-ru.muted.small', t.ru),
        on && m.total ? h('div.tr-bar', bar(m.mastered / m.total, 'ok'), h('small.muted', `${m.mastered}/${m.total} выучено · ${m.started} начато`)) : null),
      h('span.tr-model', t.model));
  });
  root.append(h('div.page',
    h('h1', 'Времена'),
    h('p.muted.small', 'Порядок — от простого к сложному, как в программах Instituto Cervantes. Открывайте новое время, когда предыдущее уже уверенно получается.'),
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
    root.append(h('div.page', h('p', 'Время не найдено.')));
    return;
  }
  const on = state.unlocked.includes(id);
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
  irrDetails.append(h('summary', 'Все неправильные глаголы этого времени', irrCount), h('p.muted.small', 'Выделено отличие от правильного спряжения. Нажмите, чтобы открыть глагол.'), irrBox);

  const unlockBtn = on
    ? h('button.btn.ghost', {
      type: 'button',
      onclick: async () => {
        if (state.unlocked.length <= 1) return toast('Должно остаться хотя бы одно время.');
        const ok = await confirmDialog('Убрать из занятий?', 'Карточки этого времени перестанут появляться. Прогресс сохранится.', 'Убрать');
        if (!ok) return;
        state.unlocked = state.unlocked.filter((x) => x !== id);
        (state.unlockedAt ||= {})[id] = Date.now();
        save(true);
        root.replaceChildren();
        renderTense(root, { id });
      },
    }, 'Убрать из занятий')
    : h('button.btn.primary', {
      type: 'button',
      onclick: () => {
        unlockTense(id);
        toast(`${T.es} добавлено в ежедневные занятия.`);
        root.replaceChildren();
        renderTense(root, { id });
      },
    }, 'Добавить в занятия');

  const practiceVerbs = () => {
    const intro = VERBS.filter((v) => isIntroduced(v.inf)).map((v) => v.inf);
    return intro.length >= 8 ? intro : VERBS.slice(0, 30).map((v) => v.inf);
  };
  const practiceBtn = h('button.btn.ghost', {
    type: 'button',
    onclick: () => startSession(buildPractice({ tenses: [id], verbs: practiceVerbs(), count: 20, exercises: ['type', 'choice', 'context', 'cloze', 'type'] }), { mode: 'practice' }),
  }, 'Потренировать');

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
      h('div.ex-ru', ex.ru),
      h('a.ex-meta', { href: '#/verb/' + encodeURIComponent(inf) }, inf),
      rcSlot);
  }));
  drawExamples();
  const examplesCard = pool.length ? h('section.card', h('div.card-title', 'Примеры с разными глаголами'), exBox,
    pool.length > 5 ? h('button.link', { type: 'button', onclick: drawExamples }, 'Другие примеры') : null) : null;

  const idx = TENSES.findIndex((t) => t.id === id);
  const prev = TENSES[idx - 1];
  const next = TENSES[idx + 1];

  root.append(h('div.page.tense-page',
    h('div.verb-head', h('a.icon-btn', { href: '#/tenses', 'aria-label': 'Назад' }, icon('back')),
      h('div', h('h1', T.es), h('div.muted', T.ru))),
    h('div.chips', h('span.chip.small', T.lvl), h('span.chip.small', MOODS[T.mood] || T.mood), h('span.chip.small' + (on ? '.ok' : ''), on ? 'В занятиях' : 'Не изучается')),
    on && m.total ? h('div.tr-bar', bar(m.mastered / m.total, 'ok'), h('small.muted', `${m.mastered} из ${m.total} глаголов выучено`)) : null,
    h('div.btn-row.wrap', unlockBtn, practiceBtn),
    h('section.card', h('div.card-title', 'Что выражает'), h('p', T.what)),
    h('section.card', h('div.card-title', 'Когда употребляется'),
      T.use.map((u) => h('div.example', h('div.small.muted', u.t), h('div.ex-es', u.es, ' ', audioBtn(u.es)), h('div.ex-ru', u.ru)))),
    h('section.card', h('div.card-title', 'Как образуется'), h('p', T.form), endTable,
      h('p.muted.small', 'Нажмите на форму, чтобы услышать.')),
    T.irr.length ? h('section.card', h('div.card-title', 'Неправильные формы'), h('ul', T.irr.map((x) => h('li', x))), irrDetails) : h('section.card', irrDetails),
    h('section.card', h('div.card-title', 'Слова-маркеры'), h('div.chips', T.markers.map((x) => h('span.chip.small', x)))),
    examplesCard,
    T.tips.length ? h('section.card', h('div.card-title', icon('bulb', 16), ' Советы'), h('ul', T.tips.map((x) => h('li', x)))) : null,
    h('section.card', h('div.card-title', 'Пример: ser и tener'),
      h('div.two-col', conjTable('ser', id, { compact: true }), conjTable('tener', id, { compact: true }))),
    h('div.btn-row.nav-row',
      prev ? h('a.btn.ghost', { href: '#/tense/' + prev.id }, '← ' + prev.es) : h('span'),
      next ? h('a.btn.ghost', { href: '#/tense/' + next.id }, next.es + ' →') : h('span'))));
}

