// Список глаголов и страница глагола.
import { h, icon, pl, toast } from './dom.js';
import { audioBtn, conjTable, exampleNode, plainExample, exampleForm, tenseChip, bar, say, exName, personShort } from './common.js';
import { logRange } from '../log.js';
import { VERBS, BY_INF, conjugate, verbGroups, GROUPS, hasTense, isIrregularIn } from '../engine/conjugate.js';
import { TENSES, TENSE } from '../data/tenses.js';
import { state, save } from '../store.js';
import {
  verbStatus, examplesOf, idM, idC, isIntroduced, learnVerbQueue, buildPractice, unlockedTenses, MASTERED_S,
} from '../scheduler.js';
import { startSession } from './session.js';
import { compareSpeech } from '../check.js';
import { listen, canRecognize, speechErrorText } from '../speech.js';
import { recordIconBtn } from './voice.js';
import { fmtDays } from './dom.js';

const STATUS = {
  new: ['Новый', 'st-new'],
  learning: ['Изучаю', 'st-learning'],
  known: ['Выучен', 'st-known'],
  leech: ['Трудный', 'st-leech'],
  susp: ['На паузе', 'st-susp'],
};

const filters = { q: '', status: 'all', lvl: 'all', group: 'all' };

export function renderVerbs(root) {
  const list = h('div.verb-list');
  const summary = h('div.muted.small');
  const search = h('input.search', {
    type: 'search', placeholder: 'Поиск: hablar или «говорить»', value: filters.q, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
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
    h('option', { value: 'all' }, 'Все группы'),
    Object.entries(GROUPS).map(([k, v]) => h('option', { value: k, selected: filters.group === k }, v)));

  root.append(h('div.page',
    h('h1', 'Глаголы'),
    h('div.search-wrap', icon('search', 18), search),
    chipRow('status', [['all', 'Все'], ['learning', 'Изучаю'], ['known', 'Выучены'], ['new', 'Новые'], ['leech', 'Трудные'], ['susp', 'На паузе']]),
    chipRow('lvl', [['all', 'Все уровни'], ['A1', 'A1'], ['A2', 'A2'], ['B1', 'B1'], ['B2', 'B2']]),
    groupSel,
    summary,
    list));

  function draw() {
    const q = filters.q.trim().toLowerCase();
    const qf = q.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const rows = [];
    let n = 0;
    for (const v of VERBS) {
      if (filters.lvl !== 'all' && v.lvl !== filters.lvl) continue;
      const st = verbStatus(v.inf);
      if (filters.status !== 'all' && st !== filters.status) continue;
      if (q) {
        const inf = v.inf.normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (!inf.includes(qf) && !v.ru.toLowerCase().includes(q)) continue;
      }
      if (filters.group !== 'all' && !verbGroups(v.inf).includes(filters.group)) continue;
      n++;
      if (rows.length < 400) {
        const [label, cls] = STATUS[st];
        rows.push(h('a.verb-row', { href: '#/verb/' + encodeURIComponent(v.inf) },
          h('span.dot.' + cls, { title: label }),
          h('span.vr-inf', v.inf),
          h('span.vr-ru', v.ru),
          h('span.vr-lvl', v.lvl)));
      }
    }
    summary.textContent = `Найдено: ${pl(n, 'глагол', 'глагола', 'глаголов')}`;
    list.replaceChildren(...rows);
  }
  draw();
}

export function renderVerb(root, { inf }) {
  const v = BY_INF[inf];
  if (!v) {
    root.append(h('div.page', h('p', 'Глагол не найден.'), h('a.btn', { href: '#/verbs' }, 'К списку')));
    return;
  }
  const C = conjugate(inf);
  const st = verbStatus(inf);
  const groups = verbGroups(inf);
  const unlocked = unlockedTenses();

  const head = h('div.verb-head',
    h('a.icon-btn', { href: '#/verbs', 'aria-label': 'Назад' }, icon('back')),
    h('div',
      h('div.verb-title', h('span.verb-inf.xl', inf), audioBtn(inf), audioBtn(inf, { slow: true, label: 'Медленно' })),
      h('div.verb-ru', v.ru)));

  const chips = h('div.chips',
    h('span.chip.small', v.lvl),
    h('span.chip.small.' + STATUS[st][1], STATUS[st][0]),
    groups.map((g) => h('span.chip.small.group', GROUPS[g])));

  const forms = h('div.kv',
    h('div', h('small.muted', 'Герундий'), h('b', C.ger), audioBtn(C.ger)),
    h('div', h('small.muted', 'Причастие'), h('b', C.pp), audioBtn(C.pp)));

  // Прогресс по временам
  const prog = [];
  if (isIntroduced(inf)) {
    const m = state.cards[idM(inf)];
    prog.push(progRow('Значение', m));
    for (const t of TENSES) {
      const c = state.cards[idC(inf, t.id)];
      if (c && c.reps) prog.push(progRow(t.es, c));
    }
  }

  const actions = h('div.btn-row.wrap',
    !isIntroduced(inf)
      ? h('button.btn.primary', { type: 'button', onclick: () => startSession(learnVerbQueue(inf), { mode: 'learn' }) }, 'Учить сейчас')
      : h('button.btn.primary', { type: 'button', onclick: () => startSession(buildPractice({ tenses: unlocked, verbs: [inf], count: 12, exercises: ['type', 'type', 'choice', 'cloze'] }), { mode: 'practice' }) }, 'Тренировать'),
    isIntroduced(inf) ? h('button.btn.ghost', {
      type: 'button',
      onclick: (e) => {
        const s = state.verbs[inf];
        s.susp = !s.susp;
        s.suspAt = Date.now();
        save(true);
        e.target.textContent = s.susp ? 'Вернуть в занятия' : 'Поставить на паузу';
        toast(s.susp ? 'Глагол не будет появляться в занятиях.' : 'Глагол снова в занятиях.');
      },
    }, state.verbs[inf].susp ? 'Вернуть в занятия' : 'Поставить на паузу') : null);

  // Примеры с озвучкой и «шэдоуингом»: наверху — по одному на изучаемое время, остальные — в блоках времён
  const allEx = examplesOf(inf);
  const exRow = (ex, meta = true) => {
    const result = h('div.shadow-result');
    const rcSlot = h('div.rc-slot');
    return h('div.example',
      h('div.ex-es', exampleNode(ex), ' ', audioBtn(() => plainExample(ex)), audioBtn(() => plainExample(ex), { slow: true, label: 'Медленно' }),
        canRecognize() ? h('button.icon-btn', { type: 'button', 'aria-label': 'Повторить за диктором', title: 'Проверить произношение', onclick: (e) => shadow(ex, result, e.currentTarget) }, icon('mic', 20)) : null,
        recordIconBtn(() => plainExample(ex), rcSlot)),
      h('div.ex-ru', ex.ru),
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
  const tables = TENSES.filter((t) => hasTense(inf, t.id)).map((t) => {
    const irr = isIrregularIn(inf, t.id);
    const tEx = allEx.filter((e) => e.t === t.id);
    return h('details.tense-block', { open: unlocked.includes(t.id) && unlocked.length <= 4 },
      h('summary', h('span', t.es), irr ? h('span.chip.small.warn', 'неправ.') : null, h('small.muted', ' ' + t.ru)),
      conjTable(inf, t.id),
      tEx.length ? h('div.tense-examples', tEx.map((ex) => exRow(ex, false))) : null);
  });

  root.append(h('div.page',
    head, chips, forms, actions,
    prog.length ? h('section.card', h('div.card-title', 'Прогресс'), prog) : null,
    isIntroduced(inf) ? historyBlock(inf) : null,
    exs.length ? h('section', h('h2', 'Примеры'), h('p.muted.small', 'Слушайте и повторяйте вслух: 🎤 — проверка произношения, ⏺ — запишите себя и сравните с образцом.', allEx.length > exs.length ? ` Ещё ${allEx.length - exs.length} — в таблицах времён ниже.` : ''), exs) : null,
    h('section', h('h2', 'Спряжение'), h('p.muted.small', h('span.irr', 'Выделено'), ' — отличие от правильного спряжения, ', h('span.orth', 'жёлтым'), ' — орфография. Нажмите на форму, чтобы услышать.'), tables)));
}

// История ответов по глаголу из журнала (загружается при раскрытии)
function historyBlock(inf) {
  const list = h('div.history', h('p.small.muted', 'Загрузка…'));
  const mine = (id) => id === idM(inf) || id.startsWith(`c:${inf}:`);
  const when = (t) => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const draw = async () => {
    let rows;
    try {
      rows = (await logRange()).filter((r) => mine(r.id)).reverse();
    } catch {
      list.replaceChildren(h('p.small.muted', 'Журнал ответов недоступен в этом браузере.'));
      return;
    }
    if (!rows.length) {
      list.replaceChildren(h('p.small.muted', 'Ответов по этому глаголу в журнале пока нет.'));
      return;
    }
    list.replaceChildren(...[
      ...rows.slice(0, 30).map((r) => {
        const tense = r.id.split(':')[2];
        const what = tense && TENSE[tense] ? TENSE[tense].es + (r.p != null ? ' · ' + personShort(tense, r.p) : '') : 'Значение';
        return h('div.hist-row',
          h('span.hist-mark' + (r.g > 1 ? '.ok' : '.bad'), { 'aria-label': r.g > 1 ? 'верно' : 'ошибка' }, r.g > 1 ? '✓' : '✗'),
          h('div', h('div', what), h('small.muted', `${when(r.t)} · ${exName(r.ex)}`)));
      }),
      rows.length > 30 ? h('p.small.muted', `Показаны последние 30 из ${rows.length}.`) : null,
    ].filter(Boolean));
  };
  const box = h('details.tense-block', { ontoggle: () => { if (box.open) draw(); } }, h('summary', 'История ответов'), list);
  return box;
}

function progRow(label, c) {
  const s = c?.s || 0;
  const due = c?.due ? (c.due - Date.now()) / 86400000 : 0;
  return h('div.prog-row',
    h('span.pr-label', label),
    bar(Math.min(1, s / MASTERED_S), s >= MASTERED_S ? 'ok' : ''),
    h('small.muted', c?.reps ? (due <= 0 ? 'сегодня' : 'через ' + fmtDays(due)) : '—'));
}

async function shadow(ex, out, btn) {
  const text = plainExample(ex);
  btn.classList.add('rec');
  out.replaceChildren(h('span.muted.small', 'Говорите…'));
  try {
    const alts = await listen({ lang: state.settings.recogLang, timeout: 12000 });
    btn.classList.remove('rec');
    if (!alts.length) {
      out.replaceChildren(h('span.muted.small', 'Ничего не услышал.'));
      return;
    }
    const r = compareSpeech(alts, text, exampleForm(ex));
    const pct = Math.round(r.score * 100);
    out.replaceChildren(
      h('div.shadow-words', r.words.map((w) => h('span.' + (w.ok ? 'w-ok' : 'w-bad') + (w.verb ? '.w-verb' : ''), w.w + ' '))),
      r.words.some((w) => w.verb && !w.ok) ? h('div.small.muted', 'Форма глагола распознана неточно — проверьте ударение и окончание.') : null,
      h('div.small', h('b', pct + '%'), ' ', pct >= 90 ? '¡Excelente!' : pct >= 70 ? 'Хорошо, но есть неточности.' : 'Послушайте ещё раз и повторите.'),
    );
  } catch (e) {
    btn.classList.remove('rec');
    out.replaceChildren(h('span.muted.small', speechErrorText(e)));
  }
}

