// «Ещё»: статистика, настройки, экспорт/импорт, о методике.
import { h, icon, pl, toast, dialog, confirmDialog } from './dom.js';
import { bar, say, exName } from './common.js';
import { logRange, logInfo, logClear, summarize } from '../log.js';
import { BY_INF } from '../engine/conjugate.js';
import { TENSES } from '../data/tenses.js';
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
  syncInfo, onSyncStatus, syncNow, connect, disconnect, markReplaced, overwriteRemote, syncToken, syncErrorText, TOKEN_URL,
} from '../sync.js';

export function renderMore(root) {
  root.append(h('div.page',
    h('h1', 'Ещё'),
    profileSection(),
    statsSection(),
    syncSection(),
    dataSection(),
    settingsSection(),
    aboutSection()));
}

// ---------- профиль ----------
function profileSection() {
  const p = state.profile;
  const avBtn = h('button.av-btn', { type: 'button', 'aria-label': 'Выбрать аватар', onclick: choose });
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
    placeholder: 'Как вас зовут?',
    maxlength: '30',
    autocomplete: 'given-name',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    'aria-label': 'Имя',
    oninput: (e) => {
      p.name = e.target.value.trim().slice(0, 30);
      p.at = Date.now();
      save();
    },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
  });
  return h('section.card.profile',
    h('div.profile-row', avBtn, h('div.profile-name', h('small.muted', 'Имя'), name)),
    h('p.small.muted', 'Нажмите на аватар, чтобы выбрать другой. Имя — для приветствия на главном экране.'));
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
  const days = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const fcBars = h('div.fc', fc.map((n, i) => {
    const dd = new Date();
    dd.setDate(dd.getDate() + i);
    return h('div.fc-col', { title: `${n}` },
      h('small', n ? String(n) : ''),
      h('div.fc-bar', { style: { height: Math.round((n / maxF) * 70) + 'px' } }),
      h('small.muted', i === 0 ? 'сег' : days[dd.getDay()]));
  }));

  const mastery = tenseMastery();
  const tm = TENSES.filter((t) => state.unlocked.includes(t.id) || mastery[t.id].started).map((t) => {
    const m = mastery[t.id];
    return h('div.prog-row', h('span.pr-label', t.es), bar(m.total ? m.mastered / m.total : 0, 'ok'), h('small.muted', `${m.mastered}/${m.total}`));
  });

  const hard = hardestVerbs(10);

  return h('section',
    h('h2', 'Статистика'),
    h('div.stats-grid',
      stat(sk.days, 'дней подряд', 'flame'),
      stat(c.introduced, 'глаголов в изучении'),
      stat(c.known, 'выучено (≥ 21 дня)'),
      stat(acc + '%', 'точность за 30 дней'),
      stat(total, 'всего ответов'),
      stat(Math.round(ms30 / 60000), 'минут за 30 дней')),
    h('section.card', h('div.card-title', 'Активность'), heatmap()),
    h('section.card', h('div.card-title', 'Прогноз повторений на 14 дней'), fcBars),
    tm.length ? h('section.card', h('div.card-title', 'Освоение времён'), tm) : null,
    logStatsSection(),
    hard.length ? h('section.card', h('div.card-title', 'Самые трудные глаголы'),
      h('div.chips', hard.map((inf) => h('a.chip', { href: '#/verb/' + encodeURIComponent(inf) }, h('b', inf), h('small', ' ' + BY_INF[inf].ru.split(/[;,]/)[0]))))) : null);
}

// Точность по журналу ответов: загружается отдельно, журнал лежит в IndexedDB
function logStatsSection() {
  const DAYS = 30;
  const body = h('div', h('p.small.muted', 'Загрузка…'));
  const row = (label, c) => h('div.prog-row.acc-row',
    h('span.pr-label', label),
    bar(c.ok / c.n, c.ok / c.n >= 0.85 ? 'ok' : ''),
    h('small.muted', `${Math.round((c.ok / c.n) * 100)}% · ${c.n}`));
  logRange(Date.now() - DAYS * 86400000).then((rows) => {
    const sum = summarize(rows.filter((r) => r.ex !== 'known'), (id) => (id.startsWith('m:') ? 'm' : id.split(':')[2]));
    if (!sum.all.n) {
      body.replaceChildren(h('p.small.muted', 'Журнал ответов пока пуст. Он пополняется с каждым ответом и покажет, какие времена и упражнения даются труднее.'));
      return;
    }
    const target = Math.round(state.settings.retention * 100);
    const ret = sum.retention;
    const tenses = [['m', 'Значение глагола'], ...TENSES.map((t) => [t.id, t.es])].filter(([id]) => sum.tenses[id]);
    // Одно название может объединять несколько упражнений («Значение: выбор»)
    const byName = new Map();
    for (const [ex, c] of Object.entries(sum.exercises)) {
      const cur = byName.get(exName(ex)) || { n: 0, ok: 0 };
      byName.set(exName(ex), { n: cur.n + c.n, ok: cur.ok + c.ok });
    }
    body.replaceChildren(...[
      ret.n >= 10
        ? h('p', 'На плановых повторениях вы вспомнили ', h('b', Math.round((ret.ok / ret.n) * 100) + '%'), ` при цели ${target}% (${pl(ret.n, 'ответ', 'ответа', 'ответов')}).`)
        : h('p.small.muted', `Плановых повторений пока мало, чтобы сравнить с целью ${target}%.`),
      h('div.learn-sub', 'По временам'),
      ...tenses.map(([id, label]) => row(label, sum.tenses[id])),
      byName.size ? h('div.learn-sub', 'По упражнениям') : null,
      ...[...byName].sort((a, b) => b[1].n - a[1].n).map(([label, c]) => row(label, c)),
      h('p.small.muted', 'Доля верных ответов и число ответов. Повтор после ошибки в том же занятии не считается.'),
    ].filter(Boolean));
  }).catch(() => body.replaceChildren(h('p.small.muted', 'Журнал ответов недоступен в этом браузере.')));
  return h('section.card', h('div.card-title', `Точность за ${DAYS} дней`), body);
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
  if (m < 1) return 'только что';
  if (m < 60) return `${pl(m, 'минуту', 'минуты', 'минут')} назад`;
  return fmtWhen(ts);
}

function syncSection() {
  const box = h('section.card.sync-card');
  const title = () => h('div.card-title', icon('refresh', 18), ' Синхронизация между устройствами');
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
    const status = info.busy ? 'Синхронизация…'
      : info.error ? 'Не синхронизировано'
        : info.syncedAt ? `Синхронизировано ${ago(info.syncedAt)}` : 'Подключено';
    // h() пропускает пустые значения, а replaceChildren написал бы «null» текстом
    box.replaceChildren(...[
      title(),
      h('div.sync-state' + (failed ? '.err' : ''), failed ? null : icon('check', 18), ' ', status),
      failed
        ? h('p.small.warn-text', syncErrorText(info.error))
        : h('p.small.muted', 'Ответы сами отправляются в ваш закрытый Gist на GitHub и объединяются с другими устройствами. Настройки у каждого устройства свои.'),
      h('div.btn-row.wrap',
        h('button.btn' + (badToken ? '.ghost' : '.primary'), { type: 'button', disabled: info.busy, onclick: () => syncNow({ manual: true }) }, 'Синхронизировать'),
        h('button.btn.ghost', { type: 'button', onclick: copyToken }, 'Скопировать токен'),
        h('button.btn.ghost', { type: 'button', onclick: turnOff }, 'Отключить')),
      badToken ? h('button.btn.primary', { type: 'button', onclick: () => { replacing = true; draw(); } }, 'Ввести новый токен') : null,
      info.error === 'bad-remote' && !info.busy ? h('button.btn.ghost', { type: 'button', onclick: overwrite }, 'Перезаписать копию в облаке') : null,
      info.url ? h('a.link', { href: info.url, target: '_blank', rel: 'noopener' }, 'Копия и история версий на GitHub →') : null,
    ].filter(Boolean));
  }

  function drawOff() {
    const input = h('input.answer.token-input', {
      type: 'password',
      placeholder: 'Токен GitHub (ghp_…)',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-label': 'Токен GitHub',
      onkeydown: (e) => { if (e.key === 'Enter') go(); },
    });
    const btn = h('button.btn.primary', { type: 'button', onclick: go }, 'Подключить');
    const cancel = replacing ? h('button.btn.ghost', { type: 'button', onclick: () => { replacing = false; draw(); } }, 'Отмена') : null;
    const err = h('p.small.warn-text', { hidden: true });
    box.replaceChildren(
      title(),
      h('p.small.muted', replacing ? 'Создайте новый токен и вставьте его сюда. Прогресс и копия в облаке останутся на месте.' : 'Прогресс будет сам сохраняться в ваш закрытый Gist на GitHub и объединяться между телефоном и компьютером. Это ещё и резервная копия вне устройства, с историей версий.'),
      h('details.sync-how',
        h('summary', 'Как подключить'),
        h('ol.small',
          h('li', 'Откройте ', h('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener' }, 'создание токена на GitHub'), ': право ', h('b', 'gist'), ' уже отмечено, другие не нужны.'),
          h('li', 'В поле Expiration выберите No expiration, нажмите Generate token и скопируйте токен.'),
          h('li', 'Вставьте его сюда. На втором устройстве вставьте тот же токен — прогресс объединится.'))),
      input,
      err,
      h('div.btn-row', cancel, btn),
      h('p.small.muted', 'Токен хранится только на этом устройстве и не попадает в файл экспорта. Он даёт доступ только к вашим Gist.'));

    async function go() {
      const token = input.value.trim();
      if (connecting) return;
      if (!token) {
        input.focus();
        return;
      }
      connecting = true;
      btn.disabled = true;
      btn.textContent = 'Подключение…';
      err.hidden = true;
      try {
        const out = await connect(token);
        connecting = false;
        replacing = false;
        if (out.adopted) return; // прогресс взят из облака — страница перезагрузится
        toast(out.created ? 'Синхронизация подключена: копия в облаке создана.' : 'Синхронизация подключена: прогресс объединён с копией из облака.', { ms: 5000 });
        draw();
      } catch (e) {
        connecting = false;
        btn.disabled = false;
        btn.textContent = 'Подключить';
        err.hidden = false;
        err.textContent = e.code === 'auth' ? 'GitHub не принял токен. Проверьте, что он скопирован целиком и не отозван.' : syncErrorText(e.code);
      }
    }
  }

  async function copyToken() {
    const token = syncToken();
    try {
      await navigator.clipboard.writeText(token);
      toast('Токен скопирован. Вставьте его на другом устройстве: «Ещё» → «Синхронизация».', { ms: 5000 });
    } catch {
      const field = h('input.answer.token-input', { type: 'text', readonly: true, value: token, 'aria-label': 'Токен GitHub', onfocus: (e) => e.target.select() });
      dialog({ title: 'Токен', text: 'Скопируйте и вставьте на другом устройстве: «Ещё» → «Синхронизация».', content: field, buttons: [{ label: 'Готово', value: true, primary: true }] });
    }
  }

  async function turnOff() {
    if (!(await confirmDialog('Отключить синхронизацию?', 'Прогресс на этом устройстве и копия в облаке останутся. Новые ответы перестанут отправляться.', 'Отключить'))) return;
    disconnect();
    draw();
  }

  async function overwrite() {
    if (!(await confirmDialog('Перезаписать копию в облаке?', 'Копия в облаке будет заменена прогрессом этого устройства. Прежние версии останутся в истории Gist на GitHub.', 'Перезаписать', true))) return;
    overwriteRemote();
  }

  draw();
  return box;
}

// ---------- данные ----------
function dataSection() {
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: onFile });
  const last = state.lastExport ? new Date(state.lastExport).toLocaleDateString('ru-RU') : 'ещё не делали';
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  // Журнал ответов: сколько записей и с какого дня
  const journal = h('p.small.muted', { hidden: true });
  logInfo().then(({ count, first }) => {
    if (!count) return;
    journal.hidden = false;
    // Дата по-русски кончается на «г.» — она и завершает предложение
    journal.textContent = `В журнале ответов ${pl(count, 'запись', 'записи', 'записей')}, первая от ${new Date(first).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })} Журнал входит в экспорт и синхронизацию.`;
  }).catch(() => {});
  const list = h('div.backups', h('div.small.muted', 'Загрузка…'));
  const box = h('details.backups-box', { ontoggle: () => { if (box.open) drawBackups(list); } },
    h('summary', 'Резервные копии на устройстве'), list);
  return h('section.card',
    h('div.card-title', 'Прогресс и резервные копии'),
    h('p.small.muted', 'Прогресс хранится на этом устройстве и сохраняется при обновлениях приложения. ',
      'Каждый день и перед каждым обновлением делается резервная копия. ',
      `Для переноса на другое устройство — синхронизация или экспорт в файл. Последний экспорт: ${last}.`),
    journal,
    ios && !installed ? h('p.small.warn-text', 'На iPhone установите приложение на экран «Домой» (Поделиться → «На экран Домой»): Safari может стереть данные сайта, если не открывать его неделю, а у установленного приложения такого ограничения нет. Если прогресс в приложение не перенёсся, сделайте экспорт здесь и импорт в приложении.') : null,
    h('div.btn-row.wrap',
      h('button.btn.primary', { type: 'button', onclick: doExport }, icon('download', 18), ' Экспорт'),
      h('button.btn.ghost', { type: 'button', onclick: () => fileIn.click() }, icon('upload', 18), ' Импорт'),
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
      toast(err.message, { ms: 5000 });
      return;
    }
    const n = Object.keys(data.cards).length;
    const mode = await dialog({
      title: 'Импорт прогресса',
      text: `В файле ${pl(n, 'карточка', 'карточки', 'карточек')} и ${pl(Object.keys(data.verbs).length, 'глагол', 'глагола', 'глаголов')}. Как импортировать?`
        + (syncInfo().connected ? ' «Заменить всё» заменит и копию в облаке, и прогресс на других устройствах.' : ''),
      buttons: [
        { label: 'Отмена', value: null },
        { label: 'Заменить всё', value: 'replace', danger: true },
        { label: 'Объединить', value: 'merge', primary: true },
      ],
    });
    if (!mode) return;
    await snapshot('safety', 'Перед импортом');
    importData(data, mode);
    await importLog(data);
    if (mode === 'replace') markReplaced();
    toast('Прогресс импортирован.');
    setTimeout(() => location.reload(), 600);
  }
}

const fmtWhen = (ts) => new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

async function drawBackups(list) {
  let snaps;
  try {
    snaps = await listSnapshots();
  } catch {
    list.replaceChildren(h('p.small.muted', 'Резервные копии недоступны в этом браузере (например, в режиме инкогнито). Делайте экспорт в файл.'));
    return;
  }
  if (!snaps.length) {
    list.replaceChildren(h('p.small.muted', 'Копий пока нет — они появятся после первых занятий.'));
    return;
  }
  list.replaceChildren(
    ...snaps.map((snap) => h('div.bk-row',
      h('div',
        h('div', fmtWhen(snap.at)),
        h('small.muted', `${snap.label || 'Копия за день'} · ${pl(snap.cards, 'карточка', 'карточки', 'карточек')}`)),
      h('button.btn.ghost.sm', {
        type: 'button',
        onclick: async () => {
          if (!(await confirmDialog('Восстановить копию?', `Прогресс будет заменён копией от ${fmtWhen(snap.at)} (${pl(snap.cards, 'карточка', 'карточки', 'карточек')}). Текущий прогресс тоже сохранится в резервных копиях.${syncInfo().connected ? ' Копия в облаке и прогресс на других устройствах тоже будут заменены.' : ''}`, 'Восстановить'))) return;
          try {
            await restoreSnapshot(snap);
            markReplaced();
          } catch (e) {
            toast('Не удалось восстановить: ' + e.message, { ms: 5000 });
            return;
          }
          toast('Прогресс восстановлен.');
          setTimeout(() => location.reload(), 600);
        },
      }, 'Восстановить'))),
    h('p.small.muted', 'Хранятся копии за 7 последних дней и 8 последних копий перед обновлениями, импортом и сбросом.'));
}

async function doExport() {
  const json = await exportFile();
  const name = `verbos-progress-${dayKey()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ files: [file], title: 'Прогресс Verbos' });
      markExported();
      toast('Готово.');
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
  toast('Файл сохранён: ' + name);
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
      h('div.stepper', h('button', { type: 'button', 'aria-label': 'Меньше', onclick: () => ch(-step) }, '−'), val, h('button', { type: 'button', 'aria-label': 'Больше', onclick: () => ch(step) }, '+')));
  };
  const toggle = (get, put, label, hint = '', disabled = false) => h('label.set-row' + (disabled ? '.disabled' : ''),
    h('div', h('div', label), hint ? h('small.muted', hint) : null),
    h('input.switch', { type: 'checkbox', checked: get(), disabled, onchange: (e) => { put(e.target.checked); save(); } }));
  const select = (k, label, opts, onchange, hint) => h('div.set-row', h('div', label, hint ? h('small.muted', hint) : null),
    h('select.select.sm', {
      onchange: (e) => {
        const v = typeof s[k] === 'number' ? Number(e.target.value) : e.target.value;
        set(k, v);
        if (onchange) onchange(v);
      },
    }, opts.map(([v, l]) => h('option', { value: v, selected: String(s[k]) === String(v) }, l))));

  const voiceSel = h('select.select.sm', { onchange: (e) => { set('voiceURI', e.target.value); say('Hola, ¿qué tal?'); } });
  const fillVoices = () => {
    const vs = spanishVoices();
    voiceSel.replaceChildren(h('option', { value: '' }, 'Автоматически'), ...vs.map((v) => h('option', { value: v.voiceURI, selected: s.voiceURI === v.voiceURI }, `${v.name} (${v.lang})`)));
  };
  fillVoices();
  onVoices(fillVoices);

  const rate = h('input.range', {
    type: 'range', min: '0.5', max: '1.2', step: '0.05', value: String(s.ttsRate),
    onchange: (e) => { set('ttsRate', Number(e.target.value)); say('Estoy aprendiendo español'); },
  });

  const EXL = [['choice', 'Выбор из вариантов'], ['type', 'Ввод формы'], ['context', 'Контекстные фразы'], ['cloze', 'Примеры с пропуском'], ['build', 'Сборка фразы из слов'], ['translate', 'Перевод фразы целиком'], ['listen', 'Диктант и аудирование'], ['speak', 'Речь (микрофон)'], ['analyze', 'Узнать время и лицо']];

  return h('section',
    h('h2', 'Настройки'),
    h('section.card',
      h('div.card-title', 'Темп обучения'),
      stepper('newVerbsPerDay', 'Новых глаголов в день', 0, 30, 1, 'Новые слова в словаре'),
      stepper('newCardsPerDay', 'Новых карточек в день', 0, 80, 5, 'Включая новые времена для знакомых глаголов'),
      stepper('sessionSize', 'Карточек в одном занятии', 5, 60, 5),
      stepper('dailyGoal', 'Цель на день (ответов)', 10, 200, 10),
      select('retention', 'Целевая вероятность вспомнить', [[0.8, '80%'], [0.85, '85%'], [0.9, '90% ★'], [0.95, '95%']], null, 'Выше — надёжнее, но больше повторений. 90% — оптимум')),
    h('section.card',
      h('div.card-title', 'Упражнения'),
      EXL.map(([k, l]) => toggle(() => s.ex[k] !== false, (v) => { s.ex[k] = v; }, l, '', (k === 'speak' && !canRecognize()) || (k === 'listen' && !canSpeak()))),
      toggle(() => s.vosotros, (v) => { s.vosotros = v; }, 'Спрашивать vosotros', 'Выключите, если учите латиноамериканский вариант'),
      select('accentMode', 'Ударения (á, é…)', [['lenient', 'Мягко'], ['strict', 'Строго']], null, 'Мягко: забытое ударение — «почти верно». Строго: ошибка'),
      toggle(() => s.autoAdvance, (v) => { s.autoAdvance = v; }, 'Автопереход после верного ответа')),
    h('section.card',
      h('div.card-title', 'Звук и речь'),
      canSpeak() ? [
        toggle(() => s.autoplay, (v) => { s.autoplay = v; }, 'Озвучивать ответы автоматически'),
        toggle(() => s.pronounAudio, (v) => { s.pronounAudio = v; }, 'Озвучивать с местоимением', '«nosotros hablamos» вместо «hablamos»'),
        h('div.set-row', h('div', 'Голос'), voiceSel),
        h('div.set-row', h('div', 'Скорость речи'), rate),
        spanishVoices().length ? null : h('p.small.muted', 'Испанские голоса не найдены. На iPhone: Настройки → Универсальный доступ → Устный контент → Голоса → Испанский. На Android: настройки синтеза речи Google.'),
      ] : h('p.small.muted', 'Браузер не поддерживает синтез речи.'),
      canRecognize()
        ? select('recogLang', 'Распознавание речи', [['es-ES', 'Испания (es-ES)'], ['es-MX', 'Мексика (es-MX)'], ['es-US', 'США (es-US)'], ['es-AR', 'Аргентина (es-AR)']])
        : h('p.small.muted', 'Этот браузер не умеет распознавать речь. Используйте Chrome (Android/ПК) или Safari (iOS 14.5+).')),
    h('section.card',
      h('div.card-title', 'Оформление'),
      select('theme', 'Тема', [['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']], applyTheme)),
    h('section.card',
      h('div.card-title', 'Сброс'),
      h('div.btn-row.wrap',
        h('button.btn.ghost', {
          type: 'button',
          onclick: async () => {
            if (await confirmDialog('Сбросить настройки?', 'Прогресс останется.', 'Сбросить')) {
              state.settings = structuredClone(DEFAULT_SETTINGS);
              save(true);
              location.reload();
            }
          },
        }, 'Сбросить настройки'),
        h('button.btn.danger', {
          type: 'button',
          onclick: async () => {
            if (!(await confirmDialog('Удалить весь прогресс?', 'Все карточки, история и настройки будут удалены. Вернуть их можно будет только из резервной копии на этом устройстве или из файла экспорта.'
              + (syncInfo().connected ? ' Синхронизация на этом устройстве отключится, копия в облаке останется.' : ''), 'Удалить', true))) return;
            if (!(await confirmDialog('Точно удалить?', 'Начнёте с чистого листа.', 'Да, удалить всё', true))) return;
            await snapshot('safety', 'Перед удалением прогресса');
            disconnect();
            resetAll();
            await logClear().catch(() => {});
            location.hash = '#/';
            location.reload();
          },
        }, 'Удалить прогресс'))));
}

// ---------- о методике ----------
function aboutSection() {
  const items = [
    ['Интервальные повторения (FSRS)', 'Каждая карточка повторяется ровно тогда, когда вы вот-вот её забудете. Алгоритм FSRS моделирует вашу память (стабильность и сложность каждой карточки) и экономит до 30% времени по сравнению с классическими схемами.'],
    ['Активное извлечение', 'Вы не перечитываете таблицы, а вспоминаете и пишете формы сами. Именно усилие при вспоминании закрепляет память (testing effect).'],
    ['Перемешивание (interleaving)', 'Глаголы, времена и лица перемешаны. Мозг учится выбирать нужную форму, а не механически повторять одну модель.'],
    ['Контекст', 'Формы тренируются в предложениях с маркерами времени (ayer, mientras, ojalá…) — так вы учитесь понимать, когда какое время нужно.'],
    ['Мультимодальность', 'Слушаете (озвучка), пишете (ввод), говорите (распознавание речи) и повторяете за диктором (shadowing). Разные каналы — более прочные связи.'],
    ['Замечать неправильности', 'Отличия от правильного спряжения выделены цветом. Ошибки разбираются: не то лицо, не то время, «перерегуляризация», орфография.'],
    ['Частотность', '392 глагола в порядке частотности и полезности — сначала самые нужные. Времена — от простых к сложным (A1 → B2).'],
    ['Трудные карточки', 'Карточка, которую вы забыли 6 раз, помечается как трудная и показывается с таблицей для повторного запоминания.'],
  ];
  return h('section.card.about',
    h('div.card-title', 'Как это работает'),
    items.map(([t, d]) => h('details', h('summary', t), h('p.small', d))),
    h('p.small.muted', `Verbos ${APP_VERSION} · работает без интернета · данные на вашем устройстве; в облако они уходят, только если вы включили синхронизацию`),
    h('p.small.muted', 'Аватары: Noto Emoji Animation © Google, лицензия CC BY 4.0, загружаются с fonts.gstatic.com.'));
}

