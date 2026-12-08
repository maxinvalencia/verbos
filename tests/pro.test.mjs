// Pro: граница бесплатной части, «наследование» начатых карточек, статус вне прогресса.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

const store = await import('../js/store.js');
const sch = await import('../js/scheduler.js');
const pro = await import('../js/pro.js');
const fsrs = await import('../js/fsrs.js');
const { VERBS, BY_INF } = await import('../js/engine/conjugate.js');
const { TENSES, TENSE } = await import('../js/data/tenses.js');

const FREE_TENSES = TENSES.filter((x) => ['A1', 'A2'].includes(x.lvl)).map((x) => x.id);
const freeVerb = (inf) => BY_INF[inf].lvl === 'A1';
const freeTense = (id) => FREE_TENSES.includes(id);
const B1_VERB = VERBS.find((v) => v.lvl === 'B1').inf;
const A2_VERB = VERBS.find((v) => v.lvl === 'A2').inf;

// Новое состояние, как после онбординга
function fresh(unlocked = ['pres']) {
  store.resetAll();
  store.state.onboarded = true;
  store.state.unlocked = [...unlocked];
}
// Все бесплатные глаголы уже введены
function introduceAllFree() {
  for (const v of VERBS) if (freeVerb(v.inf)) store.state.verbs[v.inf] = { intro: Date.now() - 86400000 };
}

test('Граница: 106 глаголов A1 и 7 времён A1–A2 бесплатно, остальное — Pro', () => {
  assert.equal(VERBS.filter((v) => !pro.isProVerb(v.inf)).length, 106);
  assert.equal(pro.PRO_VERB_COUNT, 286);
  assert.equal(pro.PRO_TENSE_COUNT, 9);
  assert.deepEqual(FREE_TENSES, ['pres', 'prog', 'perf', 'indef', 'imperf', 'fut', 'imp']);
  assert.equal(pro.FREE_VERB_COUNT, 106);
  assert.equal(pro.FREE_TENSE_COUNT, 7);
});

test('Статус: в веб-версии Pro нет по умолчанию, переключается и забывается', () => {
  assert.equal(pro.WEB_PRO_DEFAULT, false);
  assert.equal(pro.proInStoreApps(), true, 'в вебе Pro — в приложении');
  assert.equal(pro.isPro(), false);
  assert.ok(pro.isLockedVerb(B1_VERB) && pro.isLockedTense('subj'));
  assert.ok(!pro.isLockedVerb('ser') && !pro.isLockedTense('imp'));
  const seen = [];
  const off = pro.onProChange((on) => seen.push(on));
  pro.setPro(true);
  assert.equal(pro.isPro(), true);
  assert.equal(pro.isLockedVerb(B1_VERB), false);
  pro.setPro(null);
  assert.equal(pro.isPro(), false, 'без записи — значение по умолчанию');
  off();
  pro.setPro(true);
  assert.deepEqual(seen, [true, false], 'подписчики узнают о смене; после отписки — нет');
  pro.setPro(null);
});

test('Тестовый переключатель из адреса: ?pro=0, ?pro=1, ?pro=default', () => {
  const loc = (q) => ({ href: 'https://x.test/app/' + q + '#/more', search: q });
  pro.applyTestSwitch(loc('?pro=1'));
  assert.equal(pro.isPro(), true);
  pro.applyTestSwitch(loc('?sw&pro=0'));
  assert.equal(pro.isPro(), false);
  pro.applyTestSwitch(loc('?sw'));
  assert.equal(pro.isPro(), false, 'без параметра ничего не меняется');
  pro.applyTestSwitch(loc('?pro=default'));
  assert.equal(pro.isPro(), false, 'по умолчанию в вебе Pro нет');
  pro.setPro(false);
});

test('Без Pro планировщик не вводит закрытые глаголы и времена', () => {
  pro.setPro(false);
  fresh([...FREE_TENSES, 'cond']); // cond открыт раньше (например, импортом) — но карточек в нём нет
  introduceAllFree();
  assert.deepEqual(sch.nextNewVerbs(10), [], 'бесплатные глаголы кончились — новых нет');
  assert.ok(sch.freeVerbsDone());
  const gaps = sch.gapCards(10000);
  assert.ok(gaps.length > 0);
  assert.ok(gaps.every((g) => freeVerb(g.inf) && freeTense(g.tense)), 'новые формы — только бесплатные');
  const q = sch.buildSession(40);
  assert.ok(q.length > 0);
  assert.ok(q.every((it) => it.kind !== 'intro' && freeVerb(it.inf) && (!it.tense || freeTense(it.tense))));
  // Закрытое время не открывается, закрытый глагол не учится
  assert.equal(sch.unlockTense('subj'), false);
  assert.ok(!store.state.unlocked.includes('subj'));
  assert.deepEqual(sch.learnVerbQueue(B1_VERB), []);
  // Тренировка: закрытые глаголы и времена отбрасываются
  const pr = sch.buildPractice({ tenses: ['pres', 'subj', 'cond'], verbs: ['ser', B1_VERB, A2_VERB], count: 30 });
  assert.ok(pr.length > 0);
  assert.ok(pr.every((it) => it.inf === 'ser' && it.tense === 'pres'));
  assert.deepEqual(sch.buildPractice({ tenses: ['subj'], verbs: ['ser'], count: 10 }), []);
});

test('Начатые карточки за границей повторяются и без Pro', () => {
  pro.setPro(false);
  fresh([...FREE_TENSES, 'subj']);
  const past = Date.now() - 10 * 86400000;
  const started = (id) => { store.state.cards[id] = { ...fsrs.review({}, 3, past), due: Date.now() - 3600000 }; };
  store.state.verbs.ser = { intro: past };
  store.state.verbs[B1_VERB] = { intro: past };
  started('c:ser:subj'); // время B1 у бесплатного глагола
  started('m:' + B1_VERB); // глагол B1
  started(`c:${B1_VERB}:pres`);
  const due = sch.dueCards();
  for (const id of ['c:ser:subj', 'm:' + B1_VERB, `c:${B1_VERB}:pres`]) assert.ok(due.includes(id), id + ' к повторению');
  const ids = sch.buildSession(20).map((it) => it.id);
  assert.ok(ids.includes('c:ser:subj') && ids.includes('m:' + B1_VERB), 'попадают в занятие');
  // …но нового за границей нет: ни других форм этого глагола, ни других глаголов в subj
  assert.ok(sch.gapCards(10000).every((g) => g.inf !== B1_VERB && g.tense !== 'subj'));
  assert.ok(sch.forecast(1)[0] >= 3);
});

test('Pro открывает всё сразу, без перезагрузки', async () => {
  pro.setPro(false);
  fresh([...FREE_TENSES]);
  introduceAllFree();
  assert.deepEqual(sch.nextNewVerbs(3), []);
  assert.equal(sch.unlockTense('cond'), false);
  pro.setStubConfirm(async () => false);
  assert.equal(await pro.purchasePro(), false, 'подтверждение отменили — Pro нет');
  assert.equal(pro.isPro(), false);
  pro.setStubConfirm(async () => true);
  assert.equal(await pro.restorePro(), true);
  assert.equal(pro.isPro(), true);
  assert.equal(sch.nextNewVerbs(3).length, 3);
  assert.ok(sch.nextNewVerbs(3).every((inf) => !freeVerb(inf)), 'следующие глаголы — A2');
  assert.equal(sch.unlockTense('cond'), true);
  assert.ok(sch.gapCards(100000).some((g) => g.tense === 'cond'));
  assert.equal(sch.learnVerbQueue(B1_VERB).length, 3);
  assert.ok(sch.buildPractice({ tenses: ['subj'], verbs: [B1_VERB], count: 5 }).length === 5);
  assert.ok(!sch.freeVerbsDone());
});

test('Статус Pro не попадает в прогресс, экспорт и импорт', () => {
  fresh();
  const keys = Object.keys(store.state).sort();
  pro.setPro(true);
  pro.setPro(false);
  assert.deepEqual(Object.keys(store.state).sort(), keys, 'формат прогресса не меняется');
  const json = store.exportData();
  assert.ok(!/verbos\.pro|"pro"/i.test(json));
  assert.equal(mem.get('verbos.pro'), '0', 'статус — в своём ключе');
  assert.ok(!mem.get('verbos.v1')?.includes('verbos.pro'));
  // Файл, в котором кто-то дописал «pro», Pro не включает
  const data = store.parseImport(JSON.stringify({ ...JSON.parse(json), pro: true, isPro: true }));
  store.importData(data, 'replace');
  assert.equal(pro.isPro(), false);
});

// Детерминированный Math.random для имитации
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

test('Бесплатный путь с нуля: месяцы занятий без пустых занятий и без закрытого', () => {
  pro.setPro(false);
  fresh(['pres']);
  const realNow = Date.now;
  const realRandom = Math.random;
  Math.random = seeded(7);
  let now = new Date(2026, 0, 5, 9, 0, 0).getTime();
  Date.now = () => now;
  let sessions = 0;
  let proOffers = 0;
  try {
    for (let day = 0; day < 200; day++) {
      now = new Date(2026, 0, 5 + day, 9, 0, 0).getTime();
      // Главный экран: открыть предложенное время, если оно бесплатное; закрытое — это предложение Pro
      const sug = sch.unlockSuggestion();
      if (sug) {
        if (pro.isLockedTense(sug.id)) proOffers++;
        else assert.equal(sch.unlockTense(sug.id), true);
      }
      for (let k = 0; k < 3; k++) {
        const st = sch.sessionStats();
        if (!(st.due > 0 || st.newVerbs > 0 || st.gaps > 0)) break; // «На сегодня всё»
        const q = sch.buildSession();
        assert.ok(q.length > 0, `день ${day}: приложение предлагает занятие — оно не пустое`);
        sessions++;
        while (q.length) {
          const it = q.shift();
          now += 7000;
          if (it.kind === 'intro') {
            assert.ok(freeVerb(it.inf), 'вводится только бесплатный глагол');
            sch.introduceVerb(it.inf);
            continue;
          }
          assert.ok(freeVerb(it.inf) && (!it.tense || freeTense(it.tense)), `${it.id}: только бесплатное`);
          const g = Math.random() < 0.85 ? 3 : 1;
          sch.record(it, g, 5000);
          sch.requeue(q, it, g);
        }
      }
    }
  } finally {
    Date.now = realNow;
    Math.random = realRandom;
  }
  assert.ok(sessions > 200, 'занятий много: ' + sessions);
  assert.ok(Object.keys(store.state.verbs).every(freeVerb), 'закрытых глаголов в прогрессе нет');
  assert.ok(Object.keys(store.state.cards).every((id) => {
    const { inf, tense } = sch.parseId(id);
    return freeVerb(inf) && (!tense || freeTense(tense));
  }), 'карточек за границей нет');
  assert.ok(store.state.unlocked.every(freeTense));
  assert.equal(Object.keys(store.state.verbs).length, 106, 'все бесплатные глаголы введены');
  assert.ok(sch.freeVerbsDone());
  assert.deepEqual([...store.state.unlocked].sort(), [...FREE_TENSES].sort(), 'все бесплатные времена открыты');
  assert.ok(proOffers > 0, 'дальше приложение предлагает Pro');
  assert.ok(TENSE[sch.unlockSuggestion()?.id ?? 'cond'].lvl.startsWith('B'));
});

test('Карточка Pro на «Сегодня»: после 10 ответов, без Pro, пока не закрыли', () => {
  const days = (...ns) => Object.fromEntries(ns.map((n, i) => [`2026-01-0${i + 1}`, { n, ok: n }]));
  assert.equal(pro.showProHint({ pro: false, days: {}, hidden: false }), false, 'ответов ещё нет');
  assert.equal(pro.showProHint({ pro: false, days: days(9), hidden: false }), false);
  assert.equal(pro.showProHint({ pro: false, days: days(4, 6), hidden: false }), true, 'ответы за все дни складываются');
  assert.equal(pro.showProHint({ pro: true, days: days(40), hidden: false }), false, 'Pro куплен');
  assert.equal(pro.showProHint({ pro: false, days: days(40), hidden: true }), false, 'карточку закрыли');
  // Закрытие — в своём ключе устройства, не в прогрессе
  fresh();
  const keys = Object.keys(store.state).sort();
  assert.equal(pro.proHintHidden(), false);
  pro.hideProHint();
  assert.equal(pro.proHintHidden(), true);
  assert.equal(mem.get(pro.HINT_KEY), '1');
  assert.deepEqual(Object.keys(store.state).sort(), keys, 'формат прогресса не меняется');
  assert.ok(!/proHint/.test(store.exportData()));
});

test('Пробная тренировка закрытого времени: buildPractice с trial и без, одна проба на время', () => {
  pro.setPro(false);
  fresh([...FREE_TENSES]);
  const verbs = ['ser', 'tener', B1_VERB];
  assert.deepEqual(sch.buildPractice({ tenses: ['subj'], verbs, count: 5 }), [], 'без trial закрытое время отбрасывается');
  const q = sch.buildPractice({ tenses: ['subj'], verbs, count: pro.TRIAL_COUNT, trial: true });
  assert.equal(q.length, 5);
  assert.ok(q.every((it) => it.tense === 'subj' && it.practice && freeVerb(it.inf)), 'только это время, бесплатные глаголы, practice');
  // trial пропускает ровно одно закрытое время
  assert.deepEqual(sch.buildPractice({ tenses: ['subj', 'cond'], verbs, count: 5, trial: true }), []);
  assert.ok(sch.buildPractice({ tenses: ['pres', 'subj'], verbs, count: 20, trial: true }).every((it) => it.tense === 'pres'));
  // Отметка о пробе — в своём ключе устройства
  assert.equal(pro.canTrial('subj'), true);
  assert.equal(pro.canTrial('pres'), false, 'бесплатное время не пробуют');
  const keys = Object.keys(store.state).sort();
  pro.markTrial('subj');
  assert.equal(pro.canTrial('subj'), false);
  assert.equal(pro.canTrial('cond'), true);
  assert.ok(JSON.parse(mem.get(pro.TRIAL_KEY)).subj > 0);
  assert.deepEqual(Object.keys(store.state).sort(), keys, 'формат прогресса не меняется');
  assert.ok(!/verbos\.trial/.test(store.exportData()));
});

test('Пробная тренировка не создаёт карточек и не меняет не просроченные', () => {
  pro.setPro(false);
  fresh([...FREE_TENSES]);
  const past = Date.now() - 10 * 86400000;
  store.state.verbs.ser = { intro: past };
  const later = { ...fsrs.review({}, 3, past), due: Date.now() + 5 * 86400000 };
  store.state.cards['c:ser:subj'] = { ...later };
  const before = Object.keys(store.state.cards).sort();
  const q = sch.buildPractice({ tenses: ['subj'], verbs: ['ser', 'tener', 'ir'], count: pro.TRIAL_COUNT, trial: true });
  assert.equal(q.length, 5);
  for (const g of [3, 1]) for (const it of q) sch.record(it, g, 4000, { free: it.practice });
  assert.deepEqual(Object.keys(store.state.cards).sort(), before, 'новых карточек нет');
  assert.deepEqual(store.state.cards['c:ser:subj'], later, 'начатая карточка не изменилась');
  assert.ok(!store.state.unlocked.includes('subj'));
});
