// Напоминания: связь с приложением (только магазинная сборка, загружает js/native/boot.js после app.js).
// Собирает цифры для плана (повторения по дням, серия, цель, обычное время занятий, фраза дня),
// перестраивает план при запуске, возвращении в приложение, после занятия, когда день засчитан в серию,
// при смене настроек и языка,
// спрашивает «Напоминать?» после первого занятия и открывает «Сегодня» по нажатию на уведомление.
import { plugin, nativePlatform } from '../platform.js';
import { state, streak, dayKey } from '../store.js';
import { forecast, isActive } from '../scheduler.js';
import { EXAMPLES } from '../data/examples.js';
import { exampleTr } from '../data/lang.js';
import { logRange } from '../log.js';
import { t, onLangChange } from '../i18n.js';
import { navigate, currentRoute } from '../router.js';
import { toast } from '../ui/dom.js';
import { setRemindersController, askReminders, fmtTime } from '../ui/reminders.js';
import { createReminders, shouldAsk } from './reminders.js';
import {
  planReminders, sessionEnds, autoTime, reminderTime, dayNumber, HORIZON, AUTO_DAYS, PHRASE_MAX, ANSWER_MAX,
} from './remind-plan.js';

// Фраза дня: пример знакомого глагола в открытом времени, короткий и по-испански, и в переводе
const plain = (es) => es.replace(/[[\]]/g, '');

function phrasePool() {
  const out = [];
  for (const inf of Object.keys(state.verbs)) {
    if (!isActive(inf)) continue;
    for (const ex of EXAMPLES[inf] || []) {
      if (!state.unlocked.includes(ex.t) || (!state.settings.vosotros && ex.p === 4)) continue;
      if (plain(ex.es).length > ANSWER_MAX) continue;
      const tr = exampleTr(ex);
      if (tr && tr.length <= PHRASE_MAX) out.push({ phrase: tr, answer: plain(ex.es) });
    }
  }
  return out;
}

// Минут на занятие: размер занятия × среднее время ответа за 2 недели (без истории — 12 секунд)
function sessionMinutes() {
  let n = 0;
  let ms = 0;
  const from = Date.now() - 14 * 86400000;
  for (const [k, d] of Object.entries(state.days)) {
    if (new Date(k).getTime() < from) continue;
    n += d.n || 0;
    ms += d.ms || 0;
  }
  const per = n >= 20 ? ms / n : 12000;
  return Math.min(30, Math.max(2, Math.round((state.settings.sessionSize * per) / 60000)));
}

let auto = null; // обычное время занятий по журналу (минуты) или null
async function loadAutoTime() {
  try {
    const rows = await logRange(Date.now() - AUTO_DAYS * 86400000);
    auto = autoTime(sessionEnds(rows.map((r) => r.t)));
  } catch {
    auto = null;
  }
}

/** Всё, что нужно планировщику, на текущий момент. */
function planInput(prefs) {
  const now = Date.now();
  const sk = streak();
  const fc = forecast(HORIZON + 1);
  const due = [];
  fc.reduce((sum, n, i) => (due[i] = sum + n), 0);
  const pool = phrasePool();
  const words = [...Array(HORIZON + 1)].map((_, i) => {
    if (!pool.length) return null;
    // Свой пример на каждый день, одинаковый при перестройке плана
    const k = ((dayNumber(now) + i) * 2654435761) >>> 0;
    return pool[k % pool.length];
  });
  return {
    now,
    lastOpen: now,
    on: prefs.on === true,
    saver: prefs.saver,
    time: prefs.time,
    auto,
    active: !!state.onboarded,
    // Цель выполнена — или на сегодня всё сделано и день закрыт без ответов (settleDay): напоминать не о чем
    goalMet: (state.days[dayKey(now)]?.n || 0) >= state.settings.dailyGoal || !!state.days[dayKey(now)]?.done,
    streak: sk,
    due,
    minutes: sessionMinutes(),
    words,
  };
}

function openSettings() {
  if (nativePlatform() === 'android') plugin('NotificationSettings')?.open().catch((e) => console.warn('Settings not opened', e));
  // iOS: страница приложения в «Настройках» (UIApplication.openSettingsURLString); Capacitor отдаёт такую ссылку системе
  else window.open('app-settings:', '_blank');
}

export async function startReminders() {
  const LN = plugin('LocalNotifications');
  if (!LN) return null;
  const r = createReminders(LN, {
    storage: localStorage,
    platform: nativePlatform(),
    render: t,
    plan: (prefs) => planReminders(planInput(prefs)),
  });
  const mainTime = () => reminderTime(r.prefs().time, auto);
  // Включить (из листа или настроек): системный запрос и короткий итог
  const enable = async () => {
    const perm = await r.enable();
    if (perm === 'granted') toast(t('remind.on.toast', { time: fmtTime(mainTime()) }));
    else toast(t('remind.denied.toast'), { ms: 6000 });
    return perm;
  };
  setRemindersController({ ...r, enable, openSettings, autoTime: () => reminderTime('auto', auto) });

  await r.setupChannel();
  await loadAutoTime();
  r.clearDelivered();
  r.refresh();

  // Нажали на уведомление — «Сегодня» (занятие, если оно идёт, не прерываем)
  LN.addListener('localNotificationActionPerformed', () => {
    if (currentRoute()?.tab !== 'session') navigate('#/');
  });
  // Вернулись в приложение: показанные напоминания убрать, план — заново (серия, цель, затухание)
  plugin('App')?.addListener?.('resume', () => {
    r.clearDelivered();
    r.refresh();
    r.notifyChange(); // разрешение могли поменять в настройках телефона
  });
  onLangChange(() => {
    r.setupChannel();
    r.refresh();
  });

  // После занятия: цель могла выполниться, время занятий — уточниться; первое занятие — повод спросить
  let askPending = false;
  const askNow = () => shouldAsk(r.prefs(), streak().days);
  addEventListener('verbos:session-end', async () => {
    if (askNow()) askPending = true;
    await loadAutoTime();
    r.refresh();
  });
  // День засчитан в серию посреди занятия: спасение серии на сегодня снять, на завтра — поставить
  addEventListener('verbos:day-counted', () => r.refresh());
  // Спрашиваем на «Сегодня», когда итоги занятия уже посмотрели
  addEventListener('hashchange', () => {
    if (!askPending || currentRoute()?.tab !== 'today') return;
    askPending = false;
    setTimeout(async () => {
      if (!askNow()) return;
      const yes = await askReminders(mainTime());
      await r.setPrefs({ asked: r.prefs().asked + 1 });
      if (yes) await enable();
    }, 400);
  });
  return r;
}
