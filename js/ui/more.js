// «Ещё»: статистика, настройки, экспорт/импорт, о методике.
import { h, icon, toast, dialog, confirmDialog } from './dom.js';
import { bar, say, exName, syncErrorText } from './common.js';
import { logRange, logInfo, logClear, summarize } from '../log.js';
import { TENSES } from '../data/tenses.js';
import { meaning } from '../data/lang.js';
import {
  state, save, streak, dayKey, exportFile, importLog, markExported, parseImport, importData, resetAll, DEFAULT_SETTINGS,
  snapshot, listSnapshots, restoreSnapshot,
} from '../store.js';
import { APP_VERSION } from '../version.js';
import { avatarImg, pickAvatar } from './avatar.js';
import { forecast, tenseMastery, hardestVerbs, counts } from '../scheduler.js';
import { spanishVoices, onVoices, canSpeak, canRecognize } from '../speech.js';
import { applyTheme } from '../theme.js';
import {
  syncInfo, onSyncStatus, syncNow, connect, disconnect, resetSync, markReplaced, overwriteRemote, syncToken, TOKEN_URL, cloudKind,
} from '../sync.js';
import {
  t, tn, setLang, getLang, localeCodes, LOCALES, fmtDate, fmtDateTime,
} from '../i18n.js';
import { isPro } from '../pro.js';
import { isNative, nativePlatform } from '../platform.js';
import { canHaptic } from '../haptics.js';
import { proSection, proCard } from './pro.js';
import { remindersSection } from './reminders.js';
import { achievementsCard } from './achievements.js';
import { weeklyCard } from './weekly.js';

// Дни недели в прогнозе, по Date.getDay() (0 — воскресенье)
const WEEKDAYS = [
  'more.stats.forecast.sun', 'more.stats.forecast.mon', 'more.stats.forecast.tue', 'more.stats.forecast.wed',
  'more.stats.forecast.thu', 'more.stats.forecast.fri', 'more.stats.forecast.sat',
];

export function renderMore(root) {
  root.append(h('div.page',
    h('h1', t('more.title')),
    profileSection(),
    proSection(),
    statsSection(),
    syncSection(),
    dataSection(),
    settingsSection(),
    aboutSection()));
}

// ---------- профиль ----------
function profileSection() {
  const p = state.profile;
  const avBtn = h('button.av-btn', { type: 'button', 'aria-label': t('more.profile.avatar'), onclick: choose });
  const drawAv = (animate) => avBtn.replaceChildren(avatarImg(p.avatar, 72, { animate, stopAfter: 8000 }), h('span.av-edit', icon('edit', 14)));
  drawAv(true);
  async function choose() {
    const code = await pickAvatar(p.avatar);
    if (code === null) return;
    p.avatar = code;
    p.at = Date.now();
    save(true);
    drawAv(true);
  }
  const name = h('input.answer.name-input', {
    type: 'text',
    value: p.name,
    placeholder: t('more.profile.name.placeholder'),
    maxlength: '30',
    autocomplete: 'given-name',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    'aria-label': t('more.profile.name'),
    oninput: (e) => {
      p.name = e.target.value.trim().slice(0, 30);
      p.at = Date.now();
      save();
    },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
  });
  return h('section.card.profile',
    h('div.profile-row', avBtn, h('div.profile-name', h('small.muted', t('more.profile.name')), name)),
    h('p.small.muted', t('more.profile.hint')));
}

// ---------- статистика ----------
function statsSection() {
  const sk = streak();
  const c = counts();
  let n30 = 0;
  let ok30 = 0;
  let ms30 = 0;
  let total = 0;
  const d = new Date();
  for (const [k, v] of Object.entries(state.days)) {
    total += v.n;
    const age = (d - new Date(k)) / 86400000;
    if (age <= 30) {
      n30 += v.n;
      ok30 += v.ok;
      ms30 += v.ms;
    }
  }
  const acc = n30 ? Math.round((ok30 / n30) * 100) : 0;

  const fc = forecast(14);
  const maxF = Math.max(1, ...fc);
  const fcBars = h('div.fc', fc.map((n, i) => {
    const dd = new Date();
    dd.setDate(dd.getDate() + i);
    return h('div.fc-col', { title: `${n}` },
      h('small', n ? String(n) : ''),
      h('div.fc-bar', { style: { height: Math.round((n / maxF) * 70) + 'px' } }),
      h('small.muted', t(i === 0 ? 'more.stats.forecast.today' : WEEKDAYS[dd.getDay()])));
  }));

  // Основные цифры, активность и прогноз — всем; подробности (освоение времён, точность по журналу,
  // трудные глаголы) — Pro. Журнал ведётся и без Pro: после покупки видна вся история.
  const pro = isPro();
  const mastery = tenseMastery();
  const tm = !pro ? [] : TENSES.filter((t) => state.unlocked.includes(t.id) || mastery[t.id].started).map((t) => {
    const m = mastery[t.id];
    return h('div.prog-row', h('span.pr-label', t.es), bar(m.total ? m.mastered / m.total : 0, 'ok'), h('small.muted', `${m.mastered}/${m.total}`));
  });

  const hard = pro ? hardestVerbs(10) : [];

  return h('section',
    h('h2', t('more.stats.title')),
    h('div.stats-grid',
      stat(sk.days, t('more.stats.streak'), 'flame'),
      stat(c.introduced, t('more.stats.learning')),
      stat(c.known, t('more.stats.known')),
      stat(acc + '%', t('more.stats.accuracy')),
      stat(total, t('more.stats.answers')),
      stat(Math.round(ms30 / 60000), t('more.stats.minutes'))),
    achievementsCard(),
    weeklyCard(),
    h('section.card', h('div.card-title', t('more.stats.activity')), heatmap()),
    h('section.card', h('div.card-title', t('more.stats.forecast')), fcBars),
    tm.length ? h('section.card', h('div.card-title', t('more.stats.mastery')), tm) : null,
    pro ? logStatsSection() : proCard(t('more.stats.pro'), t('more.stats.pro.text')),
    hard.length ? h('section.card', h('div.card-title', t('more.stats.hardest')),
      h('div.chips', hard.map((inf) => h('a.chip', { href: '#/verb/' + encodeURIComponent(inf) }, h('b', inf), h('small', ' ' + meaning(inf).split(/[;,]/)[0]))))) : null);
}

// Точность по журналу ответов: загружается отдельно, журнал лежит в IndexedDB
function logStatsSection() {
  const DAYS = 30;
  const body = h('div', h('p.small.muted', t('common.loading')));
  const row = (label, c) => h('div.prog-row.acc-row',
    h('span.pr-label', label),
    bar(c.ok / c.n, c.ok / c.n >= 0.85 ? 'ok' : ''),
    h('small.muted', `${Math.round((c.ok / c.n) * 100)}% · ${c.n}`));
  logRange(Date.now() - DAYS * 86400000).then((rows) => {
    const sum = summarize(rows.filter((r) => r.ex !== 'known'), (id) => (id.startsWith('m:') ? 'm' : id.split(':')[2]));
    if (!sum.all.n) {
      body.replaceChildren(h('p.small.muted', t('more.log.empty')));
      return;
    }
    const target = Math.round(state.settings.retention * 100);
    const ret = sum.retention;
    const tenses = [['m', t('more.log.meaning')], ...TENSES.map((x) => [x.id, x.es])].filter(([id]) => sum.tenses[id]);
    // Одно название может объединять несколько упражнений («Значение: выбор»)
    const byName = new Map();
    for (const [ex, c] of Object.entries(sum.exercises)) {
      const cur = byName.get(exName(ex)) || { n: 0, ok: 0 };
      byName.set(exName(ex), { n: cur.n + c.n, ok: cur.ok + c.ok });
    }
    body.replaceChildren(...[
      ret.n >= 10
        ? h('p', tn('more.log.retention', { pct: Math.round((ret.ok / ret.n) * 100), target, answers: t('count.answers', { n: ret.n }) }))
        : h('p.small.muted', t('more.log.retention.few', { target })),
      h('div.learn-sub', t('more.log.byTense')),
      ...tenses.map(([id, label]) => row(label, sum.tenses[id])),
      byName.size ? h('div.learn-sub', t('more.log.byExercise')) : null,
      ...[...byName].sort((a, b) => b[1].n - a[1].n).map(([label, c]) => row(label, c)),
      h('p.small.muted', t('more.log.note')),
    ].filter(Boolean));
  }).catch(() => body.replaceChildren(h('p.small.muted', t('log.unavailable'))));
  return h('section.card', h('div.card-title', t('more.log.title', { days: DAYS })), body);
}

function stat(v, label, ic) {
  return h('div.stat-box', h('b', ic ? [icon(ic, 18), ' '] : null, String(v)), h('small', label));
}

function heatmap() {
  const weeks = 17;
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - (weeks * 7 - 1));
  // Начинаем с понедельника
  while ((start.getDay() + 6) % 7 !== 0) start.setDate(start.getDate() - 1);
  const goal = state.settings.dailyGoal;
  const cols = [];
  const dt = new Date(start);
  while (dt <= end) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const n = state.days[dayKey(dt)]?.n || 0;
      const lvl = dt > end ? -1 : n === 0 ? 0 : n < goal / 2 ? 1 : n < goal ? 2 : n < goal * 2 ? 3 : 4;
      col.push(h('div.hm-cell.l' + lvl, { title: `${dayKey(dt)}: ${n}` }));
      dt.setDate(dt.getDate() + 1);
    }
    cols.push(h('div.hm-col', col));
  }
  return h('div.heatmap', cols);
}

// ---------- синхронизация ----------
function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return t('more.sync.justNow');
  if (m < 60) return t('more.sync.minutesAgo', { n: m });
  return fmtWhen(ts);
}

// Магазинная сборка: на iOS — iCloud (включён сам), на Android — резервная копия Android в Google-аккаунте.
// Gist с токеном GitHub — только в веб-версии.
function syncSection() {
  if (cloudKind() === 'icloud') return icloudSection();
  if (isNative()) return nativePlatform() === 'android' ? googleBackupSection() : null;
  return gistSection();
}

function icloudSection() {
  const box = h('section.card.sync-card');
  const off = onSyncStatus(() => {
    if (!box.isConnected) off();
    else draw();
  });
  function draw() {
    const info = syncInfo();
    const title = h('div.card-title', icon('refresh', 18), ' ' + t('more.icloud.title'));
    if (!info.available) {
      box.replaceChildren(title, h('p.small.warn-text', t('more.icloud.unavailable')));
      return;
    }
    const failed = info.error && !info.busy;
    const status = info.busy ? t('more.sync.busy')
      : failed ? t('more.sync.failed')
        : info.syncedAt ? t('more.sync.synced', { when: ago(info.syncedAt) }) : t('more.icloud.on');
    box.replaceChildren(...[
      title,
      h('div.sync-state' + (failed ? '.err' : ''), failed ? null : icon('check', 18), ' ', status),
      failed ? h('p.small.warn-text', syncErrorText(info.error)) : null,
      h('p.small.muted', t('more.icloud.text')),
      h('div.btn-row.wrap',
        h('button.btn.ghost', { type: 'button', disabled: info.busy, onclick: () => syncNow({ manual: true }) }, t('more.sync.now')),
        info.error === 'bad-remote' && !info.busy ? h('button.btn.ghost', { type: 'button', onclick: overwrite }, t('more.sync.overwrite')) : null),
    ].filter(Boolean));
  }
  async function overwrite() {
    if (!(await confirmDialog(t('more.sync.overwrite.confirm'), t('more.icloud.overwrite.text'), t('more.sync.overwrite.ok'), true))) return;
    overwriteRemote();
  }
  draw();
  return box;
}

function googleBackupSection() {
  return h('section.card.sync-card',
    h('div.card-title', icon('refresh', 18), ' ' + t('more.gbackup.title')),
    h('p.small.muted', t('more.gbackup.text')));
}

function gistSection() {
  const box = h('section.card.sync-card');
  const title = () => h('div.card-title', icon('refresh', 18), ' ' + t('more.sync.title'));
  let connecting = false;
  let replacing = false; // вводят новый токен взамен негодного
  const off = onSyncStatus(() => {
    if (!box.isConnected) off();
    else if (!connecting) draw();
  });

  function draw() {
    const info = syncInfo();
    if (!info.connected || replacing) {
      drawOff();
      return;
    }
    const badToken = ['auth', 'forbidden'].includes(info.error) && !info.busy;
    const failed = info.error && !info.busy;
    const status = info.busy ? t('more.sync.busy')
      : info.error ? t('more.sync.failed')
        : info.syncedAt ? t('more.sync.synced', { when: ago(info.syncedAt) }) : t('more.sync.connected');
    // h() пропускает пустые значения, а replaceChildren написал бы «null» текстом
    box.replaceChildren(...[
      title(),
      h('div.sync-state' + (failed ? '.err' : ''), failed ? null : icon('check', 18), ' ', status),
      failed
        ? h('p.small.warn-text', syncErrorText(info.error))
        : h('p.small.muted', t('more.sync.on.text')),
      h('div.btn-row.wrap',
        h('button.btn' + (badToken ? '.ghost' : '.primary'), { type: 'button', disabled: info.busy, onclick: () => syncNow({ manual: true }) }, t('more.sync.now')),
        h('button.btn.ghost', { type: 'button', onclick: copyToken }, t('more.sync.copyToken')),
        h('button.btn.ghost', { type: 'button', onclick: turnOff }, t('more.sync.off'))),
      badToken ? h('button.btn.primary', { type: 'button', onclick: () => { replacing = true; draw(); } }, t('more.sync.newToken')) : null,
      info.error === 'bad-remote' && !info.busy ? h('button.btn.ghost', { type: 'button', onclick: overwrite }, t('more.sync.overwrite')) : null,
      info.url ? h('a.link', { href: info.url, target: '_blank', rel: 'noopener' }, t('more.sync.history')) : null,
    ].filter(Boolean));
  }

  function drawOff() {
    const input = h('input.answer.token-input', {
      type: 'password',
      placeholder: t('more.sync.token.placeholder'),
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': t('more.sync.token'),
      onkeydown: (e) => { if (e.key === 'Enter') go(); },
    });
    const btn = h('button.btn.primary', { type: 'button', onclick: go }, t('more.sync.connect'));
    const cancel = replacing ? h('button.btn.ghost', { type: 'button', onclick: () => { replacing = false; draw(); } }, t('common.cancel')) : null;
    const err = h('p.small.warn-text', { hidden: true });
    box.replaceChildren(
      title(),
      h('p.small.muted', t(replacing ? 'more.sync.replace.text' : 'more.sync.off.text')),
      h('details.sync-how',
        h('summary', t('more.sync.how')),
        h('ol.small',
          h('li', tn('more.sync.how.1', { link: (c) => h('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener' }, c) })),
          h('li', t('more.sync.how.2')),
          h('li', t('more.sync.how.3')))),
      input,
      err,
      h('div.btn-row', cancel, btn),
      h('p.small.muted', t('more.sync.token.note')));

    async function go() {
      const token = input.value.trim();
      if (connecting) return;
      if (!token) {
        input.focus();
        return;
      }
      connecting = true;
      btn.disabled = true;
      btn.textContent = t('more.sync.connecting');
      err.hidden = true;
      try {
        const out = await connect(token);
        connecting = false;
        replacing = false;
        if (out.adopted) return; // прогресс взят из облака — страница перезагрузится
        toast(t(out.created ? 'more.sync.connected.created' : 'more.sync.connected.merged'), { ms: 5000 });
        draw();
      } catch (e) {
        connecting = false;
        btn.disabled = false;
        btn.textContent = t('more.sync.connect');
        err.hidden = false;
        err.textContent = e.code === 'auth' ? t('more.sync.badToken') : syncErrorText(e.code);
      }
    }
  }

  async function copyToken() {
    const token = syncToken();
    try {
      await navigator.clipboard.writeText(token);
      toast(t('more.sync.copied'), { ms: 5000 });
    } catch {
      const field = h('input.answer.token-input', { type: 'text', readonly: true, value: token, 'aria-label': t('more.sync.token'), onfocus: (e) => e.target.select() });
      dialog({ title: t('more.sync.copy.title'), text: t('more.sync.copy.text'), content: field, buttons: [{ label: t('common.done'), value: true, primary: true }] });
    }
  }

  async function turnOff() {
    if (!(await confirmDialog(t('more.sync.off.confirm'), t('more.sync.off.confirm.text'), t('more.sync.off')))) return;
    disconnect();
    draw();
  }

  async function overwrite() {
    if (!(await confirmDialog(t('more.sync.overwrite.confirm'), t('more.sync.overwrite.confirm.text'), t('more.sync.overwrite.ok'), true))) return;
    overwriteRemote();
  }

  draw();
  return box;
}

// ---------- данные ----------
function dataSection() {
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: onFile });
  const last = state.lastExport ? fmtDate(state.lastExport) : t('more.data.never');
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  // Журнал ответов: сколько записей и с какого дня
  const journal = h('p.small.muted', { hidden: true });
  logInfo().then(({ count, first }) => {
    if (!count) return;
    journal.hidden = false;
    journal.textContent = t('more.data.journal', {
      records: t('count.records', { n: count }),
      date: fmtDate(first, { day: 'numeric', month: 'long', year: 'numeric' }),
    });
  }).catch(() => {});
  const list = h('div.backups', h('div.small.muted', t('common.loading')));
  const box = h('details.backups-box', { ontoggle: () => { if (box.open) drawBackups(list); } },
    h('summary', t('more.backups.title')), list);
  return h('section.card',
    h('div.card-title', t('more.data.title')),
    h('p.small.muted', t('more.data.text', { last })),
    journal,
    ios && !installed && !isNative() ? h('p.small.warn-text', t('more.data.ios')) : null,
    h('div.btn-row.wrap',
      h('button.btn.primary', { type: 'button', onclick: doExport }, icon('download', 18), ' ' + t('more.data.export')),
      h('button.btn.ghost', { type: 'button', onclick: () => fileIn.click() }, icon('upload', 18), ' ' + t('more.data.import')),
      fileIn),
    box);

  async function onFile(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let data;
    try {
      data = parseImport(await f.text());
    } catch (err) {
      toast(importErrorText(err), { ms: 5000 });
      return;
    }
    const n = Object.keys(data.cards).length;
    const mode = await dialog({
      title: t('more.import.title'),
      text: t(syncInfo().connected ? 'more.import.text.sync' : 'more.import.text', {
        cards: t('count.cards', { n }),
        verbs: t('count.verbs', { n: Object.keys(data.verbs).length }),
      }),
      buttons: [
        { label: t('common.cancel'), value: null },
        { label: t('more.import.replace'), value: 'replace', danger: true },
        { label: t('more.import.merge'), value: 'merge', primary: true },
      ],
    });
    if (!mode) return;
    await snapshot('safety', 'import');
    importData(data, mode);
    await importLog(data);
    if (mode === 'replace') markReplaced();
    toast(t('more.import.done'));
    setTimeout(() => location.reload(), 600);
  }
}

const fmtWhen = (ts) => fmtDateTime(ts, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// Ошибка импорта: у ошибок разбора файла есть код (parseImport в store.js), у остальных — только сообщение браузера
const IMPORT_ERRORS = { 'not-json': 'more.import.error.not-json', 'not-progress': 'more.import.error.not-progress' };
const importErrorText = (e) => (IMPORT_ERRORS[e?.code] ? t(IMPORT_ERRORS[e.code]) : e?.message ?? '');

// Подпись копии: label — код повода (snapshot в store.js), у копий до версии 1.7 — готовый русский текст
const SNAP_LABELS = {
  restore: 'more.backups.label.restore',
  update: 'more.backups.label.update',
  import: 'more.backups.label.import',
  reset: 'more.backups.label.reset',
  'first-sync': 'more.backups.label.first-sync',
  'cloud-replace': 'more.backups.label.cloud-replace',
};
const snapLabel = (snap) => {
  if (!snap.label) return t('more.backups.label.day');
  return SNAP_LABELS[snap.label] ? t(SNAP_LABELS[snap.label], { version: snap.by || '' }) : snap.label;
};

async function drawBackups(list) {
  let snaps;
  try {
    snaps = await listSnapshots();
  } catch {
    list.replaceChildren(h('p.small.muted', t('more.backups.unavailable')));
    return;
  }
  if (!snaps.length) {
    list.replaceChildren(h('p.small.muted', t('more.backups.empty')));
    return;
  }
  list.replaceChildren(
    ...snaps.map((snap) => h('div.bk-row',
      h('div',
        h('div', fmtWhen(snap.at)),
        h('small.muted', `${snapLabel(snap)} · ${t('count.cards', { n: snap.cards })}`)),
      h('button.btn.ghost.sm', {
        type: 'button',
        onclick: async () => {
          const text = t(syncInfo().connected ? 'more.backups.restore.text.sync' : 'more.backups.restore.text', { date: fmtWhen(snap.at), cards: t('count.cards', { n: snap.cards }) });
          if (!(await confirmDialog(t('more.backups.restore.confirm'), text, t('more.backups.restore')))) return;
          try {
            await restoreSnapshot(snap);
            markReplaced();
          } catch (e) {
            toast(t('more.backups.restore.failed', { error: importErrorText(e) }), { ms: 5000 });
            return;
          }
          toast(t('more.backups.restore.done'));
          setTimeout(() => location.reload(), 600);
        },
      }, t('more.backups.restore')))),
    h('p.small.muted', t('more.backups.note')));
}

async function doExport() {
  const json = await exportFile();
  const name = `verbos-progress-${dayKey()}.json`;
  // Магазинная сборка: файл во временной папке приложения и системное меню «Поделиться» (js/native/share.js)
  if (isNative()) {
    try {
      const { shareFile } = await import('../native/share.js');
      if (await shareFile(name, json, t('more.export.share'))) {
        markExported();
        toast(t('more.export.done'));
      }
    } catch (e) {
      console.warn('Export failed', e);
      toast(e?.message || String(e), { ms: 5000 });
    }
    return;
  }
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ files: [file], title: t('more.export.share') });
      markExported();
      toast(t('more.export.done'));
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  markExported();
  toast(t('more.export.saved', { name }));
}

// ---------- настройки ----------
function settingsSection() {
  const s = state.settings;
  const set = (k, v) => {
    s[k] = v;
    save();
  };

  const stepper = (k, label, min, max, step = 1, hint = '') => {
    const val = h('b.st-val', String(s[k]));
    const ch = (d) => {
      s[k] = Math.min(max, Math.max(min, s[k] + d));
      val.textContent = String(s[k]);
      save();
    };
    return h('div.set-row', h('div', h('div', label), hint ? h('small.muted', hint) : null),
      h('div.stepper', h('button', { type: 'button', 'aria-label': t('more.settings.less'), onclick: () => ch(-step) }, '−'), val, h('button', { type: 'button', 'aria-label': t('more.settings.more'), onclick: () => ch(step) }, '+')));
  };
  const toggle = (get, put, label, hint = '', disabled = false) => h('label.set-row' + (disabled ? '.disabled' : ''),
    h('div', h('div', label), hint ? h('small.muted', hint) : null),
    h('input.switch', { type: 'checkbox', checked: get(), disabled, onchange: (e) => { put(e.target.checked); save(); } }));
  const select = (k, label, opts, onchange, hint) => h('div.set-row', h('div', label, hint ? h('small.muted', hint) : null),
    h('select.select.sm', {
      onchange: (e) => {
        const prev = s[k];
        const v = typeof s[k] === 'number' ? Number(e.target.value) : e.target.value;
        set(k, v);
        if (onchange) onchange(v, prev, e.target);
      },
    }, opts.map(([v, l]) => h('option', { value: v, selected: String(s[k]) === String(v) }, l))));

  const voiceSel = h('select.select.sm', { onchange: (e) => { set('voiceURI', e.target.value); say('Hola, ¿qué tal?'); } });
  const fillVoices = () => {
    const vs = spanishVoices();
    voiceSel.replaceChildren(h('option', { value: '' }, t('more.settings.voice.auto')), ...vs.map((v) => h('option', { value: v.voiceURI, selected: s.voiceURI === v.voiceURI }, `${v.name} (${v.lang})`)));
  };
  fillVoices();
  onVoices(fillVoices);

  const rate = h('input.range', {
    type: 'range', min: '0.5', max: '1.2', step: '0.05', value: String(s.ttsRate),
    onchange: (e) => { set('ttsRate', Number(e.target.value)); say('Estoy aprendiendo español'); },
  });

  const EXL = [['choice', 'more.settings.ex.choice'], ['type', 'more.settings.ex.type'], ['context', 'more.settings.ex.context'], ['cloze', 'more.settings.ex.cloze'], ['build', 'more.settings.ex.build'], ['translate', 'more.settings.ex.translate'], ['listen', 'more.settings.ex.listen'], ['speak', 'more.settings.ex.speak'], ['analyze', 'more.settings.ex.analyze']];

  return h('section',
    h('h2', t('more.settings.title')),
    h('section.card',
      h('div.card-title', t('more.settings.pace')),
      stepper('newVerbsPerDay', t('more.settings.newVerbs'), 0, 30, 1, t('more.settings.newVerbs.hint')),
      stepper('newCardsPerDay', t('more.settings.newCards'), 0, 80, 5, t('more.settings.newCards.hint')),
      stepper('sessionSize', t('more.settings.sessionSize'), 5, 60, 5),
      stepper('dailyGoal', t('more.settings.dailyGoal'), 10, 200, 10),
      select('retention', t('more.settings.retention'), [[0.8, '80%'], [0.85, '85%'], [0.9, '90% ★'], [0.95, '95%']], null, t('more.settings.retention.hint'))),
    // Только в магазинной сборке (в браузере — null)
    remindersSection(),
    h('section.card',
      h('div.card-title', t('more.settings.exercises')),
      EXL.map(([k, l]) => toggle(() => s.ex[k] !== false, (v) => { s.ex[k] = v; }, t(l), '', (k === 'speak' && !canRecognize()) || (k === 'listen' && !canSpeak()))),
      toggle(() => s.vosotros, (v) => { s.vosotros = v; }, t('more.settings.vosotros'), t('more.settings.vosotros.hint')),
      select('accentMode', t('more.settings.accents'), [['lenient', t('more.settings.accents.lenient')], ['strict', t('more.settings.accents.strict')]], null, t('more.settings.accents.hint')),
      toggle(() => s.autoAdvance, (v) => { s.autoAdvance = v; }, t('more.settings.autoAdvance')),
      canHaptic() ? toggle(() => s.haptics, (v) => { s.haptics = v; }, t('more.settings.haptics')) : null),
    h('section.card',
      h('div.card-title', t('more.settings.sound')),
      canSpeak() ? [
        toggle(() => s.autoplay, (v) => { s.autoplay = v; }, t('more.settings.autoplay')),
        toggle(() => s.pronounAudio, (v) => { s.pronounAudio = v; }, t('more.settings.pronoun'), t('more.settings.pronoun.hint')),
        h('div.set-row', h('div', t('more.settings.voice')), voiceSel),
        h('div.set-row', h('div', t('more.settings.rate')), rate),
        spanishVoices().length ? null : h('p.small.muted', t('more.settings.noVoices')),
      ] : h('p.small.muted', t('more.settings.noTts')),
      canRecognize()
        ? select('recogLang', t('more.settings.recog'), [['es-ES', t('more.settings.recog.es-ES')], ['es-MX', t('more.settings.recog.es-MX')], ['es-US', t('more.settings.recog.es-US')], ['es-AR', t('more.settings.recog.es-AR')]])
        : h('p.small.muted', t('more.settings.noRecog'))),
    h('section.card',
      h('div.card-title', t('more.settings.look')),
      select('lang', t('more.settings.language'), localeCodes().map((c) => [c, LOCALES[c].name]), (v, prev, el) => setLang(v).catch(() => {
        // Без сети файлов нового языка может не быть: остаётся прежний
        set('lang', prev);
        el.value = getLang();
        toast(t('more.settings.language.error'));
      })),
      select('theme', t('more.settings.theme'), [['auto', t('more.settings.theme.auto')], ['light', t('more.settings.theme.light')], ['dark', t('more.settings.theme.dark')]], applyTheme)),
    h('section.card',
      h('div.card-title', t('more.settings.reset')),
      h('div.btn-row.wrap',
        h('button.btn.ghost', {
          type: 'button',
          onclick: async () => {
            if (await confirmDialog(t('more.settings.reset.confirm'), t('more.settings.reset.confirm.text'), t('more.settings.reset.ok'))) {
              // Язык интерфейса остаётся тем, который выбран на устройстве
              state.settings = { ...structuredClone(DEFAULT_SETTINGS), lang: s.lang };
              save(true);
              location.reload();
            }
          },
        }, t('more.settings.reset.settings')),
        h('button.btn.danger', {
          type: 'button',
          onclick: async () => {
            const deleteText = !syncInfo().connected ? 'more.settings.delete.confirm.text'
              : cloudKind() ? 'more.settings.delete.confirm.text.icloud' : 'more.settings.delete.confirm.text.sync';
            if (!(await confirmDialog(t('more.settings.delete.confirm'), t(deleteText), t('more.settings.delete.ok'), true))) return;
            if (!(await confirmDialog(t('more.settings.delete.confirm2'), t('more.settings.delete.confirm2.text'), t('more.settings.delete.confirm2.ok'), true))) return;
            await snapshot('safety', 'reset');
            resetSync();
            resetAll();
            await logClear().catch(() => {});
            location.hash = '#/';
            location.reload();
          },
        }, t('more.settings.delete')))));
}

// ---------- о методике ----------
function aboutSection() {
  const items = [
    ['more.about.fsrs', 'more.about.fsrs.text'],
    ['more.about.recall', 'more.about.recall.text'],
    ['more.about.interleaving', 'more.about.interleaving.text'],
    ['more.about.context', 'more.about.context.text'],
    ['more.about.modes', 'more.about.modes.text'],
    ['more.about.irregular', 'more.about.irregular.text'],
    ['more.about.frequency', 'more.about.frequency.text'],
    ['more.about.leeches', 'more.about.leeches.text'],
  ];
  return h('section.card.about',
    h('div.card-title', t('more.about.title')),
    items.map(([title, text]) => h('details', h('summary', t(title)), h('p.small', t(text)))),
    h('p.small.muted', t('more.about.footer', { version: APP_VERSION })),
    h('p.small.muted', t('more.about.avatars')),
    h('p.small.muted.legal', LEGAL_LINKS.map(([key, url], i) => [
      i ? ' · ' : null,
      h('a', { href: url, target: '_blank', rel: 'noopener' }, t(key)),
    ])));
}

// Правовые документы и поддержка — на сайте студии
const LEGAL_BASE = 'https://relaxgames.studio/verbos/';
const LEGAL_LINKS = [
  ['more.about.privacy', `${LEGAL_BASE}privacy-policy`],
  ['more.about.terms', `${LEGAL_BASE}terms-of-service`],
  ['more.about.support', `${LEGAL_BASE}support`],
];

