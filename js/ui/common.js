// Общие элементы интерфейса: озвучка форм, таблицы спряжения, примеры.
import { h, icon, segs } from './dom.js';
import { conjugate, highlight, PERSONS, PERSONS_SHORT, BY_INF } from '../engine/conjugate.js';
import { TENSE, IMPERATIVE } from '../data/tenses.js';
import { state } from '../store.js';
import { speak, canSpeak } from '../speech.js';

export const say = (text, slow = false, onend = undefined) =>
  speak(text, { rate: slow ? Math.max(0.5, state.settings.ttsRate - 0.35) : state.settings.ttsRate, voiceURI: state.settings.voiceURI, onend });

const PRON = ['yo', 'tú', 'él', 'nosotros', 'vosotros', 'ellos'];
// Текст для озвучки формы (с местоимением, если включено)
export function spokenForm(tense, p, f) {
  if (IMPERATIVE.has(tense)) return `¡${f}!`;
  if (!state.settings.pronounAudio || f.startsWith('hay')) return f;
  return `${PRON[p]} ${f}`;
}

export function audioBtn(getText, { label = 'Прослушать', slow = false, cls = '' } = {}) {
  if (!canSpeak()) return null;
  return h('button.icon-btn' + (cls ? '.' + cls : ''), {
    type: 'button',
    'aria-label': label,
    title: label,
    onclick: (e) => {
      e.stopPropagation();
      say(typeof getText === 'function' ? getText() : getText, slow);
    },
  }, icon(slow ? 'turtle' : 'play', 20));
}

// Названия упражнений для статистики и истории ответов
const EX_NAMES = {
  type: 'Ввод формы', choice: 'Выбор из вариантов', context: 'Контекстные фразы', cloze: 'Примеры с пропуском',
  build: 'Сборка фразы', translate: 'Перевод фразы',
  listen: 'Диктант', speak: 'Речь', analyze: 'Узнать форму', table: 'Вся таблица',
  'm-choice-es': 'Значение: выбор', 'm-choice-ru': 'Значение: выбор', 'm-type': 'Значение: ввод',
  'm-listen': 'Значение: на слух', 'm-speak': 'Значение: вслух', known: 'Уже знаю',
};
export const exName = (ex) => EX_NAMES[ex] || 'Другое';

export const personLabel = (tense, p) => (IMPERATIVE.has(tense) ? ['—', 'tú', 'usted', 'nosotros', 'vosotros', 'ustedes'][p] : PERSONS[p]);
export const personShort = (tense, p) => (IMPERATIVE.has(tense) ? ['—', 'tú', 'usted', 'nosotros', 'vosotros', 'ustedes'][p] : PERSONS_SHORT[p]);

export function tenseChip(t, { ru = true } = {}) {
  const T = TENSE[t];
  return h('span.chip.tense-chip', { title: T.ru }, T.es, ru ? h('small', ' · ' + T.ru) : null);
}

// Таблица одного времени: подсветка неправильных мест, тап — озвучка
export function conjTable(inf, tense, { compact = false } = {}) {
  const T = conjugate(inf).T[tense];
  const rows = [];
  for (let p = 0; p < 6; p++) {
    const cell = T[p];
    if (!cell) continue;
    if (!state.settings.vosotros && p === 4 && compact) continue;
    const main = highlight(inf, tense, p, 0);
    const alt = cell.length > 1 ? cell.slice(1) : [];
    rows.push(h('div.conj-row', {
      role: 'button',
      tabindex: '0',
      onclick: () => say(spokenForm(tense, p, cell[0])),
      onkeydown: (e) => { if (e.key === 'Enter') say(spokenForm(tense, p, cell[0])); },
    },
    h('span.conj-p', personShort(tense, p)),
    h('span.conj-f', segs(main), alt.length ? h('small.alt', ' / ' + alt.join(' / ')) : null)));
  }
  return h('div.conj-table', rows);
}

// Пример: «Mi abuela [habla] tres idiomas.» → разметка с выделенной формой
export function exampleNode(ex, { blank = false, reveal = false } = {}) {
  const m = ex.es.match(/^(.*)\[(.+?)\](.*)$/);
  if (!m) return h('span', ex.es);
  const [, a, f, b] = m;
  if (blank && !reveal) return h('span', a, h('span.blank', ' '.repeat(Math.max(6, f.length))), b);
  return h('span', a, h('b.ex-form', f), b);
}
export const plainExample = (ex) => ex.es.replace(/[[\]]/g, '');
export const exampleForm = (ex) => (ex.es.match(/\[(.+?)\]/) || [])[1] || '';

export function exampleCard(ex, { shadow } = {}) {
  return h('div.example',
    h('div.ex-es', exampleNode(ex), ' ', audioBtn(() => plainExample(ex), { label: 'Прослушать пример' }), shadow ? shadow(ex) : null),
    h('div.ex-ru', ex.ru),
    h('div.ex-meta', TENSE[ex.t]?.es || ''));
}

export function verbTitle(inf) {
  const v = BY_INF[inf];
  return h('div.verb-title',
    h('span.verb-inf', inf),
    audioBtn(inf, { label: 'Прослушать инфинитив' }),
    h('div.verb-ru', v.ru));
}

export function progressRing(value, max, size = 120, label) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  const frac = Math.min(1, max ? value / max : 0);
  const wrap = h('div.ring', { style: { width: size + 'px', height: size + 'px' } });
  wrap.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg" stroke-width="10" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-width="10" fill="none"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}" stroke-linecap="round"
      transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
  wrap.append(h('div.ring-label', h('b', String(value)), h('small', label || `из ${max}`)));
  return wrap;
}

export function bar(frac, cls = '') {
  return h('div.bar' + (cls ? '.' + cls : ''), h('div.bar-fill', { style: { width: Math.round(Math.min(1, frac) * 100) + '%' } }));
}
