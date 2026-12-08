// Просьба оценить приложение: связь с приложением (только магазинная сборка, загружает js/native/boot.js
// после app.js). Правила — в js/native/review.js: удачное занятие при серии от трёх дней, не чаще раза в 120 дней.
// Просим не на итогах занятия, а когда их посмотрели и вернулись на «Сегодня» — как лист «Напоминать?».
import { plugin } from '../platform.js';
import { streak } from '../store.js';
import { currentRoute } from '../router.js';
import { createReviewPrompt } from './review.js';
import { readPrefs as reminderPrefs, shouldAsk as remindersWillAsk } from './reminders.js';

// Лист «Напоминать?» появляется через 400 мс после возврата на «Сегодня» (js/native/remind-app.js);
// просьба об оценке — позже, и не в тот же раз
const DELAY = 900;

export function startReviewPrompt() {
  const SR = plugin('StoreReview');
  if (!SR) return null;
  const streakDays = () => streak().days;
  const r = createReviewPrompt(SR, {
    storage: localStorage,
    streakDays,
    busy: () => !!plugin('LocalNotifications') && remindersWillAsk(reminderPrefs(localStorage), streakDays()),
  });
  addEventListener('verbos:session-end', (e) => r.sessionEnd(e.detail));
  addEventListener('hashchange', () => {
    if (!r.pending() || currentRoute()?.tab !== 'today') return;
    setTimeout(() => {
      // За это время могли уйти с «Сегодня» (например, сразу начать ещё одно занятие) — тогда не мешаем
      if (currentRoute()?.tab === 'today') r.onToday();
    }, DELAY);
  });
  return r;
}
