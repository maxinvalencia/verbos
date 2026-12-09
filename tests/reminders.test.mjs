// Напоминания магазинной сборки: план (js/native/remind-plan.js), применение через модуль уведомлений
// (js/native/reminders.js, заглушка вместо Capacitor), тексты на всех языках и то, что веб-версия
// модуль уведомлений не загружает.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ROOT, read, scan } from './lib/source.mjs';
import { join, dirname, normalize } from 'node:path';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener ??= () => {};
globalThis.document ??= { visibilityState: 'visible', createElement: (tag) => ({ tag, children: [], append(...a) { this.children.push(...a); } }) };

const P = await import('../js/native/remind-plan.js');
const {
  planReminders, sessionEnds, autoTime, reminderTime, saverTime, fadeKind, dayNumber, atDay, minuteOfDay, isQuiet,
  DAILY, DAILY_SLOTS, SAVERS, GOODBYES, TEMPLATES, ALL_IDS, MAIN_ID, SAVER_ID, GOODBYE_ID, DEFAULT_TIME, HORIZON,
  PHRASE_MAX, ANSWER_MAX,
} = P;
const R = await import('../js/native/reminders.js');

// Время по местным часам: день d (от 1 марта 2027), чч:мм
const at = (d, hh, mm = 0) => new Date(2027, 2, 1 + d, hh, mm).getTime();
const base = (over = {}) => ({
  now: at(0, 7), on: true, saver: true, time: 'auto', auto: null, active: true, goalMet: false,
  streak: { days: 0, todayDone: false }, due: Array(8).fill(12), minutes: 5, words: Array(8).fill(null), ...over,
});
const dayOf = (it, now) => dayNumber(it.at) - dayNumber(now);

test('Время по истории: конец занятий, медиана, четверть часа, 08:00–21:30; без истории — 19:00', () => {
  // Ответы с паузами меньше 15 минут — одно занятие, конец — последний ответ
  const ends = sessionEnds([at(0, 9, 0), at(0, 9, 5), at(0, 9, 12), at(0, 18, 0), at(0, 18, 3)]);
  assert.deepEqual(ends, [at(0, 9, 12), at(0, 18, 3)]);
  assert.equal(autoTime([at(-1, 19, 7), at(-2, 19, 22)], at(0, 7)), null, 'мало занятий');
  assert.equal(reminderTime('auto', null), DEFAULT_TIME);
  // Медиана 19:07 → 19:00, 19:10 → 19:15
  assert.equal(autoTime([at(-3, 18, 0), at(-2, 19, 7), at(-1, 22, 50)], at(0, 7)), 19 * 60);
  assert.equal(autoTime([at(-3, 19, 10), at(-2, 19, 10), at(-1, 7, 0)], at(0, 7)), 19 * 60 + 15);
  // Рано утром и поздно вечером — в пределах 08:00–21:30; после полуночи — это поздний вечер
  assert.equal(autoTime([at(-3, 6, 0), at(-2, 6, 30), at(-1, 7, 0)], at(0, 7)), 8 * 60);
  assert.equal(autoTime([at(-3, 23, 0), at(-2, 0, 40), at(-1, 1, 10)], at(0, 7)), 21 * 60 + 30);
  // Старше 30 дней не считается; берутся последние 14 занятий
  assert.equal(autoTime([at(-40, 9), at(-39, 9), at(-38, 9)], at(0, 7)), null);
  const many = [...Array(20)].map((_, i) => at(-30 + i, i < 6 ? 8 : 20));
  assert.equal(autoTime(many, at(0, 7)), 20 * 60);
  // Заданное время важнее автоматического
  assert.equal(reminderTime('08:30', 20 * 60), 8 * 60 + 30);
  assert.equal(reminderTime('oops', 20 * 60), 20 * 60);
  // План использует автоматическое время
  const plan = planReminders(base({ auto: 20 * 60 + 15 }));
  assert.equal(minuteOfDay(plan[0].at), 20 * 60 + 15);
  assert.equal(minuteOfDay(planReminders(base())[0].at), DEFAULT_TIME);
});

test('Цель на сегодня выполнена — сегодня не напоминаем, завтра напоминаем', () => {
  const now = at(0, 10);
  const open = planReminders(base({ now }));
  assert.equal(open.filter((x) => dayOf(x, now) === 0).length, 1);
  const done = planReminders(base({ now, goalMet: true, streak: { days: 3, todayDone: true } }));
  assert.equal(done.filter((x) => dayOf(x, now) === 0).length, 0);
  assert.deepEqual(done.filter((x) => dayOf(x, now) === 1).map((x) => x.kind), ['daily', 'saver']);
  // Время уже прошло — на сегодня ничего; выключено или нет прогресса — ничего вообще
  assert.equal(planReminders(base({ now: at(0, 19, 30) })).filter((x) => dayOf(x, at(0, 19, 30)) === 0).length, 0);
  assert.deepEqual(planReminders(base({ on: false })), []);
  assert.deepEqual(planReminders(base({ active: false })), []);
});

test('Спасение серии: в день, когда серия от 2 дней прервётся, — сегодня, а если сегодня засчитан — завтра', () => {
  const now = at(0, 10);
  const savers = (o) => planReminders(base({ now, ...o })).filter((x) => x.kind === 'saver');
  // 19:00 → 21:00
  const s = savers({ streak: { days: 4, todayDone: false } });
  assert.equal(s.length, 1);
  assert.equal(s[0].id, SAVER_ID);
  assert.equal(dayOf(s[0], now), 0);
  assert.equal(minuteOfDay(s[0].at), 21 * 60);
  assert.equal(s[0].params.n, 4);
  assert.equal(savers({ streak: { days: 1, todayDone: false } }).length, 0, 'серии нет');
  assert.equal(savers({ streak: { days: 4, todayDone: false }, saver: false }).length, 0, 'выключено');
  // Сегодня засчитан — спасение на завтрашний вечер: его получит и тот, кто завтра приложение не откроет
  const next = savers({ streak: { days: 4, todayDone: true } });
  assert.equal(next.length, 1);
  assert.equal(next[0].id, SAVER_ID);
  assert.equal(dayOf(next[0], now), 1);
  assert.equal(minuteOfDay(next[0].at), 21 * 60);
  assert.equal(next[0].params.n, 4);
  assert.notEqual(next[0].template, s[0].template, 'у завтрашнего дня свой текст');
  // И после того, как сегодняшнее время спасения прошло
  assert.equal(dayOf(planReminders(base({ now: at(0, 23), streak: { days: 4, todayDone: true } })).find((x) => x.kind === 'saver'), at(0, 23)), 1);
  assert.equal(savers({ streak: { days: 1, todayDone: true } }).length, 0, 'первый день — ещё не серия');
  assert.equal(savers({ streak: { days: 4, todayDone: true }, saver: false }).length, 0, 'выключено');
  assert.equal(savers({ streak: { days: 4, todayDone: true }, lastOpen: at(-1, 20) }).length, 0, 'приложение сегодня не открывали — серия неизвестна');
  // Дальше завтра спасения нет: не позанимаются — серии уже не будет
  assert.ok(planReminders(base({ now, streak: { days: 4, todayDone: true } })).every((x) => x.kind !== 'saver' || dayOf(x, now) === 1));
  // Основное в 20:30 → спасение через 2 часа, но не позже 21:45
  assert.equal(saverTime(20 * 60 + 30), 21 * 60 + 45);
  assert.equal(saverTime(18 * 60), 21 * 60);
  assert.equal(saverTime(20 * 60), 22 * 60 - 15);
  // Основное в 21:15 — второе было бы через 30 минут: одно уведомление, текст спасения серии
  assert.equal(saverTime(21 * 60 + 15), null);
  const late = planReminders(base({ now, time: '21:15', streak: { days: 5, todayDone: false } })).filter((x) => dayOf(x, now) === 0);
  assert.equal(late.length, 1);
  assert.equal(late[0].kind, 'saver');
  const lateNext = planReminders(base({ now, time: '21:15', streak: { days: 5, todayDone: true } })).filter((x) => dayOf(x, now) <= 1);
  assert.deepEqual(lateNext.map((x) => [dayOf(x, now), x.kind, x.id]), [[0, 'daily', MAIN_ID], [1, 'saver', MAIN_ID + 1]]);
  // Время спасения прошло — нет
  assert.equal(planReminders(base({ now: at(0, 21, 30), time: '08:00', streak: { days: 5, todayDone: false } })).filter((x) => x.kind === 'saver').length, 0);
  // Серия упоминается завтра, только если сегодня уже засчитан
  const tomorrow = (sk) => planReminders(base({ now, streak: sk, due: Array(8).fill(0) })).filter((x) => dayOf(x, now) === 1)[0];
  const tplDay1 = DAILY_SLOTS[(dayNumber(now) + 1) % 7];
  if (tplDay1.some((x) => x.needs === 'streak')) {
    assert.equal(tomorrow({ days: 4, todayDone: true }).params.n, 4);
    assert.notEqual(tomorrow({ days: 4, todayDone: false }).template.includes('streak'), true);
  }
});

test('Заморозки сдвигают спасение серии на день, когда она действительно прервётся', () => {
  const now = at(0, 10);
  const plan = (sk, o = {}) => planReminders(base({ now, streak: sk, due: Array(8).fill(0), ...o }));
  const saverDay = (sk, o) => plan(sk, o).filter((x) => x.kind === 'saver').map((x) => dayOf(x, now));
  // Сегодня не засчитан: одна заморозка покроет сегодня — спасение завтра, две — послезавтра
  assert.deepEqual(saverDay({ days: 4, todayDone: false, freezes: 0 }), [0]);
  assert.deepEqual(saverDay({ days: 4, todayDone: false, freezes: 1 }), [1]);
  assert.deepEqual(saverDay({ days: 4, todayDone: false, freezes: 2 }), [2]);
  // Сегодня засчитан: завтра, а с заморозками — ещё на 1 и 2 дня позже
  assert.deepEqual(saverDay({ days: 4, todayDone: true, freezes: 0 }), [1]);
  assert.deepEqual(saverDay({ days: 4, todayDone: true, freezes: 1 }), [2]);
  assert.deepEqual(saverDay({ days: 4, todayDone: true, freezes: 2 }), [3]);
  // Номер один, число в тексте — текущая серия; без серии и без спасения в настройках — ничего
  const s = plan({ days: 7, todayDone: true, freezes: 2 }).filter((x) => x.kind === 'saver');
  assert.deepEqual(s.map((x) => [x.id, x.params.n, minuteOfDay(x.at)]), [[SAVER_ID, 7, 21 * 60]]);
  assert.deepEqual(saverDay({ days: 1, todayDone: true, freezes: 2 }), []);
  assert.deepEqual(saverDay({ days: 4, todayDone: false, freezes: 1 }, { saver: false }), []);
  // Позднее основное время: спасение вместо основного — в тот же день
  const late = plan({ days: 5, todayDone: false, freezes: 1 }, { time: '21:15' }).filter((x) => dayOf(x, now) <= 2);
  assert.deepEqual(late.map((x) => [dayOf(x, now), x.kind]), [[0, 'daily'], [1, 'saver'], [2, 'daily']]);
  // Серия в основных напоминаниях: известна до дня, когда прервётся, включительно; дальше — нет
  const streakN = (sk) => [...Array(HORIZON + 1)].map((_, i) => {
    const tpl = DAILY_SLOTS[(dayNumber(now) + i) % 7].find((x) => x.needs === 'streak');
    const it = plan(sk).find((x) => x.kind === 'daily' && dayOf(x, now) === i);
    return tpl && it ? [i, it.template === tpl.id ? it.params.n : null] : null;
  }).filter(Boolean);
  for (const [sk, last] of [[{ days: 4, todayDone: false, freezes: 1 }, 1], [{ days: 4, todayDone: true, freezes: 2 }, 3]]) {
    for (const [i, n] of streakN(sk)) {
      if (i <= last) assert.ok(n === 4 || n === null, `день ${i}: серия известна`);
      else assert.equal(n, null, `день ${i}: серия неизвестна, шаблон про серию не берётся`);
    }
  }
});

test('Затухание: 1–3 дня каждый день, потом через день, на 7-й — прощание, дальше тишина', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(fadeKind), ['daily', 'daily', 'daily', 'daily', null, 'daily', null, 'goodbye', null, null]);
  const now = at(0, 7);
  const plan = planReminders(base({ now }));
  const byDay = plan.map((x) => [dayOf(x, now), x.kind]);
  assert.deepEqual(byDay, [[0, 'daily'], [1, 'daily'], [2, 'daily'], [3, 'daily'], [5, 'daily'], [7, 'goodbye']]);
  assert.equal(plan.at(-1).id, GOODBYE_ID);
  // Приложение не открывали 5 дней (план со старым lastOpen): остаётся только прощание
  const old = planReminders(base({ now, lastOpen: at(-5, 20) })).map((x) => [dayOf(x, now), x.kind]);
  assert.deepEqual(old, [[0, 'daily'], [2, 'goodbye']]);
  assert.deepEqual(planReminders(base({ now, lastOpen: at(-9, 20) })), []);
});

test('Тихие часы и горизонт: всё между 08:00 и 22:00, не дальше 7 дней, свои номера без повторов', () => {
  for (const time of ['auto', '06:00', '07:59', '08:00', '12:45', '21:30', '21:59', '23:30', '00:15']) {
    for (const hour of [0, 7, 12, 20, 23]) {
      const now = at(0, hour);
      const plan = planReminders(base({ now, time, auto: 22 * 60, streak: { days: 9, todayDone: false } }));
      for (const x of plan) {
        assert.ok(!isQuiet(minuteOfDay(x.at)), `${time} ${hour}: ${new Date(x.at)}`);
        assert.ok(x.at > now);
        assert.ok(dayOf(x, now) <= HORIZON);
        assert.ok(ALL_IDS.includes(x.id));
      }
      assert.equal(new Set(plan.map((x) => x.id)).size, plan.length);
    }
  }
  // Переход на летнее время не сдвигает часы напоминания
  const plan = planReminders(base({ now: at(25, 7), time: '19:00' }));
  assert.ok(plan.every((x) => minuteOfDay(x.at) === 19 * 60));
  assert.equal(atDay(at(0, 7), 1, 19 * 60), at(1, 19));
});

test('Тексты: за любые 7 дней подряд шаблон не повторяется, сколько бы раз план ни перестраивали', () => {
  // Каждый слот — свои шаблоны, и в каждом есть шаблон без условий
  const ids = DAILY.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(DAILY.length >= 12 && SAVERS.length >= 5 && GOODBYES.length >= 2);
  assert.ok(DAILY_SLOTS.length === 7 && DAILY_SLOTS.every((s) => s.some((x) => !x.needs)));
  // Полгода: приложение открывают в случайные дни (иногда пропуская по нескольку), цифры каждый раз разные;
  // уведомление дня D — из последнего плана, построенного до него
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const fired = [];
  let plan = [];
  for (let d = 0; d < 180; d++) {
    const now = at(d, 7 + Math.floor(rnd() * 3));
    // Сначала срабатывает то, что было запланировано на этот день до открытия
    if (rnd() < 0.6) {
      const n = rnd();
      plan = planReminders(base({
        now,
        due: Array(8).fill(0).map(() => (rnd() < 0.5 ? 0 : 1 + Math.floor(rnd() * 40))),
        streak: { days: Math.floor(rnd() * 10), todayDone: n < 0.2 },
        goalMet: n < 0.1,
        words: Array(8).fill(0).map(() => (rnd() < 0.5 ? { phrase: 'a', answer: 'b' } : null)),
        time: rnd() < 0.5 ? 'auto' : '20:30',
      }));
    }
    for (const x of plan) if (dayNumber(x.at) === dayNumber(now) && !fired.includes(x)) fired.push(x);
  }
  assert.ok(fired.length > 60);
  for (let i = 0; i < fired.length; i++) {
    for (let j = i + 1; j < fired.length; j++) {
      if (fired[i].template !== fired[j].template) continue;
      assert.ok(Math.abs(dayNumber(fired[i].at) - dayNumber(fired[j].at)) >= 7, `${fired[i].template}: ${new Date(fired[i].at)} и ${new Date(fired[j].at)}`);
    }
  }
  // В одном плане шаблоны не повторяются
  for (const todayDone of [false, true]) {
    const one = planReminders(base({ streak: { days: 5, todayDone } }));
    assert.equal(new Set(one.map((x) => x.template)).size, one.length);
  }
});

test('Тексты: все шаблоны на всех языках, с числами и короткие для экрана блокировки', async () => {
  const i18n = await import('../js/i18n.js');
  const long = (n) => 'Mmmmmmmmmm mmmmmmmmm '.repeat(5).slice(0, n);
  const worst = { phrase: long(PHRASE_MAX), answer: long(ANSWER_MAX) };
  try {
    for (const code of i18n.localeCodes()) {
      await i18n.setLang(code);
      for (const tpl of TEMPLATES) {
        const ns = tpl.needs === 'due' || tpl.needs === 'streak' ? [2, 3, 5, 11, 21, 22, 25, 101, 999] : [null];
        for (const n of ns) {
          for (const min of [2, 30]) {
            const params = tpl.needs === 'word' ? worst : { n: n ?? undefined, min };
            const title = i18n.t(tpl.title, params);
            const body = i18n.t(tpl.body, params);
            assert.ok(title.length <= 40, `${code} ${tpl.title}: ${title.length} — ${title}`);
            assert.ok(body.length <= 110, `${code} ${tpl.body}: ${body.length} — ${body}`);
            for (const s of [title, body]) assert.ok(!/[{}]/.test(s) && !s.includes(tpl.body), `${code}: ${s}`);
            if (n != null) assert.ok(body.includes(String(n)), `${code} ${tpl.body}: число`);
          }
        }
      }
      // Тексты листа и канала тоже есть
      for (const k of ['remind.channel', 'remind.ask.title', 'remind.ask.text', 'remind.ask.yes', 'remind.ask.no']) assert.notEqual(i18n.t(k, { time: '19:00' }), k);
    }
  } finally {
    await i18n.setLang('ru');
  }
});

test('Тексты: план → уведомления с подстановками и фразой дня из реальных примеров', async () => {
  const i18n = await import('../js/i18n.js');
  const { EXAMPLES } = await import('../js/data/examples.js');
  const { exampleTr } = await import('../js/data/lang.js');
  try {
    await i18n.setLang('ru');
    let fits = 0;
    for (const ex of EXAMPLES.ir) if (ex.es.replace(/[[\]]/g, '').length <= ANSWER_MAX && exampleTr(ex).length <= PHRASE_MAX) fits++;
    assert.ok(fits > 0, 'у частых глаголов есть короткие примеры для фразы дня');
    const now = at(0, 7);
    const plan = planReminders(base({ now, streak: { days: 6, todayDone: false }, due: [3, 3, 5, 9, 9, 9, 9, 9], words: Array(8).fill({ phrase: 'Мы пошли в кино.', answer: 'Fuimos al cine.' }) }));
    const ns = R.toNotifications(plan, i18n.t);
    assert.equal(ns.length, plan.length);
    for (const n of ns) {
      assert.equal(n.channelId, R.CHANNEL);
      assert.equal(n.isExactNotification, false);
      assert.equal(n.schedule.allowWhileIdle, true);
      assert.ok(n.schedule.at instanceof Date);
      assert.ok(n.title && n.body && !/[{}]/.test(n.title + n.body));
    }
    const word = plan.findIndex((x) => x.template.startsWith('daily.word'));
    if (word >= 0) assert.ok(ns[word].body.includes('Fuimos al cine.'));
  } finally {
    await i18n.setLang('ru');
  }
});

// ---------- применение плана ----------
const fakeLN = (perm = 'granted') => {
  const calls = [];
  return {
    calls,
    perm,
    async checkPermissions() { calls.push('check'); return { display: this.perm }; },
    async requestPermissions() { calls.push('request'); this.perm = this.perm === 'prompt' ? 'granted' : this.perm; return { display: this.perm }; },
    async cancel(o) { calls.push(['cancel', o.notifications.map((x) => x.id)]); },
    async schedule(o) { calls.push(['schedule', o.notifications]); return { notifications: o.notifications.map((x) => ({ id: x.id })) }; },
    async createChannel(o) { calls.push(['channel', o]); },
    async removeAllDeliveredNotifications() { calls.push('clear'); },
  };
};
const memStore = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
};

test('Применение: свои номера снимаются, план ставится; без разрешения — не ставится', async () => {
  const LN = fakeLN();
  const storage = memStore();
  const r = R.createReminders(LN, { storage, render: (k) => k, plan: (p) => planReminders(base({ on: p.on === true })) });
  await r.refresh();
  // Не решено — план пустой, но свои уведомления сняты
  assert.deepEqual(LN.calls.find((c) => c[0] === 'cancel')[1], ALL_IDS);
  assert.ok(!LN.calls.some((c) => c[0] === 'schedule'));
  await r.setPrefs({ on: true });
  const sched = LN.calls.filter((c) => c[0] === 'schedule').at(-1)[1];
  assert.ok(sched.length >= 5);
  assert.ok(sched.every((n) => n.isExactNotification === false && n.channelId === 'practice' && ALL_IDS.includes(n.id)));
  // Настройки — свой ключ устройства, не прогресс
  assert.equal(JSON.parse(storage.getItem(R.PREFS_KEY)).on, true);
  // Разрешение отозвали в настройках телефона — план не ставится
  LN.perm = 'denied';
  LN.calls.length = 0;
  await r.refresh();
  assert.ok(LN.calls.some((c) => c[0] === 'cancel') && !LN.calls.some((c) => c[0] === 'schedule'));
  // Просьбы во время перестройки сливаются
  LN.perm = 'granted';
  LN.calls.length = 0;
  const a = r.refresh();
  r.refresh();
  r.refresh();
  await a;
  await r.refresh();
  assert.equal(LN.calls.filter((c) => c[0] === 'schedule').length, 3, 'четыре просьбы — три перестройки');
});

test('Разрешение: включение спрашивает систему только из «ещё не спрашивали»; канал — только на Android', async () => {
  const LN = fakeLN('prompt');
  const r = R.createReminders(LN, { storage: memStore(), render: (k) => k, plan: () => [] });
  assert.equal(await r.enable(), 'granted');
  assert.ok(LN.calls.includes('request'));
  assert.equal(r.prefs().on, true);
  const denied = fakeLN('denied');
  const r2 = R.createReminders(denied, { storage: memStore(), render: (k) => k, plan: () => [] });
  assert.equal(await r2.enable(), 'denied');
  assert.ok(!denied.calls.includes('request'), 'отказано — системный запрос не повторяем, ведём в настройки');
  assert.equal(R.permissionState({ display: 'prompt-with-rationale' }), 'prompt');
  assert.equal(R.permissionState(null), 'prompt');
  await r.setupChannel();
  assert.ok(!LN.calls.some((c) => c[0] === 'channel'), 'iOS: каналов нет');
  const android = fakeLN();
  await R.createReminders(android, { storage: memStore(), render: (k) => 'T:' + k, plan: () => [], platform: 'android' }).setupChannel();
  const ch = android.calls.find((c) => c[0] === 'channel')[1];
  assert.equal(ch.id, 'practice');
  assert.equal(ch.name, 'T:remind.channel');
});

test('Лист «Напоминать?»: после первого занятия, второй раз — при серии от 3 дней, потом никогда', () => {
  const p = (o) => ({ ...R.DEFAULT_PREFS, ...o });
  assert.equal(R.shouldAsk(p({}), 0), true);
  assert.equal(R.shouldAsk(p({ asked: 1 }), 2), false);
  assert.equal(R.shouldAsk(p({ asked: 1 }), 3), true);
  assert.equal(R.shouldAsk(p({ asked: 2 }), 30), false);
  assert.equal(R.shouldAsk(p({ on: true }), 3), false);
  assert.equal(R.shouldAsk(p({ on: false }), 3), false, 'выключили в настройках — не спрашиваем');
  const s = memStore();
  s.setItem(R.PREFS_KEY, '{oops');
  assert.deepEqual(R.readPrefs(s), R.DEFAULT_PREFS);
  s.setItem(R.PREFS_KEY, JSON.stringify({ on: 'yes', time: 5, asked: -1 }));
  assert.deepEqual(R.readPrefs(s), R.DEFAULT_PREFS);
});

test('Веб-версия модуль уведомлений не загружает', async () => {
  // Статический граф импортов от точки входа веб-версии (index.html → js/app.js): ни одного файла из js/native/
  // (магазинные модули подключаются только import() после проверки isNative(), как js/native/share.js)
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('src="js/app.js"'));
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    const src = read(f);
    for (const m of src.matchAll(/^(?:import|export)\s[^'";]*?from\s+'([^']+)'|^import\s+'([^']+)'/gm)) {
      const spec = m[1] || m[2];
      if (!spec.startsWith('.')) continue;
      const next = normalize(join(dirname(f), spec)).replace(/\\/g, '/');
      if (existsSync(join(ROOT, next))) walk(next);
    }
  };
  walk('js/app.js');
  assert.ok(seen.has('js/ui/reminders.js') && seen.has('js/ui/more.js'));
  const native = [...seen].filter((f) => f.startsWith('js/native/'));
  assert.deepEqual(native, []);
  for (const f of seen) assert.ok(!/LocalNotifications|remind-app|native\/reminders|remind-plan/.test(scan(read(f)).code), `${f}: напоминания`);
  // Точка входа магазинной сборки подключает напоминания, только если модуль есть
  assert.match(read('js/native/boot.js'), /plugin\('LocalNotifications'\)[\s\S]*import\('\.\/remind-app\.js'\)/);
  // В браузере контроллера нет: блока в настройках нет
  const ui = await import('../js/ui/reminders.js');
  assert.equal(ui.remindersController(), null);
  assert.equal(ui.remindersSection(), null);
  const { plugin } = await import('../js/platform.js');
  delete globalThis.Capacitor;
  assert.equal(plugin('LocalNotifications'), null);
});

test('Android: значок уведомления, без точных будильников, POST_NOTIFICATIONS; iOS: без баннера поверх занятия', () => {
  const manifest = readFileSync(join(ROOT, 'native/android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
  assert.match(manifest, /SCHEDULE_EXACT_ALARM"\s+tools:node="remove"/);
  for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    assert.ok(existsSync(join(ROOT, `native/android/app/src/main/res/drawable-${d}/${R.SMALL_ICON}.png`)), d);
  }
  const cfg = JSON.parse(readFileSync(join(ROOT, 'native/capacitor.config.json'), 'utf8')).plugins.LocalNotifications;
  assert.equal(cfg.smallIcon, R.SMALL_ICON);
  assert.equal(cfg.iconColor, R.ACCENT);
  assert.deepEqual(cfg.presentationOptions, []);
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'native/package.json'), 'utf8')).dependencies['@capacitor/local-notifications'].split('.')[0], '9');
});

test('Спасение серии не говорит «без пропусков», если в серии есть или будет замороженный день', () => {
  const noMiss = P.SAVERS.find((x) => x.noMiss);
  assert.equal(noMiss.id, 'saver.6');
  // Каждый из 7 дней недели: без пропусков шаблоны идут по кругу, с пропуском вместо saver.6 — следующий
  const ids = (missed) => Array.from({ length: 7 }, (_, d) => P.saverTemplate(d, missed).id);
  assert.ok(ids(false).includes('saver.6'));
  assert.ok(!ids(true).includes('saver.6'));
  assert.equal(new Set(ids(false)).size, 7);
  // План на каждую из 7 стартовых дат: заморозка в запасе или замороженный день в серии — saver.6 не берётся
  for (let d = 0; d < 7; d++) {
    const now = at(d, 10);
    const saver = (sk) => planReminders(base({ now, streak: sk, due: Array(8).fill(0) })).filter((x) => x.kind === 'saver').map((x) => x.template);
    assert.ok(!saver({ days: 6, todayDone: false, freezes: 1, frozen: [] }).includes('saver.6'), `заморозка в запасе, день ${d}`);
    assert.ok(!saver({ days: 6, todayDone: false, freezes: 0, frozen: ['2027-02-27'] }).includes('saver.6'), `был замороженный день, день ${d}`);
    assert.equal(saver({ days: 6, todayDone: false, freezes: 0, frozen: [] }).length, 1);
  }
});
