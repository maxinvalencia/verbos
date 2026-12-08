// Сценарий видео-превью для App Store (загружается в странице приложения, см. tools/store-preview.mjs).
// Приложение настоящее; поверх него только то, чего в веб-версии нет или что помогает зрителю:
// строка состояния и полоска «домой» (как на снимках магазина), след касания и короткие подписи.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const raf = () => new Promise((r) => requestAnimationFrame(r));
const plain = (w) => w.toLowerCase().replace(/[^\p{L}]/gu, '');
const clone = (x) => JSON.parse(JSON.stringify(x));

async function waitFor(sel, ms = 8000) {
  const t0 = Date.now();
  while (!document.querySelector(sel)) {
    if (Date.now() - t0 > ms) throw new Error('Not found: ' + sel);
    await sleep(40);
  }
  return document.querySelector(sel);
}

let ui = null;

/** Накладки: строка состояния, «домой», след касания, подпись с подложкой. */
export function setup({ safeTop, safeBottom }) {
  const root = document.documentElement;
  root.style.setProperty('--safe-area-inset-top', safeTop + 'px');
  root.style.setProperty('--safe-area-inset-bottom', safeBottom + 'px');
  const css = document.createElement('style');
  css.textContent = `
    .pv { position: fixed; z-index: 99990; pointer-events: none; }
    .pv-sb { left: 0; right: 0; top: 0; height: ${safeTop}px; background: #FAF7F2; display: flex; align-items: center; justify-content: space-between;
      padding: 6px 30px 0 46px; color: #1C1C1E; font: 600 17px -apple-system, BlinkMacSystemFont, sans-serif; }
    .pv-home { left: 50%; bottom: 8px; width: 140px; height: 5px; margin-left: -70px; border-radius: 99px; background: #1C1C1E; }
    .pv-dot { width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: rgba(42, 37, 34, .22); box-shadow: 0 0 0 2px rgba(255, 255, 255, .7);
      opacity: 0; transform: scale(1.5); transition: opacity .1s ease-out, transform .14s ease-out; }
    .pv-dot.on { opacity: 1; transform: scale(1); }
    /* Подпись: в занятии — внизу экрана, на экранах с вкладками — над ними, на светлой подложке */
    .pv-cap { left: 14px; right: 14px; bottom: ${safeBottom + 20}px; display: flex; justify-content: center; opacity: 0; transform: translateY(12px);
      transition: opacity .2s ease, transform .2s ease; }
    .pv-cap.tabs { bottom: ${safeBottom + 64 + 12}px; }
    .pv-cap.on { opacity: 1; transform: none; }
    .pv-cap b { display: block; max-width: 100%; padding: 13px 22px 15px; border-radius: 20px; background: #145F4D; color: #FAF7F2;
      font: 800 26px/1.14 -apple-system, BlinkMacSystemFont, sans-serif; letter-spacing: -.02em; text-align: center; text-wrap: balance;
      box-shadow: 0 10px 28px rgba(15, 77, 62, .35), 0 2px 6px rgba(0, 0, 0, .18); }
    .pv-scrim { left: 0; right: 0; bottom: ${safeBottom + 64}px; height: 170px; opacity: 0; z-index: 99985;
      background: linear-gradient(to top, #FAF7F2 30%, rgba(250, 247, 242, 0)); }
    .pv-scrim.on { opacity: 1; }
    /* Кольцо фокуса браузера у кнопок: на устройстве его нет */
    button:focus, button:focus-visible, a:focus-visible { outline: none !important; }
  `;
  document.head.appendChild(css);
  const mk = (cls, html = '') => {
    const e = document.createElement('div');
    e.className = 'pv ' + cls;
    e.innerHTML = html;
    document.body.appendChild(e);
    return e;
  };
  const icons = `<svg width="78" height="19" viewBox="0 0 82 20" fill="#1C1C1E">
    <rect x="0" y="13" width="4" height="7" rx="1.2"/><rect x="6" y="9" width="4" height="11" rx="1.2"/><rect x="12" y="5" width="4" height="15" rx="1.2"/><rect x="18" y="1" width="4" height="19" rx="1.2"/>
    <path d="M37 6.5a14 14 0 0 1 19 0l-2.2 2.3a10.8 10.8 0 0 0-14.6 0z M40.2 10a9.2 9.2 0 0 1 12.6 0l-2.2 2.3a6 6 0 0 0-8.2 0z M43.5 13.6a4.4 4.4 0 0 1 6 0l-3 3.2z"/>
    <rect x="58.5" y="3.5" width="20" height="13" rx="3.5" fill="none" stroke="#1C1C1E" stroke-opacity=".45" stroke-width="1.6"/><rect x="61" y="6" width="15" height="8" rx="1.8"/><rect x="80" y="8" width="1.8" height="4.5" rx=".9" fill-opacity=".45"/></svg>`;
  ui = {
    sb: mk('pv-sb', `<span>9:41</span>${icons}`),
    home: mk('pv-home'),
    scrim: mk('pv-scrim'),
    cap: mk('pv-cap', '<b></b>'),
    dot: mk('pv-dot'),
  };
}

/** Подпись. instant — без анимации (сцена начинается уже с подписью); tabs — экран с вкладками. */
async function caption(text, { instant = false, tabs = false } = {}) {
  const swap = ui.cap.classList.contains('on') && !instant;
  if (swap) {
    ui.cap.classList.remove('on');
    await sleep(210);
  }
  ui.cap.style.transition = instant ? 'none' : '';
  ui.cap.classList.toggle('tabs', tabs);
  ui.scrim.classList.toggle('on', !!text && tabs);
  if (!text) {
    ui.cap.classList.remove('on');
    return;
  }
  ui.cap.firstChild.textContent = text;
  await raf();
  ui.cap.classList.add('on');
  await raf();
}

/** Касание: след пальца в центре элемента появляется и гаснет, затем действие (по умолчанию — настоящий click). */
async function tap(el, act = () => el.click(), { quick = false } = {}) {
  el.scrollIntoView({ block: 'nearest' });
  const r = el.getBoundingClientRect();
  ui.dot.style.left = r.left + r.width / 2 + 'px';
  ui.dot.style.top = r.top + r.height / 2 + 'px';
  ui.dot.classList.add('on');
  await sleep(quick ? 120 : 200);
  ui.dot.classList.remove('on');
  await sleep(quick ? 50 : 100);
  await act();
}

async function typeInto(input, text, per = 210) {
  for (const ch of text) {
    input.value += ch;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
    await sleep(per);
  }
}

/**
 * Плавная прокрутка окна к y, по шагам: один шаг — один кадр ролика. В реальном времени screencast отдаёт
 * около 25 кадров в секунду, и прокрутка в ролике на 30 кадров дёргалась бы; поэтому каждый шаг ждёт, пока его
 * кадр точно снят, а сборка берёт по одному кадру на шаг и ставит их подряд по 1/30 с.
 * Возвращает моменты начала шагов (секунды, часы страницы) и момент конца.
 */
async function glide(y, steps) {
  const y0 = window.scrollY;
  const at = [];
  for (let n = 1; n <= steps; n++) {
    const u = n / steps;
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    at.push(Date.now() / 1000);
    window.scrollTo(0, y0 + (y - y0) * e);
    await raf();
    await raf();
    await sleep(110);
  }
  at.push(Date.now() / 1000);
  return at;
}

/**
 * Подбор карточек до записи: какое задание и с каким начальным значением Math.random даёт нужный пример.
 * specs: [{ ex, verb, tense, match }] → [{ item, seed }]
 */
export async function preflight(specs) {
  const s = await import('/js/ui/session.js');
  const sch = await import('/js/scheduler.js');
  const out = [];
  for (const sp of specs) {
    let found = null;
    for (let b = 0; b < 12 && !found; b++) {
      window.__seedRandom(100 + b);
      const q = sch.buildPractice({ tenses: [sp.tense], verbs: [sp.verb], count: 1, exercises: [sp.ex] });
      const item = clone(q[0]);
      for (let k = 1; k <= 60 && !found; k++) {
        document.querySelector('.ex-card')?.remove();
        const it = clone(item);
        window.__seedRandom(k);
        s.startSession([it], { mode: 'practice' });
        const card = await waitFor('.ex-card');
        if (it.ex === sp.ex && (!sp.match || card.innerText.includes(sp.match))) found = { item, seed: k };
      }
    }
    if (!found) throw new Error(`No ${sp.ex} card for ${sp.verb}/${sp.tense} with "${sp.match}"`);
    out.push(found);
  }
  return out;
}

/**
 * Запись: действия идут в реальном времени. Ролик состоит из сцен; между сценами запись не идёт (переход —
 * наплыв при сборке). Возвращает отрезки сцен и момент для обложки (секунды, часы страницы).
 * В кадре только бесплатная часть приложения: глаголы уровня A1 и настоящее время.
 */
export async function run({ cards, captions, safeTop }) {
  const s = await import('/js/ui/session.js');
  const { conjugate } = await import('/js/engine/conjugate.js');
  const { EXAMPLES } = await import('/js/data/examples.js');
  const { exampleTr } = await import('/js/data/lang.js');
  const now = () => Date.now() / 1000;
  const flat = (x) => x.replace(/\s+/g, ' ').trim();
  const scenes = [];
  let poster = 0;
  await document.fonts.ready;

  // ---------- сцена 1: занятие. Пример с пропуском, затем сборка фразы ----------
  const items = cards.map((c) => clone(c.item));
  const [first, second] = items; // очередь занятие забирает себе, поэтому ссылки — заранее
  window.__seedRandom(cards[0].seed);
  s.startSession(items, { mode: 'practice' });
  let card = await waitFor('.ex-card');
  if (!card.innerText.includes(cards[0].match)) throw new Error('Unexpected first card: ' + card.innerText.slice(0, 200));
  await sleep(200);
  document.activeElement?.blur?.();
  const cardText = flat(card.textContent);
  const shown = EXAMPLES[first.inf].find((e) => e.t === first.tense && e.es.split(/\[[^\]]+\]/).every((part) => cardText.includes(flat(part))));
  const form = shown?.es.match(/\[([^\]]+)\]/)?.[1] ?? (first.p != null ? conjugate(first.inf).T[first.tense][first.p][0] : null);
  if (!form) throw new Error('No answer for the first card: ' + cardText);
  await caption(captions.context, { instant: true });
  await sleep(500);
  let a = now();

  await sleep(350);
  const input = card.querySelector('.answer');
  await tap(input, () => input.focus());
  await sleep(250);
  await typeInto(input, form.toLowerCase());
  await sleep(350);
  await tap(card.querySelector('.answer-box .btn.primary'));
  await waitFor('.ex-card.is-ok', 3000);
  // «Далее» получает фокус сразу после проверки — так её и находим
  await sleep(80);
  const nextBtn = document.activeElement;
  if (nextBtn?.tagName !== 'BUTTON') throw new Error('Next button is not focused');
  nextBtn.blur();
  await sleep(250);
  await caption(captions.feedback);
  poster = now() + 0.7;
  await sleep(2300);

  await caption(captions.build);
  await tap(nextBtn, () => {
    window.__seedRandom(cards[1].seed);
    nextBtn.click();
  });
  card = (await waitFor('.ex-card .build-bank', 4000)).closest('.ex-card');
  if (!card.innerText.includes(cards[1].match)) throw new Error('Unexpected build card: ' + card.innerText.slice(0, 200));
  await sleep(700);
  const tr = card.querySelector('.sentence').textContent.trim();
  const ex = EXAMPLES[second.inf].find((e) => exampleTr(e).trim() === tr);
  if (!ex) throw new Error('Example not found for build');
  const order = ex.es.replace(/[[\]]/g, '').split(/\s+/).map(plain).filter(Boolean);
  const rhythm = [140, 60, 190, 90, 150, 70, 120];
  for (const [i, w] of order.entries()) {
    const b = [...card.querySelectorAll('.build-bank .tile:not(.used)')].find((x) => plain(x.textContent) === w);
    if (!b) throw new Error('Tile not found: ' + w);
    await tap(b, () => b.click(), { quick: true });
    await sleep(rhythm[i % rhythm.length]);
  }
  await sleep(300);
  await tap([...card.querySelectorAll('.answer-box .btn-row .btn.primary')].pop());
  await waitFor('.ex-card.is-ok', 3000);
  await sleep(80);
  document.activeElement?.blur?.();
  await sleep(1500);
  scenes.push([a, now()]);

  // ---------- сцена 2: страница глагола, таблицы спряжения ----------
  s.leaveSession();
  location.hash = '#/verb/' + first.inf;
  await waitFor('.verb-head');
  const heads = [...document.querySelectorAll('.verb-head ~ section h2')];
  const at = (el, off = 14) => Math.max(0, el.getBoundingClientRect().top + window.scrollY - safeTop - off);
  await sleep(400);
  window.scrollTo(0, heads[1] ? at(heads[1]) : 0);
  await caption(captions.verb, { instant: true, tabs: true });
  await sleep(500);
  a = now();
  await sleep(1900);
  const steps = await glide(window.scrollY + 430, 72); // 72 кадра = 2,4 с
  await sleep(1500);
  scenes.push([a, now(), steps]);

  // ---------- сцена 3: «Сегодня» ----------
  location.hash = '#/';
  await waitFor('.today-main');
  window.scrollTo(0, 0);
  await caption(captions.today, { instant: true, tabs: true });
  await sleep(600);
  a = now();
  await sleep(2400);
  scenes.push([a, now()]);
  return { scenes, poster };
}
