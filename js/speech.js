// Озвучка (speechSynthesis) и распознавание речи (SpeechRecognition).

let voices = [];
const listeners = new Set();

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  const all = speechSynthesis.getVoices();
  voices = all.filter((v) => /^es([-_]|$)/i.test(v.lang));
  listeners.forEach((f) => f(voices));
}
if ('speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

export const canSpeak = () => 'speechSynthesis' in window;
export const spanishVoices = () => voices;
export const onVoices = (f) => { listeners.add(f); return () => listeners.delete(f); };

function pickVoice(uri) {
  if (uri) {
    const v = voices.find((x) => x.voiceURI === uri);
    if (v) return v;
  }
  const rank = (v) => (/es[-_]ES/i.test(v.lang) ? 0 : /es[-_](MX|US)/i.test(v.lang) ? 1 : 2) + (v.localService ? 0 : 0.5);
  return [...voices].sort((a, b) => rank(a) - rank(b))[0] || null;
}

export function speak(text, { rate = 0.9, voiceURI = '', onend } = {}) {
  if (!canSpeak() || !text) return false;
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
  if (canSpeak()) speechSynthesis.cancel();
}

// ---------- распознавание ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canRecognize = () => !!SR;

let active = null;

export function listen({ lang = 'es-ES', timeout = 8000 } = {}) {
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
  if (active) try { active.stop(); } catch { /* ignore */ }
}

export function speechErrorText(err) {
  const code = err && err.message;
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'Нет доступа к микрофону. Разрешите его в настройках браузера.';
  if (code === 'unsupported') return 'Этот браузер не умеет распознавать речь. Попробуйте Chrome или Safari.';
  if (code === 'network') return 'Распознаванию речи нужен интернет.';
  if (code === 'no-speech') return 'Ничего не слышно. Попробуйте ещё раз, ближе к микрофону.';
  if (code === 'audio-capture') return 'Микрофон не найден.';
  return 'Не удалось распознать речь.';
}
