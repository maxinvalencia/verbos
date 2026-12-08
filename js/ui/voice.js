// «Запишите себя и сравните»: запись своего голоса рядом с образцом (озвучкой).
// После записи сразу звучат образец и ваша запись; дальше — кнопки «Образец», «Моя запись», «По очереди».
import { h, icon } from './dom.js';
import { say } from './common.js';
import { state } from '../store.js';
import { canRecord, record, stopRecording, playUrl, stopPlayback, recordErrorCode } from '../recorder.js';
import { canSpeak } from '../speech.js';
import { t } from '../i18n.js';

const RECORD_ERRORS = {
  NotAllowedError: 'record.error.denied',
  SecurityError: 'record.error.denied',
  NotFoundError: 'record.error.no-mic',
  OverconstrainedError: 'record.error.no-mic',
  'no-speech': 'record.error.no-speech',
  NotReadableError: 'record.error.busy',
};
const recordErrorText = (err) => t(RECORD_ERRORS[recordErrorCode(err)] || 'record.error.unknown');

// Последние записи держим в памяти, старые освобождаем
const urls = [];
function keep(url) {
  urls.push(url);
  while (urls.length > 8) URL.revokeObjectURL(urls.shift());
}

// Озвучить и дождаться конца (onend на iOS иногда не приходит — страхуемся таймером)
function sayThen(text) {
  return new Promise((resolve) => {
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      clearTimeout(t);
      resolve();
    };
    const t = setTimeout(fin, 1500 + (text.length * 110) / (state.settings.ttsRate || 1));
    if (!canSpeak() || !say(text, false, fin)) fin();
  });
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function recordCompare(getText, { hint = t('record.hint') } = {}) {
  if (!canRecord()) return null;
  const text = () => (typeof getText === 'function' ? getText() : getText);
  let url = null;
  let seq = 0; // номер текущего воспроизведения «по очереди» (новое прерывает старое)

  const recBtn = h('button.btn.ghost.sm.rc-rec', { type: 'button', onclick: (e) => { e.stopPropagation(); toggle(); } });
  const status = h('small.muted.rc-status', hint);
  const btn = (ic, label, fn) => h('button.btn.ghost.sm', { type: 'button', onclick: (e) => { e.stopPropagation(); seq++; fn(); } }, icon(ic, 16), ' ' + label);
  const playRow = h('div.rc-play', { hidden: true },
    canSpeak() ? btn('play', t('record.model'), () => { stopPlayback(); say(text()); }) : null,
    btn('user', t('record.mine'), () => playUrl(url)),
    canSpeak() ? btn('swap', t('record.alternate'), () => alternate()) : null);
  const wrap = h('div.rc', h('div.rc-top', recBtn, status), playRow);

  const setRec = (on) => {
    recBtn.classList.toggle('on', on);
    recBtn.replaceChildren(icon(on ? 'stop' : 'rec', 16), ' ' + t(on ? 'record.stop' : url ? 'record.again' : 'record.start'));
    if (!on) recBtn.style.removeProperty('--lvl');
  };
  setRec(false);

  // Экран уже сменился — ничего не проигрываем
  const gone = () => !wrap.isConnected;

  async function alternate() {
    const my = ++seq;
    if (gone()) return;
    await sayThen(text());
    if (my !== seq || !url || gone()) return;
    await pause(250);
    if (my === seq && !gone()) await playUrl(url);
  }

  async function toggle() {
    if (recBtn.classList.contains('on')) {
      stopRecording();
      return;
    }
    seq++;
    setRec(true);
    status.textContent = t('record.recording');
    try {
      const r = await record({ onLevel: (l) => recBtn.style.setProperty('--lvl', l.toFixed(2)) });
      url = r.url;
      keep(url);
      setRec(false);
      playRow.hidden = false;
      status.textContent = t(canSpeak() ? 'record.playing' : 'record.playingMine');
      if (gone()) return;
      if (canSpeak()) await alternate();
      else await playUrl(url);
    } catch (err) {
      setRec(false);
      status.textContent = err?.message === 'replaced' ? hint : recordErrorText(err);
    }
  }

  wrap.start = toggle;
  return wrap;
}

// Иконка рядом с ▶: по нажатию под примером появляется панель сравнения и сразу начинается запись
export function recordIconBtn(getText, slot) {
  if (!canRecord()) return null;
  let box = null;
  return h('button.icon-btn', {
    type: 'button',
    'aria-label': t('record.button.label'),
    title: t('record.button.title'),
    onclick: (e) => {
      e.stopPropagation();
      if (!box) {
        box = recordCompare(getText);
        slot.replaceChildren(box);
      }
      box.start();
    },
  }, icon('rec', 20));
}
