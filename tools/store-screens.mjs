// Снимки и графика для App Store и Google Play на 8 языках — из веб-версии приложения в headless Chrome.
// Зависимостей нет: свой статический сервер (node:http), Chrome по протоколу DevTools через встроенный WebSocket (Node 22+).
// Демо-прогресс (ученик ~2 недели, серия 12 дней, Pro) записывает tools/store-screens/seed.js, рамку с подписью
// рисует tools/store-screens/frame.html, подписи на каждом языке — tools/store-screens/captions.mjs.
//
// Запуск:
//   node tools/store-screens.mjs --out ~/Desktop/store-assets
//   node tools/store-screens.mjs --out /tmp/s --locales en-US,ru --targets ios-6.9 --shots today,verb
// Параметры: --out (по умолчанию ./store-assets), --locales (папки из captions.mjs), --targets (ios-6.9, ios-ipad-13,
// play-phone), --shots (ключи снимков), --no-extras (без графики Google Play, иконки и снимка покупки),
// --raw (сохранить и снимки без рамки), --chrome <путь к Chrome>.
// Результат: <out>/<язык>/{ios-6.9,ios-ipad-13,play-phone}/NN-имя.png, <out>/<язык>/play-feature.png,
// <out>/play-icon-512.png, <out>/iap-review-paywall.png (лист покупки, английский, без рамки).
// Снимки App Store — RGB без альфа-канала, sRGB; иконка Google Play — 32-битный PNG.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname, resolve, normalize, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './store-screens/png.mjs';
import { LOCALES } from './store-screens/captions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- параметры ----------
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? def : args[i + 1];
};
const flag = (name) => args.includes('--' + name);
const OUT = resolve(opt('out', 'store-assets'));
const CHROME = opt('chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

// Размер экрана приложения (CSS px) и плотность, итоговый размер, рамка; safe — поля строки состояния и «домой»
const TARGETS = {
  'ios-6.9': { app: { w: 440, h: 956, dpr: 3 }, safe: [54, 34], frame: { kind: 'ios', W: 1320, H: 2868, capTop: 140, capH: 480, bottom: 120, maxW: 0.86, capFont: 100 } },
  'ios-ipad-13': { app: { w: 1032, h: 1376, dpr: 2 }, safe: [26, 20], frame: { kind: 'ipad', W: 2064, H: 2752, capTop: 120, capH: 420, bottom: 120, maxW: 0.88, capFont: 104 } },
  'play-phone': { app: { w: 412, h: 892, dpr: 3 }, safe: [30, 20], frame: { kind: 'android', W: 1080, H: 1920, capTop: 64, capH: 330, bottom: 64, maxW: 0.86, capFont: 70 } },
};

// Снимки: что открыть и что сделать на экране (функции выполняются в странице приложения, см. PAGE_HELPERS)
const SHOTS = [
  { n: '01', key: 'today', hash: '#/', ready: '.today-main' },
  // Пример с пропуском; match — какой пример нужен (перебираются начальные значения Math.random)
  { n: '02', key: 'context', hash: '#/', ready: '.today-main', run: ['startEx', { ex: 'cloze', verb: 'ver', tense: 'indef', seed: 1, match: 'zorro' }] },
  { n: '03', key: 'feedback', hash: '#/', ready: '.today-main', run: ['feedback', { ex: 'context', verb: 'hacer', tense: 'perf', seed: 3 }] },
  { n: '04', key: 'verb', hash: '#/verb/tener', ready: '.verb-head', run: ['scrollTo', { sel: '.verb-head ~ section h2', nth: 1, offset: 14 }] },
  { n: '05', key: 'tenses', hash: '#/tenses', ready: '.tense-list' },
  { n: '06', key: 'stats', hash: '#/more', ready: '.stats-grid', run: ['scrollTo', { sel: '.stats-grid ~ section.card', nth: 1, offset: 14, waitText: '.acc-row', wide: { sel: '.stats-grid', offset: 70 } }] },
  { n: '07', key: 'build', hash: '#/', ready: '.today-main', run: ['build', { verb: 'hacer', tense: 'indef', seed: 1, match: 'paella', words: 4 }] },
];
const pickList = (v, all) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : all);
const locales = pickList(opt('locales'), Object.keys(LOCALES));
const targets = pickList(opt('targets'), Object.keys(TARGETS));
const shots = SHOTS.filter((s) => pickList(opt('shots'), SHOTS.map((x) => x.key)).includes(s.key));
for (const l of locales) if (!LOCALES[l]) throw new Error(`Unknown locale ${l}`);
for (const t of targets) if (!TARGETS[t]) throw new Error(`Unknown target ${t}`);

// ---------- статический сервер ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const memFiles = new Map(); // снимки без рамки для шаблона: /__shot/<имя>.png
const server = http.createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (memFiles.has(path)) {
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
    res.end(memFiles.get(path));
    return;
  }
  const file = normalize(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
  if (!file.startsWith(ROOT + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});

// ---------- Chrome и DevTools ----------
class CDP {
  constructor(url) {
    this.id = 0;
    this.pending = new Map();
    this.handlers = [];
    this.ws = new WebSocket(url);
    this.ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) {
        const { ok, fail, method } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) fail(new Error(`${method}: ${m.error.message}`));
        else ok(m.result);
      } else if (m.method) for (const h of this.handlers) h(m);
    });
    this.open = new Promise((ok, fail) => {
      this.ws.addEventListener('open', ok, { once: true });
      this.ws.addEventListener('error', fail, { once: true });
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((ok, fail) => this.pending.set(id, { ok, fail, method }));
  }
  on(fn) { this.handlers.push(fn); }
}

async function launchChrome() {
  const dir = mkdtempSync(join(tmpdir(), 'verbos-screens-'));
  const proc = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--force-color-profile=srgb', '--mute-audio', '--disable-extensions', '--disable-background-networking',
    '--disable-sync', '--disable-component-update', '--lang=en-US', 'about:blank',
  ], { stdio: 'ignore' });
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await sleep(100);
  await sleep(100);
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const cdp = new CDP(`ws://127.0.0.1:${port}${path}`);
  await cdp.open;
  return { cdp, proc, dir };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Вкладка в своём контексте (отдельные localStorage и IndexedDB)
async function newPage(cdp, { isolated = true } = {}) {
  const browserContextId = isolated ? (await cdp.send('Target.createBrowserContext', { disposeOnDetach: true })).browserContextId : undefined;
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const page = { s, targetId, browserContextId, errors: [], label: '' };
  cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.loadEventFired') page.onLoad?.();
    if (m.method === 'Runtime.exceptionThrown') page.errors.push(`${page.label}: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') page.errors.push(`${page.label}: console.error ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') page.errors.push(`${page.label}: ${m.params.entry.text} ${m.params.entry.url || ''}`);
  });
  await Promise.all([s('Page.enable'), s('Runtime.enable'), s('Log.enable'), s('Network.enable')]);
  page.close = async () => {
    await cdp.send('Target.closeTarget', { targetId });
    if (browserContextId) await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  };
  return page;
}

async function evaluate(page, expression) {
  const r = await page.s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${page.label}: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
  return r.result.value;
}

async function goto(page, url) {
  const loaded = new Promise((ok) => {
    const off = setTimeout(ok, 15000);
    page.onLoad = () => { clearTimeout(off); ok(); };
  });
  await page.s('Page.navigate', { url });
  await loaded;
}

async function capture(page) {
  const { data } = await page.s('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  return Buffer.from(data, 'base64');
}

// Часовой пояс, в котором сейчас около 9 утра: «Buenos días» и строка состояния 9:41 не спорят друг с другом
function morningZone() {
  let x = (9 - new Date().getUTCHours() + 48) % 24;
  if (x > 14) x -= 24;
  return x === 0 ? 'Etc/GMT' : `Etc/GMT${x > 0 ? '-' : '+'}${Math.abs(x)}`;
}

// Предсказуемый Math.random в странице (одни и те же карточки в каждом языке); __seedRandom(n) — начать заново
const RANDOM_SCRIPT = `(() => {
  let a = 1;
  window.__seedRandom = (n) => { a = n >>> 0; };
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();`;

// Действия на экране приложения. Модули берутся по тем же адресам, что у приложения, — это те же экземпляры.
const PAGE_HELPERS = `window.__shot = {
  async waitFor(sel, ms = 8000) {
    const t0 = Date.now();
    while (!document.querySelector(sel)) {
      if (Date.now() - t0 > ms) throw new Error('Not found: ' + sel);
      await new Promise((r) => setTimeout(r, 50));
    }
    return document.querySelector(sel);
  },
  async settle() {
    await document.fonts.ready;
    const imgs = [...document.images];
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000); }))));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 350));
  },
  async startEx({ ex, verb, tense, seed = 1, match }) {
    const s = await import('/js/ui/session.js');
    const sch = await import('/js/scheduler.js');
    for (let k = 0; k < 60; k++) {
      window.__seedRandom(seed + k);
      const q = sch.buildPractice({ tenses: [tense], verbs: [verb], count: 1, exercises: [ex] });
      window.__item = q[0];
      document.querySelector('.ex-card')?.remove();
      s.startSession(q, { mode: 'practice' });
      const card = await this.waitFor('.ex-card');
      if (!match || card.innerText.includes(match)) break;
      if (k === 59) throw new Error('No exercise with ' + match);
    }
    if (window.__item.ex !== ex) throw new Error('Exercise ' + window.__item.ex + ' instead of ' + ex);
    await new Promise((r) => setTimeout(r, 150));
    document.activeElement?.blur?.();
    return { p: window.__item.p, ex: window.__item.ex };
  },
  // Верный ответ и «Проверить»: обратная связь остаётся на экране (autoAdvance выключен в демо-прогрессе)
  async feedback(o) {
    await this.startEx(o);
    const { conjugate } = await import('/js/engine/conjugate.js');
    const it = window.__item;
    const input = document.querySelector('.ex-card .answer');
    input.value = conjugate(it.inf).T[it.tense][it.p][0];
    document.querySelector('.ex-card .answer-box .btn.primary').click();
    await this.waitFor('.ex-card.is-ok');
    await new Promise((r) => setTimeout(r, 150));
    document.activeElement?.blur?.();
    window.scrollTo(0, 0);
  },
  // «Соберите фразу»: первые слова уже выбраны
  async build({ words = 3, ...o }) {
    await this.startEx({ ...o, ex: 'build' });
    const { EXAMPLES } = await import('/js/data/examples.js');
    const { exampleTr } = await import('/js/data/lang.js');
    const ru = document.querySelector('.ex-card .sentence').textContent.trim();
    const ex = EXAMPLES[o.verb].find((e) => exampleTr(e).trim() === ru);
    if (!ex) throw new Error('Example not found for build');
    const plain = (w) => w.toLowerCase().replace(/[^\\p{L}]/gu, '');
    const order = ex.es.replace(/[[\\]]/g, '').split(/\\s+/).map(plain).filter(Boolean);
    for (const w of order.slice(0, words)) {
      const b = [...document.querySelectorAll('.build-bank .tile:not(.used)')].find((x) => plain(x.textContent) === w);
      if (!b) throw new Error('Tile not found: ' + w);
      b.click();
    }
  },
  // Прокрутка к элементу: он оказывается под строкой состояния (safe — её высота) с отступом offset
  // wide — другие параметры для планшета (на нём видно больше, прокручивать нужно меньше)
  async scrollTo({ wide, ...o }) {
    if (wide && innerWidth >= 700) o = { ...o, nth: 0, ...wide };
    const { sel, nth = 0, offset = 0, waitText } = o;
    if (waitText) await this.waitFor(waitText);
    await this.waitFor(sel);
    await this.settle();
    const el = document.querySelectorAll(sel)[nth];
    if (!el) throw new Error('Not found: ' + sel + ' #' + nth);
    const safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top')) || 0;
    window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - safe - offset));
  },
  async paywall(price) {
    const pro = await import('/js/pro.js');
    const ui = await import('/js/ui/pro.js');
    if (price) pro.setProvider({ ...pro.webStubProvider, product: async () => ({ id: pro.PRODUCT_ID, price }) });
    ui.openPro();
    await this.waitFor('.modal-back.show .pro-sheet');
    await new Promise((r) => setTimeout(r, 400));
    document.activeElement?.blur?.();
  },
  // Что видно на экране: для проверки (язык, пустые экраны)
  probe() {
    const view = document.getElementById('view');
    return { lang: document.documentElement.lang, text: (document.body.innerText || '').slice(0, 400), empty: !view || !view.innerText.trim() };
  },
};`;

// ---------- основной цикл ----------
async function main() {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  console.log(`server ${base}`);
  const { cdp, proc, dir } = await launchChrome();
  const report = [];
  const allErrors = [];
  const tz = morningZone();
  try {
    // Вкладка-шаблон: рамка, графика, иконка
    const framer = await newPage(cdp, { isolated: false });
    framer.label = 'frame';
    await goto(framer, `${base}/tools/store-screens/frame.html`);

    const frameShot = async (png, name, t, caption) => {
      memFiles.set(`/__shot/${name}.png`, png);
      const f = t.frame;
      await framer.s('Emulation.setDeviceMetricsOverride', { width: f.W, height: f.H, deviceScaleFactor: 1, mobile: false });
      const info = await evaluate(framer, `renderFrame(${JSON.stringify({ ...f, shot: `/__shot/${name}.png?${Date.now()}`, app: t.app, caption })})`);
      const out = decodePng(await capture(framer));
      memFiles.delete(`/__shot/${name}.png`);
      if (out.width !== f.W || out.height !== f.H) throw new Error(`${name}: ${out.width}×${out.height}`);
      return { png: encodePng(out), info };
    };

    for (const loc of locales) {
      const L = LOCALES[loc];
      const page = await newPage(cdp);
      await page.s('Emulation.setTimezoneOverride', { timezoneId: tz });
      await page.s('Page.addScriptToEvaluateOnNewDocument', { source: RANDOM_SCRIPT });
      // Аватар — статичная картинка (без анимации), чтобы кадр был одинаковым
      await page.s('Network.setBlockedURLs', { urls: ['*notoemoji*512.webp'] });
      for (const tk of targets) {
        const t = TARGETS[tk];
        await page.s('Emulation.setDeviceMetricsOverride', { width: t.app.w, height: t.app.h, deviceScaleFactor: t.app.dpr, mobile: true });
        await page.s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
        for (const shot of shots) {
          page.label = `${loc}/${tk}/${shot.n}-${shot.key}`;
          // Каждый снимок — с чистого демо-прогресса: ответы предыдущих снимков его не меняют
          await goto(page, `${base}/tools/store-screens/frame.html`);
          const sum = await evaluate(page, `import('/tools/store-screens/seed.js').then((m) => m.seed(${JSON.stringify({ lang: L.lang, name: L.name })}))`);
          await goto(page, `${base}/${shot.hash}`);
          await evaluate(page, `document.documentElement.style.setProperty('--safe-area-inset-top', '${t.safe[0]}px'); document.documentElement.style.setProperty('--safe-area-inset-bottom', '${t.safe[1]}px'); ${PAGE_HELPERS}`);
          await evaluate(page, `__shot.waitFor(${JSON.stringify(shot.ready)})`);
          if (shot.run) await evaluate(page, `__shot.${shot.run[0]}(${JSON.stringify(shot.run[1])})`);
          await evaluate(page, '__shot.settle()');
          const probe = await evaluate(page, '__shot.probe()');
          if (probe.lang !== L.lang) throw new Error(`${page.label}: language ${probe.lang}, expected ${L.lang}`);
          if (probe.empty) throw new Error(`${page.label}: empty screen`);
          const raw = await capture(page);
          const name = `${loc}-${tk}-${shot.n}`;
          const caption = L.captions[shot.key];
          const { png, info } = await frameShot(raw, name, t, caption);
          const file = join(OUT, loc, tk, `${shot.n}-${shot.key}.png`);
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, png);
          if (flag('raw')) writeFileSync(file.replace(/\.png$/, '.raw.png'), raw);
          report.push(`${page.label}: "${caption}" (font ${info.capFont}px, ${info.lines} line${info.lines > 1 ? 's' : ''}) seed=${JSON.stringify(sum)}`);
          console.log(report[report.length - 1]);
        }
      }
      allErrors.push(...page.errors);
      await page.close();
    }

    if (!flag('no-extras')) {
      // Графика Google Play 1024×500 на каждом языке
      const rows = [['yo', '<span class="irr">tuv</span>e'], ['tú', '<span class="irr">tuv</span>iste'], ['él / ella', '<span class="irr">tuv</span>o'],
        ['nosotros', '<span class="irr">tuv</span>imos'], ['vosotros', '<span class="irr">tuv</span>isteis'], ['ellos', '<span class="irr">tuv</span>ieron']];
      await framer.s('Emulation.setDeviceMetricsOverride', { width: 1024, height: 500, deviceScaleFactor: 1, mobile: false });
      for (const loc of locales) {
        await goto(framer, `${base}/tools/store-screens/frame.html`);
        await evaluate(framer, `renderFeature(${JSON.stringify({ icon: '/native/assets/icon-only.png', tagline: LOCALES[loc].tagline, rows })})`);
        const out = decodePng(await capture(framer));
        mkdirSync(join(OUT, loc), { recursive: true });
        writeFileSync(join(OUT, loc, 'play-feature.png'), encodePng(out));
        console.log(`${loc}: play-feature.png "${LOCALES[loc].tagline}"`);
      }
      // Иконка Google Play 512×512 (32 бита)
      await framer.s('Emulation.setDeviceMetricsOverride', { width: 512, height: 512, deviceScaleFactor: 1, mobile: false });
      await goto(framer, `${base}/tools/store-screens/frame.html`);
      await evaluate(framer, `renderIcon('/native/assets/icon-only.png')`);
      writeFileSync(join(OUT, 'play-icon-512.png'), encodePng(decodePng(await capture(framer)), { alpha: true }));
      console.log('play-icon-512.png');

      // Снимок листа покупки для проверки покупки в App Store: английский, iPhone, без рамки, Pro выключен.
      // Цена — из ios/App/Verbos.storekit (в веб-версии магазина нет, цену показывает только нативная сборка)
      const sk = JSON.parse(readFileSync(join(ROOT, 'native/ios/App/Verbos.storekit'), 'utf8'));
      const price = sk.products?.[0]?.displayPrice ? `$${sk.products[0].displayPrice}` : null;
      const page = await newPage(cdp);
      page.label = 'iap-review-paywall';
      await page.s('Emulation.setTimezoneOverride', { timezoneId: tz });
      await page.s('Page.addScriptToEvaluateOnNewDocument', { source: RANDOM_SCRIPT });
      await page.s('Network.setBlockedURLs', { urls: ['*notoemoji*512.webp'] });
      const t = TARGETS['ios-6.9'];
      await page.s('Emulation.setDeviceMetricsOverride', { width: t.app.w, height: t.app.h, deviceScaleFactor: t.app.dpr, mobile: true });
      await goto(page, `${base}/tools/store-screens/frame.html`);
      await evaluate(page, `import('/tools/store-screens/seed.js').then((m) => m.seed(${JSON.stringify({ lang: 'en', name: LOCALES['en-US'].name, pro: false })}))`);
      await goto(page, `${base}/#/`);
      await evaluate(page, PAGE_HELPERS);
      await evaluate(page, `__shot.waitFor('.today-main')`);
      await evaluate(page, '__shot.settle()');
      await evaluate(page, `__shot.paywall(${JSON.stringify(price)})`);
      const out = decodePng(await capture(page));
      if (out.width !== 1320 || out.height !== 2868) throw new Error(`paywall: ${out.width}×${out.height}`);
      writeFileSync(join(OUT, 'iap-review-paywall.png'), encodePng(out));
      console.log(`iap-review-paywall.png (price ${price})`);
      allErrors.push(...page.errors);
      await page.close();
    }
    allErrors.push(...framer.errors);
  } finally {
    proc.kill('SIGTERM');
    server.close();
    await sleep(300);
    rmSync(dir, { recursive: true, force: true });
  }
  if (allErrors.length) {
    console.log(`\n${allErrors.length} console error(s):`);
    for (const e of [...new Set(allErrors)]) console.log('  ' + e);
    process.exitCode = 1;
  }
  console.log(`\n→ ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
