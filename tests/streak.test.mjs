// Серия дней подряд: засчёт дня (ответы или «всё на сегодня сделано»), заморозки и их одинаковый счёт
// на двух устройствах. Даты — относительно заданного «сегодня», от даты запуска тест не зависит.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

const store = await import('../js/store.js');
const sch = await import('../js/scheduler.js');
const { streakOf, dayKey, FREEZE_EVERY, FREEZE_MAX } = store;

// «Сегодня» — 20 марта 2027; key(-1) — вчера
const TODAY = new Date(2027, 2, 20, 12);
const key = (offset) => {
  const d = new Date(TODAY);
  d.setDate(d.getDate() + offset);
  return dayKey(d);
};
const ON = { n: 10, ok: 9, newC: 0, newV: 0, ms: 1 };
const OFF = { n: 3, ok: 3, newC: 0, newV: 0, ms: 1 };
// Дни по строке, последний символ — сегодня: x — засчитан, . — пропущен (запись с 3 ответами), _ — записи нет
function days(pattern) {
  const out = {};
  [...pattern].forEach((c, i) => {
    const k = key(i - pattern.length + 1);
    if (c === 'x') out[k] = { ...ON };
    else if (c === '.') out[k] = { ...OFF };
  });
  return out;
}
// Заморозки действуют с самого начала истории, если не сказано иначе
const FROM = key(-1000);
const sk = (pattern, from = FROM) => streakOf(days(pattern), { today: key(0), quota: 10, from });

test('Без истории: серии и заморозок нет', () => {
  assert.deepEqual(streakOf({}, { today: key(0), quota: 10, from: FROM }), { days: 0, todayDone: false, freezes: 0, frozen: [], toNext: FREEZE_EVERY });
});

test('Засчитанные дни копят заморозки: одна за каждые 5', () => {
  assert.equal(FREEZE_EVERY, 5);
  assert.deepEqual(sk('xxxx'), { days: 4, todayDone: true, freezes: 0, frozen: [], toNext: 1 });
  assert.deepEqual(sk('xxxxx'), { days: 5, todayDone: true, freezes: 1, frozen: [], toNext: 5 });
  assert.deepEqual(sk('xxxxxxx'), { days: 7, todayDone: true, freezes: 1, frozen: [], toNext: 3 });
});

test('В запасе не больше двух; при полном запасе новые не копятся', () => {
  assert.equal(FREEZE_MAX, 2);
  assert.deepEqual(sk('x'.repeat(10)), { days: 10, todayDone: true, freezes: 2, frozen: [], toNext: 0 });
  assert.deepEqual(sk('x'.repeat(23)), { days: 23, todayDone: true, freezes: 2, frozen: [], toNext: 0 });
  // Потратили одну при полном запасе — копить заново с нуля
  const r = sk('x'.repeat(14) + '.' + 'xx');
  assert.equal(r.freezes, 1);
  assert.equal(r.toNext, 3);
  assert.equal(r.days, 16);
});

test('Пропущенный день тратит заморозку: серия не рвётся и не растёт', () => {
  const r = sk('xxxxx.x');
  assert.equal(r.days, 6);
  assert.equal(r.freezes, 0);
  assert.deepEqual(r.frozen, [key(-1)]);
  // День без записи — тоже пропуск
  assert.deepEqual(sk('xxxxx_x').frozen, [key(-1)]);
  // Две заморозки — два пропуска, в том числе подряд
  const two = sk('xxxxxxxxxx..x');
  assert.equal(two.days, 11);
  assert.equal(two.freezes, 0);
  assert.deepEqual(two.frozen, [key(-2), key(-1)]);
});

test('Два пропуска подряд при одной заморозке рвут серию', () => {
  const r = sk('xxxxxx..xx');
  assert.equal(r.days, 2);
  assert.deepEqual(r.frozen, [], 'замороженный день остался в прерванной серии');
  assert.equal(r.freezes, 0);
  assert.equal(r.toNext, 3, 'накопление начинается заново');
});

test('Пропуски сверх запаса: заморозки кончились — серия рвётся, без серии ничего не тратится', () => {
  const r = sk('xxxxx...x'); // 5 → заморозка; первый пропуск тратит её, второй рвёт серию, третий — серии уже нет
  assert.equal(r.days, 1);
  assert.equal(r.freezes, 0);
  const two = sk('x'.repeat(10) + '...' + 'x'); // две заморозки на два пропуска, третий рвёт
  assert.equal(two.days, 1);
  assert.equal(two.freezes, 0);
});

test('Пропуски до начала действия заморозок рвут серию как раньше; копить можно и до него', () => {
  // Пропуск за 2 дня до «сегодня», заморозки действуют только со вчерашнего дня
  const r = sk('xxxxx.xx', key(-1));
  assert.equal(r.days, 2);
  assert.deepEqual(r.frozen, []);
  assert.equal(r.freezes, 1, 'запас при обрыве серии остаётся');
  assert.equal(r.toNext, 3);
  // Накопленная до даты начала заморозка тратится на пропуск в сам день начала и позже
  const later = sk('xxxxx.x', key(-1));
  assert.equal(later.days, 6);
  assert.deepEqual(later.frozen, [key(-1)]);
});

test('Сегодняшний незасчитанный день ничего не тратит и серию не рвёт', () => {
  const r = sk('xxxxx.');
  assert.deepEqual(r, { days: 5, todayDone: false, freezes: 1, frozen: [], toNext: 5 });
  assert.deepEqual(sk('xxxxx_'), r);
  // Дни «из будущего» (другое устройство в другом часовом поясе) не учитываются
  const ahead = { ...days('xxxxx.'), [key(1)]: { ...ON } };
  assert.deepEqual(streakOf(ahead, { today: key(0), quota: 10, from: FROM }), r);
});

test('Отметка done засчитывает день и при малом числе ответов', () => {
  const d = days('xx.');
  assert.equal(streakOf(d, { today: key(0), quota: 10, from: FROM }).todayDone, false);
  d[key(0)].done = 1;
  assert.deepEqual(streakOf(d, { today: key(0), quota: 10, from: FROM }), { days: 3, todayDone: true, freezes: 0, frozen: [], toNext: 2 });
  // Порог — quota (dayQuota() при цели меньше 10)
  assert.equal(streakOf(days('.'), { today: key(0), quota: 3, from: FROM }).todayDone, true);
});

test('Два устройства после объединения видят одну и ту же серию и заморозки', () => {
  const prog = (d) => ({ cards: {}, verbs: {}, days: structuredClone(d), unlocked: ['pres'], unlockedAt: {}, seenTenses: {}, lastExport: 0, profile: { name: '', avatar: '' } });
  // Телефон: занимались в начале, планшет — в конце; по 6 ответов в один день на каждом
  const phone = days('xxxx' + '____' + '__');
  const tablet = days('____' + 'xxxx' + '__');
  phone[key(-1)] = { n: 6, ok: 6, newC: 0, newV: 0, ms: 1, by: { P: [6, 6, 1] } };
  tablet[key(-1)] = { n: 6, ok: 6, newC: 0, newV: 0, ms: 1, by: { T: [6, 6, 1] } };
  const a = prog(phone);
  store.mergeProgress(a, prog(tablet));
  const b = prog(tablet);
  store.mergeProgress(b, prog(phone));
  const opts = { today: key(0), quota: 10, from: FROM };
  assert.deepEqual(streakOf(a.days, opts), streakOf(b.days, opts));
  assert.deepEqual(streakOf(a.days, opts), { days: 9, todayDone: false, freezes: 1, frozen: [], toNext: 1 });
});

test('streak(): прежние поля days и todayDone на месте, сегодня — по часам устройства', () => {
  store.resetAll();
  const s = store.streak();
  assert.deepEqual(Object.keys(s).sort(), ['days', 'freezes', 'frozen', 'toNext', 'todayDone']);
  store.state.days[dayKey()] = { ...ON };
  assert.equal(store.streak().todayDone, true);
  assert.equal(store.streak().days, 1);
});

test('settleDay: всё на сегодня сделано — день засчитан, событие как при пороговом ответе', () => {
  store.resetAll();
  const s = store.state;
  s.onboarded = true;
  s.settings.newVerbsPerDay = 0; // новых глаголов и форм сегодня нет
  s.settings.newCardsPerDay = 0;
  const seen = [];
  globalThis.dispatchEvent = (e) => seen.push(e.type);
  try {
    // Есть что повторять — день не засчитан
    s.verbs.tener = { intro: 1 };
    s.cards['m:tener'] = { s: 3, d: 5, reps: 2, ivl: 3, last: 1, due: Date.now() - 1000 };
    assert.equal(sch.settleDay(), false);
    assert.ok(!s.days[dayKey()]?.done);
    assert.deepEqual(seen, []);
    // Повторили — долгов нет
    s.cards['m:tener'].due = Date.now() + 5 * 864e5;
    assert.equal(sch.settleDay(), true);
    assert.equal(s.days[dayKey()].done, 1);
    assert.equal(store.streak().todayDone, true);
    assert.deepEqual(seen, ['verbos:day-counted']);
    assert.equal(sch.settleDay(), true);
    assert.equal(seen.length, 1, 'событие один раз');
  } finally {
    delete globalThis.dispatchEvent;
  }
});

test('record() ведёт свои счётчики устройства рядом с общими', () => {
  store.resetAll();
  const it = { kind: 'm', id: sch.idM('tener'), inf: 'tener', ex: 'm-choice-es', retry: 0, step: 0 };
  sch.record(it, 3, 1500);
  sch.record(it, 1, 70000);
  const d = store.state.days[dayKey()];
  assert.equal(d.n, 2);
  assert.equal(d.ok, 1);
  assert.equal(d.ms, 61500);
  assert.deepEqual(d.by, { [store.deviceId()]: [2, 1, 61500] });
});
