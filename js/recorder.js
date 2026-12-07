// Запись своего голоса (MediaRecorder) для сравнения с образцом.
// Отдельно от распознавания речи: они не должны одновременно занимать микрофон.
// Магазинная сборка: запись — та же (MediaRecorder в WebView работает на iOS и Android), но на Android
// разрешение на микрофон спрашивается нативным запросом до getUserMedia (ensureMicPermission в js/speech.js).
import { stopSpeaking, ensureMicPermission } from './speech.js';
import { nativePlatform } from './platform.js';

export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

let active = null; // текущая запись: { finish }
let player = null; // текущее воспроизведение

// Запись до паузы после речи (или до stopRecording / maxMs).
// Возвращает { url, ms }; ошибка 'no-speech', если голоса не было.
export function record({ maxMs = 12000, silenceMs = 1300, waitMs = 7000, onLevel } = {}) {
  active?.finish('replaced');
  stopPlayback();
  stopSpeaking();
  // AudioContext создаём сразу, в обработчике нажатия: иначе iOS оставит его «на паузе»
  let ac = null;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ac = AC ? new AC() : null;
    ac?.resume?.();
  } catch { ac = null; }

  return new Promise((resolve, reject) => {
    let stream = null;
    let rec = null;
    let timer = null;
    let reason = null;
    const chunks = [];
    const t0 = performance.now();
    const ctl = { finish: (why = 'stop') => finish(why) };
    active = ctl;

    function cleanup() {
      clearInterval(timer);
      // Микрофон отпускаем сразу: пока он занят, iOS играет звук тихо, через разговорный динамик
      stream?.getTracks().forEach((t) => t.stop());
      try { ac?.close(); } catch { /* ignore */ }
      if (active === ctl) active = null;
    }
    function finish(why) {
      if (reason) return;
      reason = why;
      if (rec && rec.state !== 'inactive') rec.stop();
      else {
        cleanup();
        reject(new Error(why));
      }
    }

    const getMic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const denied = () => Object.assign(new Error('Microphone permission denied'), { name: 'NotAllowedError' });
    const mic = nativePlatform() === 'android'
      ? ensureMicPermission().then((ok) => (ok ? getMic() : Promise.reject(denied())))
      : getMic();
    mic.then((s) => {
      stream = s;
      if (reason) {
        cleanup();
        reject(new Error(reason));
        return;
      }
      const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported?.(m));
      rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const ms = performance.now() - t0;
        cleanup();
        if (reason === 'no-speech' || reason === 'replaced' || !chunks.length) {
          reject(new Error(chunks.length ? reason : 'no-speech'));
          return;
        }
        const blob = new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' });
        resolve({ url: URL.createObjectURL(blob), ms });
      };
      rec.start();

      // Простое определение речи по громкости: стоп после паузы, если голос уже был
      let analyser = null;
      try {
        if (ac) {
          analyser = ac.createAnalyser();
          analyser.fftSize = 1024;
          ac.createMediaStreamSource(stream).connect(analyser);
        }
      } catch { analyser = null; }
      const buf = analyser ? new Float32Array(analyser.fftSize) : null;
      let floor = Infinity;
      let spoke = false;
      let quietAt = 0;
      timer = setInterval(() => {
        const now = performance.now();
        if (now - t0 > maxMs) return finish('max');
        if (!analyser) return undefined;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        onLevel?.(Math.min(1, rms * 6));
        if (now - t0 < 350) {
          floor = Math.min(floor, rms);
          return undefined;
        }
        const thr = Math.max(0.02, (floor === Infinity ? 0 : floor) * 3);
        if (rms > thr) {
          spoke = true;
          quietAt = 0;
        } else if (spoke) {
          quietAt ||= now;
          if (now - quietAt > silenceMs) return finish('silence');
        } else if (now - t0 > waitMs) return finish('no-speech');
        return undefined;
      }, 50);
    }).catch((e) => {
      cleanup();
      reject(e);
    });
  });
}

export function stopRecording() {
  active?.finish('stop');
}
export const isRecording = () => !!active;

// Воспроизведение записи; промис — по окончании
export function playUrl(url) {
  stopPlayback();
  stopSpeaking();
  return new Promise((resolve) => {
    const a = new Audio(url);
    player = a;
    const done = () => {
      if (player === a) player = null;
      resolve();
    };
    a.onended = done;
    a.onerror = done;
    a.play().catch(done);
  });
}

export function stopPlayback() {
  if (player) {
    player.pause();
    player.onended?.();
  }
}

/** Код ошибки записи: у ошибок браузера — name (NotAllowedError…), у наших — message (no-speech). Текст — в js/ui/voice.js. */
export const recordErrorCode = (err) => (err?.name && err.name !== 'Error' ? err.name : err?.message);
