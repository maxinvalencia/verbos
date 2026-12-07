// Напоминания: лист «Напоминать?» и блок в настройках. Работают только в магазинной сборке:
// js/native/remind-app.js передаёт сюда контроллер (setRemindersController). В веб-версии контроллера нет —
// блока в настройках нет, лист не показывается, модуль уведомлений не загружается.
import { h, dialog } from './dom.js';
import { t, intlLocale } from '../i18n.js';

let ctl = null;
/** c — { prefs, setPrefs, enable, permission, requestPermission, openSettings, autoTime, onChange }. */
export const setRemindersController = (c) => { ctl = c; };
export const remindersController = () => ctl;

/** Минуты от полуночи → время по правилам языка (19:15, 7:15 PM). */
export const fmtTime = (min) => new Date(2000, 0, 1, Math.floor(min / 60), min % 60)
  .toLocaleTimeString(intlLocale(), { hour: 'numeric', minute: '2-digit' });

// Фиксированное время: каждые полчаса с 08:00 до 21:30 (тихие часы — с 22:00 до 08:00)
const FIXED = [...Array(28)].map((_, i) => 8 * 60 + i * 30);
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Лист после занятия: «Напоминать в 19:15?». true — «Да», false — «Не сейчас» или закрыли. */
export async function askReminders(time) {
  const v = await dialog({
    title: t('remind.ask.title', { time: fmtTime(time) }),
    text: t('remind.ask.text'),
    content: h('div.remind-ask', h('img', { src: 'icons/icon-192.png', alt: '', width: 72, height: 72 })),
    buttons: [{ label: t('remind.ask.no'), value: false }, { label: t('remind.ask.yes'), value: true, primary: true }],
  });
  return v === true;
}

/** Блок «Напоминания» в настройках; null — не магазинная сборка. */
export function remindersSection() {
  if (!ctl) return null;
  const box = h('section.card.reminders');
  let perm = null;
  const off = ctl.onChange(() => {
    if (!box.isConnected) off();
    else load();
  });
  const load = () => ctl.permission().then((p) => {
    perm = p;
    draw();
  });

  const row = (label, hint, control, disabled = false) => h('label.set-row' + (disabled ? '.disabled' : ''),
    h('div', h('div', label), hint ? h('small.muted', hint) : null), control);

  function draw() {
    const p = ctl.prefs();
    const on = p.on === true;
    const auto = ctl.autoTime();
    const time = h('select.select.sm', {
      disabled: !on,
      'aria-label': t('more.settings.reminders.time'),
      onchange: (e) => ctl.setPrefs({ time: e.target.value }),
    },
    h('option', { value: 'auto', selected: p.time === 'auto' }, t('more.settings.reminders.auto', { time: fmtTime(auto) })),
    FIXED.map((m) => h('option', { value: hhmm(m), selected: p.time === hhmm(m) }, fmtTime(m))));
    box.replaceChildren(...[
      h('div.card-title', t('more.settings.reminders')),
      row(t('more.settings.reminders.on'), t('more.settings.reminders.on.hint'), h('input.switch', {
        type: 'checkbox',
        checked: on,
        onchange: async (e) => {
          if (e.target.checked) await ctl.enable();
          else await ctl.setPrefs({ on: false });
        },
      })),
      h('div.set-row' + (on ? '' : '.disabled'), h('div', h('div', t('more.settings.reminders.time')), h('small.muted', t('more.settings.reminders.time.hint'))), time),
      row(t('more.settings.reminders.saver'), t('more.settings.reminders.saver.hint'), h('input.switch', {
        type: 'checkbox',
        checked: p.saver,
        disabled: !on,
        onchange: (e) => ctl.setPrefs({ saver: e.target.checked }),
      }), !on),
      // Включено, а система не даёт показывать: сказать и открыть настройки телефона
      on && perm === 'denied' ? h('div.remind-warn',
        h('p.small.warn-text', t('more.settings.reminders.denied')),
        h('button.btn.ghost', { type: 'button', onclick: () => ctl.openSettings() }, t('more.settings.reminders.open'))) : null,
      on && perm === 'prompt' ? h('button.btn.ghost', {
        type: 'button',
        onclick: async () => {
          await ctl.requestPermission();
          ctl.refresh();
          load();
        },
      }, t('more.settings.reminders.allow')) : null,
      h('p.small.muted', t('more.settings.reminders.note')),
    ].filter(Boolean));
  }
  draw();
  load();
  return box;
}
