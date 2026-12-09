// Напоминания о занятиях (магазинная сборка): чистая логика плана. Без DOM, без Capacitor и без словаря —
// на входе цифры, на выходе список уведомлений { id, at, kind, title, body, params } с ключами словаря;
// текст на языке интерфейса делает js/native/reminders.js (t()), он же отдаёт план модулю уведомлений.
//
// Правила:
//   время — заданное в настройках или «автоматически»: медиана времени, когда заканчивались последние занятия
//     (по журналу ответов), с округлением до четверти часа и в пределах 08:00–21:30; без истории — 19:00;
//   план — на сегодня и 7 дней вперёд, строится заново при запуске, возвращении в приложение, после занятия
//     и при смене настроек; цель на сегодня выполнена — сегодня не напоминаем;
//   спасение серии — в день, когда серия от 2 дней прервётся без занятия: сегодня, а если сегодня уже засчитан —
//     завтра; каждая заморозка в запасе (streak.freezes) сдвигает этот день ещё на один — пропуски до него
//     заморозки покроют (его получит и тот, кто в эти дни приложение не откроет); второе напоминание в 21:00
//     или через 2 часа после основного (не позже 21:45); ближе часа к основному — вместо него;
//   затухание — дни без открытия приложения: 1–3 — каждый день, 4–6 — через день (5-й), 7-й — последнее
//     «больше не напоминаем», дальше тишина; открыли приложение — план обычный;
//   тихие часы — с 22:00 до 08:00 уведомлений нет.
// Тексты: у каждого дня свой «слот» (номер дня по модулю 7) со своими шаблонами, поэтому за любые 7 дней
// подряд шаблон не повторяется, сколько бы раз план ни перестраивался; внутри слота шаблоны чередуются по неделям.

export const DAY_MIN = 24 * 60;
export const DEFAULT_TIME = 19 * 60;
export const EARLIEST = 8 * 60; // тихие часы до 08:00
export const QUIET_FROM = 22 * 60; // и с 22:00
export const AUTO_LATEST = 21 * 60 + 30; // автоматическое время — не позже 21:30
export const LATEST = 21 * 60 + 45; // последнее уведомление дня
export const SAVER_AT = 21 * 60;
export const SAVER_AFTER = 120; // спасение серии — через 2 часа после основного
export const SAVER_MIN_GAP = 60; // ближе — одно уведомление вместо двух
export const HORIZON = 7; // дней вперёд, кроме сегодня
export const SESSION_GAP = 15 * 60 * 1000; // пауза между ответами больше 15 минут — новое занятие
export const AUTO_SESSIONS = 14; // по скольким последним занятиям считается время
export const AUTO_MIN_SESSIONS = 3;
export const AUTO_DAYS = 30;
// Фраза дня: перевод примера и сам пример не длиннее (иначе не поместится на экране блокировки)
export const PHRASE_MAX = 45;
export const ANSWER_MAX = 40;

// Номера уведомлений приложения: основное на день i — MAIN_ID + i, спасение серии (одно: сегодня или завтра), прощальное
export const MAIN_ID = 7100;
export const SAVER_ID = 7110;
export const GOODBYE_ID = 7120;
export const ALL_IDS = [...Array(HORIZON + 1)].map((_, i) => MAIN_ID + i).concat(SAVER_ID, GOODBYE_ID);

// ---------- шаблоны ----------
// needs: что нужно шаблону — 'due' (есть повторения, {n}), 'streak' (серия от 2 дней, {n}), 'word' (фраза дня);
// без needs — подходит всегда ({min} — минут на занятие). Ключи словаря записаны целиком: тест словаря
// ищет их в коде (tests/i18n.test.mjs).
const T = (title, body, needs = null) => ({ id: title.replace(/^remind\.|\.title$/g, ''), needs, title, body });

// Семь слотов по номеру дня: у каждого свои шаблоны, и в каждом есть шаблон без needs
export const DAILY_SLOTS = [
  [T('remind.daily.due1.title', 'remind.daily.due1.body', 'due'), T('remind.daily.hello.title', 'remind.daily.hello.body')],
  [T('remind.daily.streak1.title', 'remind.daily.streak1.body', 'streak'), T('remind.daily.quick.title', 'remind.daily.quick.body')],
  [T('remind.daily.word1.title', 'remind.daily.word1.body', 'word'), T('remind.daily.coffee.title', 'remind.daily.coffee.body')],
  [T('remind.daily.due2.title', 'remind.daily.due2.body', 'due'), T('remind.daily.eyebrow.title', 'remind.daily.eyebrow.body')],
  [T('remind.daily.streak2.title', 'remind.daily.streak2.body', 'streak'), T('remind.daily.memory.title', 'remind.daily.memory.body')],
  [T('remind.daily.word2.title', 'remind.daily.word2.body', 'word'), T('remind.daily.tiny.title', 'remind.daily.tiny.body')],
  [T('remind.daily.due3.title', 'remind.daily.due3.body', 'due'), T('remind.daily.vamos.title', 'remind.daily.vamos.body')],
];
export const DAILY = DAILY_SLOTS.flat();
export const SAVERS = [
  T('remind.saver.1.title', 'remind.saver.1.body', 'streak'),
  T('remind.saver.2.title', 'remind.saver.2.body', 'streak'),
  T('remind.saver.3.title', 'remind.saver.3.body', 'streak'),
  T('remind.saver.4.title', 'remind.saver.4.body', 'streak'),
  T('remind.saver.5.title', 'remind.saver.5.body', 'streak'),
  { ...T('remind.saver.6.title', 'remind.saver.6.body', 'streak'), noMiss: true }, // «N дней без пропусков»
  T('remind.saver.7.title', 'remind.saver.7.body', 'streak'),
];
export const GOODBYES = [
  T('remind.goodbye.1.title', 'remind.goodbye.1.body'),
  T('remind.goodbye.2.title', 'remind.goodbye.2.body'),
];
export const TEMPLATES = [...DAILY, ...SAVERS, ...GOODBYES];

// ---------- даты ----------
/** Номер календарного дня (местное время): одинаковый для любого момента дня, +1 каждые сутки, и при переходе на летнее время. */
export function dayNumber(ts) {
  const d = new Date(ts);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
/** Момент «день offset от ts, время min минут от полуночи» по местному времени. */
export function atDay(ts, offset, min) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  d.setHours(Math.floor(min / 60), min % 60, 0, 0);
  return d.getTime();
}
export const minuteOfDay = (ts) => {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
};
/** Время в тихие часы? (минуты от полуночи) */
export const isQuiet = (min) => min < EARLIEST || min >= QUIET_FROM;
/** Время в пределы дня без тихих часов: 08:00…21:45. */
export const clampTime = (min) => Math.min(LATEST, Math.max(EARLIEST, Math.round(min)));

/** 'HH:MM' ↔ минуты. Неверная строка — null. */
export function parseTime(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? ''));
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}
export const formatTime = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// ---------- время напоминания ----------
/** Концы занятий по моментам ответов: пауза больше gap — новое занятие. */
export function sessionEnds(times, gap = SESSION_GAP) {
  const ts = [...times].filter(Number.isFinite).sort((a, b) => a - b);
  const out = [];
  ts.forEach((t, i) => {
    if (i === ts.length - 1 || ts[i + 1] - t > gap) out.push(t);
  });
  return out;
}

/**
 * Обычное время занятий: медиана времени окончания последних AUTO_SESSIONS занятий за AUTO_DAYS дней,
 * до четверти часа, в пределах 08:00–21:30. Занятия после полуночи (до 04:00) считаются поздним вечером.
 * Меньше AUTO_MIN_SESSIONS занятий — null (тогда DEFAULT_TIME).
 */
export function autoTime(ends, now = Date.now()) {
  const recent = ends.filter((t) => t <= now && now - t <= AUTO_DAYS * 86400000).slice(-AUTO_SESSIONS);
  if (recent.length < AUTO_MIN_SESSIONS) return null;
  const mins = recent.map((t) => {
    const m = minuteOfDay(t);
    return m < 4 * 60 ? m + DAY_MIN : m;
  }).sort((a, b) => a - b);
  const mid = mins.length >> 1;
  const median = mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2;
  return Math.min(AUTO_LATEST, Math.max(EARLIEST, Math.round(median / 15) * 15));
}

/** Время основного напоминания: заданное ('HH:MM') или автоматическое; всегда вне тихих часов. */
export function reminderTime(time, auto) {
  const fixed = time === 'auto' ? null : parseTime(time);
  return clampTime(fixed ?? auto ?? DEFAULT_TIME);
}

/** Время спасения серии для основного времени main; null — слишком близко, одно уведомление вместо двух. */
export function saverTime(main) {
  const at = Math.min(LATEST, Math.max(SAVER_AT, main + SAVER_AFTER));
  return at - main >= SAVER_MIN_GAP ? at : null;
}

// ---------- затухание ----------
/** Что отправлять через idle дней без открытия приложения: 'daily' | 'goodbye' | null. */
export function fadeKind(idle) {
  if (idle <= 3) return 'daily';
  if (idle < 7) return (idle - 3) % 2 === 0 ? 'daily' : null;
  if (idle === 7) return 'goodbye';
  return null;
}

// ---------- выбор текста ----------
const eligible = (tpl, ctx) => !tpl.needs
  || (tpl.needs === 'due' && ctx.due > 0)
  || (tpl.needs === 'streak' && ctx.streak >= 2)
  || (tpl.needs === 'word' && !!ctx.word);

/** Шаблон основного напоминания на день dayNo. */
export function dailyTemplate(dayNo, ctx) {
  const slot = DAILY_SLOTS[((dayNo % 7) + 7) % 7];
  const ok = slot.filter((tpl) => eligible(tpl, ctx));
  return ok[Math.floor(dayNo / 7) % ok.length];
}
/**
 * Шаблон спасения серии на день dayNo. missed — в серии был пропуск, покрытый заморозкой (или он будет до этого дня):
 * тогда текст «без пропусков» не берётся, вместо него — следующий по кругу.
 */
export function saverTemplate(dayNo, missed = false) {
  const at = (n) => SAVERS[((n % SAVERS.length) + SAVERS.length) % SAVERS.length];
  const tpl = at(dayNo);
  return missed && tpl.noMiss ? at(dayNo + 1) : tpl;
}
export const goodbyeTemplate = (dayNo) => GOODBYES[Math.floor(dayNo / 7) % GOODBYES.length];

function paramsFor(tpl, ctx) {
  if (tpl.needs === 'due') return { n: ctx.due, min: ctx.minutes };
  if (tpl.needs === 'streak') return { n: ctx.streak, min: ctx.minutes };
  if (tpl.needs === 'word') return { phrase: ctx.word.phrase, answer: ctx.word.answer };
  return { min: ctx.minutes };
}

// ---------- план ----------
/**
 * План уведомлений. input:
 *   now — сейчас; lastOpen — когда приложение открывали последний раз (по умолчанию now);
 *   on — напоминания включены; saver — спасение серии включено; time — 'auto' | 'HH:MM'; auto — минуты или null;
 *   active — прогресс есть (онбординг пройден);
 *   goalMet — цель на сегодня выполнена; streak — { days, todayDone, freezes } как streak() в js/store.js;
 *   due — сколько карточек будет к повторению к концу дня i (i = 0 — сегодня), если не заниматься;
 *   minutes — сколько минут займёт занятие; words — фраза дня на день i ({ phrase, answer } или null).
 * Возвращает уведомления по времени: { id, at, kind: 'daily' | 'saver' | 'goodbye', template, title, body, params }.
 */
export function planReminders(input) {
  const { now, on, active = true, goalMet = false, due = [], minutes = 5, words = [] } = input;
  if (!on || !active) return [];
  const streak = input.streak || { days: 0, todayDone: false };
  const main = reminderTime(input.time ?? 'auto', input.auto ?? null);
  const lastOpen = Math.min(input.lastOpen ?? now, now);
  const out = [];
  const add = (id, kind, tpl, at, ctx) => out.push({ id, at, kind, template: tpl.id, title: tpl.title, body: tpl.body, params: paramsFor(tpl, ctx) });
  const today = dayNumber(now);
  const sinceOpen = today - dayNumber(lastOpen);
  // День, когда серия прервётся без занятия: сегодня, а если сегодня уже засчитан — завтра; каждая заморозка
  // в запасе сдвигает его на день (пропуски до него она покроет). До него серия известна и не меняется,
  // дальше неизвестно: не позанимаются — серии уже не будет, позанимаются — план перестроится
  const lastDay = (streak.todayDone ? 1 : 0) + (streak.freezes || 0);
  const riskDay = input.saver && sinceOpen === 0 && streak.days >= 2 ? lastDay : -1; // -1 — спасать нечего
  const saverMin = saverTime(main);
  // До дня спасения заморозки в запасе потратятся на пропуски; замороженные дни могли быть в серии и раньше
  const missed = (streak.freezes || 0) > 0 || (streak.frozen?.length || 0) > 0;

  for (let i = 0; i <= HORIZON; i++) {
    const kind = fadeKind(sinceOpen + i);
    if (!kind) continue;
    const dayNo = today + i;
    const at = atDay(now, i, main);
    if (at <= now) continue;
    // Серия дня i: до дня, когда она прервётся, — текущая (пропуски покроют заморозки, а если позанимаются,
    // план всё равно перестроится); дальше — неизвестно
    const ctx = {
      due: due[i] ?? 0,
      streak: i <= lastDay ? streak.days : 0,
      minutes,
      word: words[i] || null,
    };
    if (kind === 'goodbye') {
      add(GOODBYE_ID, 'goodbye', goodbyeTemplate(dayNo), at, ctx);
      continue;
    }
    if (i === 0 && goalMet) continue;
    // Серия под угрозой — спасение серии вечером; если вечером места нет, оно и есть основное
    if (i === riskDay && saverMin == null) {
      add(MAIN_ID + i, 'saver', saverTemplate(dayNo, missed), at, ctx);
      continue;
    }
    add(MAIN_ID + i, 'daily', dailyTemplate(dayNo, ctx), at, ctx);
  }

  // Спасение серии — вечером того дня, когда она прервётся
  if (riskDay >= 0 && saverMin != null) {
    const at = atDay(now, riskDay, saverMin);
    if (at > now) add(SAVER_ID, 'saver', saverTemplate(today + riskDay, missed), at, { streak: streak.days, minutes });
  }
  return out.sort((a, b) => a.at - b.at);
}
