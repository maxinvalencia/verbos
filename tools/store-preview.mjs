// Видео-превью для App Store (App Preview) на языках магазина — из веб-версии приложения в headless Chrome.
// Сценарий (tools/store-screens/preview-page.js) идёт в реальном времени, кадры снимает Page.startScreencast,
// ffmpeg собирает сцены с наплывом между ними в H.264 886×1920, 30 к/с, с беззвучной стереодорожкой AAC 256 кбит/с
// (так требует App Store Connect). В кадре только бесплатная часть приложения — иначе нужна пометка о покупке.
// Демо-прогресс тот же, что у снимков магазина (tools/store-screens/seed.js), подписи — из captions.mjs.
//
// Запуск:
//   node tools/store-preview.mjs --out docs/store/creative/preview
//   node tools/store-preview.mjs --out /tmp/p --locales en-US,ru --keep-frames
// Нужны Chrome и ffmpeg. Результат: <out>/<язык>/app-preview-886x1920.mp4 и poster.png (кадр для обложки).
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, statSync, symlinkSync } from 'node:fs';
import { join, dirname, extname, resolve, normalize, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { LOCALES } from './store-screens/captions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? def : args[i + 1];
};
const OUT = resolve(opt('out', 'store-assets/preview'));
const CHROME = opt('chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const locales = (opt('locales') || Object.keys(LOCALES).join(',')).split(',').map((s) => s.trim()).filter(Boolean);
for (const l of locales) if (!LOCALES[l]) throw new Error(`Unknown locale ${l}`);

// Экран приложения: 443×960 CSS px при плотности 2 = 886×1920 — размер превью для iPhone 6,9″
const APP = { w: 443, h: 960, dpr: 2, safeTop: 54, safeBottom: 34 };
const W = APP.w * APP.dpr;
const H = APP.h * APP.dpr;
const FPS = 30;
// Карточки занятия: пример с пропуском и сборка фразы (те же, что на снимках магазина)
const CARDS = [
  { ex: 'cloze', verb: 'tener', tense: 'pres', match: 'hermanas' },
  { ex: 'build', verb: 'hablar', tense: 'pres', match: 'idiomas' },
];
const XFADE = 0.2; // наплыв между сценами, секунды

// ---------- статический сервер ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = normalize(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
  if (!file.startsWith(ROOT + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});

// ---------- Chrome и DevTools ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  const dir = mkdtempSync(join(tmpdir(), 'verbos-preview-'));
  const proc = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--force-color-profile=srgb', '--mute-audio', '--disable-extensions', '--disable-background-networking',
    '--disable-sync', '--disable-component-update', '--lang=en-US', `--window-size=${APP.w},${APP.h}`, 'about:blank',
  ], { stdio: 'ignore' });
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await sleep(100);
  await sleep(100);
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const cdp = new CDP(`ws://127.0.0.1:${port}${path}`);
  await cdp.open;
  return { cdp, proc, dir };
}

async function newPage(cdp) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const page = { s, errors: [], frames: [], label: '' };
  cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.loadEventFired') page.onLoad?.();
    if (m.method === 'Page.screencastFrame') {
      page.frames.push({ ts: m.params.metadata.timestamp, data: m.params.data });
      s('Page.screencastFrameAck', { sessionId: m.params.sessionId }).catch(() => {});
    }
    if (m.method === 'Runtime.exceptionThrown') page.errors.push(`${page.label}: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') page.errors.push(`${page.label}: console.error ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  });
  await Promise.all([s('Page.enable'), s('Runtime.enable'), s('Network.enable')]);
  page.close = async () => {
    await cdp.send('Target.closeTarget', { targetId });
    await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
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

// Часовой пояс, в котором сейчас около 9 утра: «Buenos días» и 9:41 в строке состояния не спорят
function morningZone() {
  let x = (9 - new Date().getUTCHours() + 48) % 24;
  if (x > 14) x -= 24;
  return x === 0 ? 'Etc/GMT' : `Etc/GMT${x > 0 ? '-' : '+'}${Math.abs(x)}`;
}

// Предсказуемый Math.random (одни и те же карточки в каждом языке); __seedRandom(n) — начать заново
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

function ffmpeg(argv) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...argv], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg: ' + (r.stderr || r.error));
}

async function main() {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { cdp, proc, dir } = await launchChrome();
  const tz = morningZone();
  const errors = [];
  try {
    for (const loc of locales) {
      const L = LOCALES[loc];
      const page = await newPage(cdp);
      page.label = loc;
      await page.s('Emulation.setTimezoneOverride', { timezoneId: tz });
      await page.s('Page.addScriptToEvaluateOnNewDocument', { source: RANDOM_SCRIPT });
      await page.s('Network.setBlockedURLs', { urls: ['*notoemoji*512.webp'] });
      await page.s('Emulation.setDeviceMetricsOverride', { width: APP.w, height: APP.h, deviceScaleFactor: APP.dpr, mobile: true });
      await page.s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

      const open = async () => {
        await goto(page, `${base}/tools/store-screens/frame.html`);
        await evaluate(page, `import('/tools/store-screens/seed.js').then((m) => m.seed(${JSON.stringify({ lang: L.lang, name: L.name })}))`);
        await goto(page, `${base}/#/`);
        await evaluate(page, `import('/tools/store-screens/preview-page.js').then((m) => { window.__pv = m; m.setup(${JSON.stringify({ safeTop: APP.safeTop, safeBottom: APP.safeBottom })}); })`);
        await evaluate(page, `(async () => { for (let i = 0; i < 200 && !document.querySelector('.today-main'); i++) await new Promise((r) => setTimeout(r, 50)); })()`);
      };
      // Подбор карточек — на отдельной загрузке, запись — с чистого демо-прогресса
      await open();
      const cards = (await evaluate(page, `__pv.preflight(${JSON.stringify(CARDS)})`)).map((c, i) => ({ ...c, match: CARDS[i].match }));
      await open();
      const lang = await evaluate(page, 'document.documentElement.lang');
      if (lang !== L.lang) throw new Error(`${loc}: language ${lang}, expected ${L.lang}`);

      page.frames = [];
      await page.s('Page.startScreencast', { format: 'jpeg', quality: 100, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
      const marks = await evaluate(page, `__pv.run(${JSON.stringify({ cards, captions: L.captions, safeTop: APP.safeTop })})`);
      await sleep(150);
      await page.s('Page.stopScreencast');
      errors.push(...page.errors);
      await page.close();

      // Кадры → по списку на сцену (screencast шлёт кадр только когда картинка меняется, поэтому у кадров длительности)
      const all = page.frames.sort((a, b) => a.ts - b.ts);
      const outDir = join(OUT, loc);
      const tmp = join(outDir, 'frames');
      rmSync(tmp, { recursive: true, force: true });
      mkdirSync(tmp, { recursive: true });
      const clips = [];
      let count = 0;
      let maxGap = 0;
      // Каждая сцена раскладывается ровно по кадрам ролика: кадр m — то, что было на экране в момент a + m/FPS
      // (последний снятый к этому времени кадр). Списком с длительностями нельзя: ffmpeg округляет их до 1/25 с.
      const saved = new Map();
      const file = (f) => {
        if (!saved.has(f)) {
          saved.set(f, `u${String(saved.size).padStart(5, '0')}.jpg`);
          writeFileSync(join(tmp, saved.get(f)), Buffer.from(f.data, 'base64'));
        }
        return saved.get(f);
      };
      const before = (t) => {
        let i = 0;
        while (i + 1 < all.length && all[i + 1].ts <= t) i++;
        return all[i];
      };
      marks.scenes.forEach(([a, b, steps], n) => {
        const seq = [];
        const live = (from, to) => {
          const len = Math.round((to - from) * FPS);
          for (let m = 0; m < len; m++) seq.push(before(from + m / FPS));
        };
        if (steps) {
          // Прокрутка по шагам: на шаг — один кадр, последний снятый до начала следующего шага
          live(a, steps[0]);
          for (let i = 0; i + 1 < steps.length; i++) seq.push(before(steps[i + 1] - 0.002));
          live(steps[steps.length - 1], b);
        } else {
          live(a, b);
        }
        let run = 1;
        seq.forEach((f, m) => {
          symlinkSync(file(f), join(tmp, `s${n}-${String(m).padStart(5, '0')}.jpg`));
          run = m && seq[m - 1] === f ? run + 1 : 1;
          if (m + 1 < seq.length) maxGap = Math.max(maxGap, run / FPS);
        });
        clips.push({ pattern: join(tmp, `s${n}-%05d.jpg`), dur: seq.length / FPS });
      });
      count = saved.size;
      if (count < 50) throw new Error(`${loc}: only ${count} frames`);
      // Сцены → один ролик: наплыв XFADE между сценами, ограниченный диапазон яркости и метки BT.709
      const inputs = clips.flatMap((c) => ['-framerate', String(FPS), '-i', c.pattern]);
      const prep = clips.map((c, n) => `[${n}:v]scale=${W}:${H}:flags=lanczos,format=yuv444p,setpts=PTS-STARTPTS[c${n}]`);
      let last = 'c0';
      let offset = 0;
      const mix = [];
      for (let n = 1; n < clips.length; n++) {
        offset += clips[n - 1].dur - XFADE;
        mix.push(`[${last}][c${n}]xfade=transition=fade:duration=${XFADE}:offset=${offset.toFixed(3)}[x${n}]`);
        last = `x${n}`;
      }
      const dur = clips.reduce((n, c) => n + c.dur, 0) - XFADE * (clips.length - 1);
      const graph = [...prep, ...mix, `[${last}]scale=${W}:${H}:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709[v]`].join(';');
      const out = join(outDir, `app-preview-${W}x${H}.mp4`);
      ffmpeg([...inputs, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-filter_complex', graph, '-map', '[v]', '-map', `${clips.length}:a`, '-t', dur.toFixed(3), '-r', String(FPS),
        '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.0', '-preset', 'slow', '-crf', '15', '-maxrate', '12M', '-bufsize', '12M', '-g', '30', '-bf', '2',
        '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv',
        '-c:a', 'aac_at', '-aac_at_mode', 'cbr', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-video_track_timescale', '30000', '-movflags', '+faststart', out]);
      // Обложка: момент после верного ответа (с поправкой на наплывы перед ним — их нет, обложка в первой сцене)
      const posterAt = Math.max(0, marks.poster - marks.scenes[0][0]);
      ffmpeg(['-ss', posterAt.toFixed(2), '-i', out, '-frames:v', '1', join(outDir, 'poster.png')]);
      if (!args.includes('--keep-frames')) rmSync(tmp, { recursive: true, force: true });
      const mb = statSync(out).size / 1048576;
      console.log(`${loc}: ${dur.toFixed(1)} s, ${count} frames (longest still ${maxGap.toFixed(2)} s), ${mb.toFixed(1)} MB, poster at ${posterAt.toFixed(1)} s → ${out}`);
      if (dur < 15 || dur > 30) throw new Error(`${loc}: duration ${dur.toFixed(1)} s is outside 15–30 s`);
    }
  } finally {
    proc.kill('SIGTERM');
    server.close();
    await sleep(300);
    rmSync(dir, { recursive: true, force: true });
  }
  if (errors.length) {
    console.log(`\n${errors.length} console error(s):`);
    for (const e of [...new Set(errors)]) console.log('  ' + e);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
