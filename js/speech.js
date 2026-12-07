// Озвучка (speechSynthesis) и распознавание речи (SpeechRecognition).
// В магазинной сборке (js/platform.js), где WebView этого не умеет, те же функции работают через нативные модули
// Capacitor: TextToSpeech (@capacitor-community/text-to-speech) и SpeechRecognition
// (@capacitor-community/speech-recognition). Экраны разницы не видят.
//   Android WebView: speechSynthesis нет, SpeechRecognition есть, но не работает — оба нативные.
//   iOS WKWebView: см. USE_NATIVE ниже (проверено в симуляторе, native/README.md).
import { nativePlatform, plugin } from './platform.js';

// Какие части речи в магазинной сборке идут через нативные модули (по платформам)
const USE_NATIVE = {
  android: { tts: true, recog: true },
  ios: { tts: true, recog: true },
};
const use = USE_NATIVE[nativePlatform()] || {};
const ttsPlugin = use.tts ? plugin('TextToSpeech') : null;
const srPlugin = use.recog ? plugin('SpeechRecognition') : null;
const webTts = !ttsPlugin && 'speechSynthesis' in globalThis;

let voices = [];
const listeners = new Set();
const isSpanish = (v) => /^es([-_]|$)/i.test(v.lang);

function loadVoices() {
  if (!webTts) return;
  const all = speechSynthesis.getVoices();
  voices = all.filter(isSpanish);
  listeners.forEach((f) => f(voices));
}
if (webTts) {
  loadVoices();
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}
/**
 * Испанские голоса нативного модуля для выбора в настройках. Голос задаётся номером в полном списке (index).
 * На Android у многих голосов одно имя («Spanish Spain») — тогда к имени добавляется идентификатор голоса.
 */
export function nativeVoiceList(list) {
  const es = list.map((v, index) => ({ ...v, index })).filter(isSpanish);
  const seen = {};
  for (const v of es) seen[v.name] = (seen[v.name] || 0) + 1;
  return es.map((v) => (seen[v.name] > 1 && v.voiceURI ? { ...v, name: `${v.name} · ${v.voiceURI}` } : v));
}

// Android поднимает движок синтеза не сразу: пока он не готов, список голосов — ошибка или пустой
function loadNativeVoices(attempt = 0) {
  const retry = () => { if (attempt < 6) setTimeout(() => loadNativeVoices(attempt + 1), 500 * 2 ** attempt); };
  ttsPlugin.getSupportedVoices().then(({ voices: list = [] } = {}) => {
    if (!list.length) return retry();
    voices = nativeVoiceList(list);
    listeners.forEach((f) => f(voices));
    return undefined;
  }, retry);
}
if (ttsPlugin) loadNativeVoices();

export const canSpeak = () => !!ttsPlugin || webTts;
export const spanishVoices = () => voices;
export const onVoices = (f) => { listeners.add(f); return () => listeners.delete(f); };

// Голос по умолчанию: испанский из Испании, затем Мексика / США, затем любой испанский
function pickVoice(uri) {
  if (uri) {
    const v = voices.find((x) => x.voiceURI === uri);
    if (v) return v;
  }
  const rank = (v) => (/es[-_]ES/i.test(v.lang) ? 0 : /es[-_](MX|US)/i.test(v.lang) ? 1 : 2) + (v.localService ? 0 : 0.5);
  return [...voices].sort((a, b) => rank(a) - rank(b))[0] || null;
}

// Нативная озвучка: прерванная фраза тоже вызывает onend (как cancel() в браузере)
let pendingEnd = null;
function endPending() {
  const f = pendingEnd;
  pendingEnd = null;
  f?.();
}
function nativeSpeak(text, rate, voiceURI, onend) {
  endPending();
  const v = pickVoice(voiceURI);
  const index = v?.index ?? -1;
  let done = false;
  const fin = () => {
    if (done) return;
    done = true;
    clearTimeout(guard);
    if (pendingEnd === fin) pendingEnd = null;
    onend?.();
  };
  // Если движок синтеза упал посреди фразы, ответа от модуля не будет: onend — по таймеру
  const guard = setTimeout(fin, 3000 + (text.length * 150) / (rate || 1));
  pendingEnd = fin;
  ttsPlugin.speak({ text, lang: v ? v.lang : 'es-ES', rate, ...(index >= 0 ? { voice: index } : {}), category: 'playback' })
    .then(fin, (e) => {
      console.warn('TTS failed', e);
      fin();
    });
  return true;
}

export function speak(text, { rate = 0.9, voiceURI = '', onend } = {}) {
  if (!canSpeak() || !text) return false;
  if (ttsPlugin) return nativeSpeak(text, rate, voiceURI, onend);
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(voiceURI);
  if (v) u.voice = v;
  u.lang = v ? v.lang : 'es-ES';
  u.rate = rate;
  if (onend) {
    u.onend = onend;
    u.onerror = onend;
  }
  speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking() {
  if (ttsPlugin) {
    endPending();
    ttsPlugin.stop().catch(() => {});
  } else if (webTts) speechSynthesis.cancel();
}

// ---------- распознавание ----------
const SR = srPlugin ? null : globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const canRecognize = () => !!srPlugin || !!SR;

/**
 * Ошибка нативного распознавания → код, как у браузерного SpeechRecognition (текст — speechErrorText в js/ui/common.js).
 * null — «ничего не распознано»: это не ошибка, listen() вернёт пустой список.
 */
export function nativeSpeechError(message = '') {
  const m = String(message).toLowerCase();
  if (/no match|didn.t understand|no speech detected|retry/.test(m)) return null;
  if (/no speech input|speech timeout/.test(m)) return 'no-speech';
  if (/permission|denied|not authorized|not allowed/.test(m)) return 'not-allowed';
  if (/network|server|offline|connection/.test(m)) return 'network';
  if (/audio|microphone|in use/.test(m)) return 'audio-capture';
  if (/not available|unavailable|not implemented|not supported/.test(m)) return 'unsupported';
  return message ? 'error' : null;
}

// Разрешение на микрофон и распознавание (спрашивается при первом нажатии)
async function srPermission() {
  const st = await srPlugin.checkPermissions().catch(() => null);
  if (st?.speechRecognition === 'granted') return true;
  const req = await srPlugin.requestPermissions().catch(() => null);
  return req?.speechRecognition === 'granted';
}

// iOS (SFSpeechRecognizer): конца фразы плагин сам не ищет — без промежуточных результатов ответ пришёл бы
// только по таймеру. Поэтому промежуточные результаты включены, и после паузы в речи распознавание
// останавливается; итог — последний вариант.
const IOS_PAUSE_MS = 1200;
function iosListen({ lang, timeout }) {
  return new Promise((resolve, reject) => {
    let last = [];
    let done = false;
    let quiet = null;
    const subs = [];
    const stop = () => srPlugin.stop().catch(() => {});
    const finish = (err) => {
      if (done) return;
      done = true;
      clearTimeout(quiet);
      clearTimeout(limit);
      subs.forEach((s) => s?.remove?.());
      if (nativeActive === ctl) nativeActive = null;
      if (err) reject(err);
      else resolve(last.filter((x) => typeof x === 'string' && x.trim()));
    };
    const ctl = { stop: () => { stop(); setTimeout(() => finish(), 300); } };
    nativeActive = ctl;
    const limit = setTimeout(ctl.stop, timeout);
    subs.push(srPlugin.addListener('partialResults', (d) => {
      if (d?.matches?.length) last = d.matches;
      clearTimeout(quiet);
      quiet = setTimeout(ctl.stop, IOS_PAUSE_MS);
    }));
    // «stopped» приходит и после stop(), и после окончательного результата; итог успевает прийти раньше
    subs.push(srPlugin.addListener('listeningState', (d) => {
      if (d?.status === 'stopped') setTimeout(() => finish(), 300);
    }));
    srPlugin.start({ language: lang, maxResults: 5, popup: false, partialResults: true }).catch((e) => {
      const code = nativeSpeechError(e?.message || e);
      finish(code ? new Error(code) : null);
    });
  });
}

let nativeActive = null; // { timer } или { stop }
function nativeListen({ lang, timeout }) {
  stopSpeaking();
  return (async () => {
    if (!(await srPermission())) throw new Error('not-allowed');
    if (nativeActive) await srPlugin.stop().catch(() => {});
    if (nativePlatform() === 'ios') return iosListen({ lang, timeout });
    const ctl = { timer: setTimeout(() => srPlugin.stop().catch(() => {}), timeout) };
    nativeActive = ctl;
    try {
      const res = await srPlugin.start({ language: lang, maxResults: 5, popup: false, partialResults: false });
      return (res?.matches || []).filter((x) => typeof x === 'string' && x.trim());
    } catch (e) {
      const code = nativeSpeechError(e?.message || e);
      if (!code) return [];
      throw new Error(code);
    } finally {
      clearTimeout(ctl.timer);
      if (nativeActive === ctl) nativeActive = null;
    }
  })();
}

let active = null;

export function listen({ lang = 'es-ES', timeout = 8000 } = {}) {
  if (srPlugin) return nativeListen({ lang, timeout });
  return new Promise((resolve, reject) => {
    if (!SR) return reject(new Error('unsupported'));
    if (active) try { active.abort(); } catch { /* ignore */ }
    stopSpeaking();
    const rec = new SR();
    active = rec;
    rec.lang = lang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.maxAlternatives = 5;
    let done = false;
    const finish = (fn, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      active = null;
      fn(val);
    };
    const timer = setTimeout(() => { try { rec.stop(); } catch { /* ignore */ } }, timeout);
    rec.onresult = (e) => {
      const alts = [];
      for (const res of e.results) for (let i = 0; i < res.length; i++) alts.push(res[i].transcript);
      finish(resolve, alts);
    };
    rec.onerror = (e) => finish(reject, new Error(e.error || 'error'));
    rec.onend = () => finish(resolve, []);
    try {
      rec.start();
    } catch (e) {
      finish(reject, e);
    }
  });
}

export function stopListening() {
  if (srPlugin) {
    if (nativeActive?.stop) nativeActive.stop();
    else if (nativeActive) srPlugin.stop().catch(() => {});
    return;
  }
  if (active) try { active.stop(); } catch { /* ignore */ }
}

/**
 * Магазинная сборка: разрешение на микрофон заранее, нативным запросом (для записи своего голоса, js/recorder.js).
 * На Android запрос WebView, пришедший во время системного диалога, может уронить приложение (Capacitor
 * BridgeWebChromeClient), поэтому getUserMedia вызывается, когда разрешение уже есть. false — отказали.
 */
export async function ensureMicPermission() {
  if (nativePlatform() !== 'android' || !srPlugin) return true;
  return srPermission();
}
// Текст ошибки для человека — speechErrorText в js/ui/common.js (по коду в err.message)
