// Тесты проверки ответов, FSRS и планировщика (без браузера: заглушки для localStorage/window).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

const { checkForm, checkInfinitive, compareSpeech, matchSpokenForm } = await import('../js/check.js');
const { tr } = await import('../js/i18n.js');
const fsrs = await import('../js/fsrs.js');
const store = await import('../js/store.js');
const sch = await import('../js/scheduler.js');

test('checkForm: верные ответы и варианты', () => {
  assert.equal(checkForm('hablo', { inf: 'hablar', tense: 'pres', p: 0 }).status, 'correct');
  assert.equal(checkForm('  Yo hablo ', { inf: 'hablar', tense: 'pres', p: 0 }).status, 'correct');
  assert.equal(checkForm('hablase', { inf: 'hablar', tense: 'subjimp', p: 0 }).status, 'correct');
  assert.equal(checkForm('hables', { inf: 'hablar', tense: 'impneg', p: 1 }).status, 'correct');
  assert.equal(checkForm('no hables', { inf: 'hablar', tense: 'impneg', p: 1 }).status, 'correct');
  assert.equal(checkForm('estoy levantándome', { inf: 'levantarse', tense: 'prog', p: 0 }).status, 'correct');
  assert.equal(checkForm('me estoy levantando', { inf: 'levantarse', tense: 'prog', p: 0 }).status, 'correct');
});

test('checkForm: ударения и диагностика', () => {
  const a = checkForm('hablo', { inf: 'hablar', tense: 'indef', p: 2 });
  assert.equal(a.status, 'wrong'); // hablo — другая форма (presente yo)
  assert.match(tr(a.note), /Presente/);
  assert.equal(checkForm('comi', { inf: 'comer', tense: 'indef', p: 0 }).status, 'accent');
  assert.equal(checkForm('comi', { inf: 'comer', tense: 'indef', p: 0, accentMode: 'strict' }).status, 'wrong');
  const reg = checkForm('teno', { inf: 'tener', tense: 'pres', p: 0 });
  assert.match(tr(reg.note), /общему правилу/);
  const orth = checkForm('buscé', { inf: 'buscar', tense: 'indef', p: 0 });
  assert.match(tr(orth.note), /qu/);
  const pers = checkForm('hablas', { inf: 'hablar', tense: 'pres', p: 0 });
  assert.match(tr(pers.note), /tú/);
  assert.equal(checkForm('hablamoss', { inf: 'hablar', tense: 'pres', p: 3 }).typo, true);
  assert.match(tr(checkForm('levanto', { inf: 'levantarse', tense: 'pres', p: 0 }).note), /местоимение/);
});

test('checkInfinitive', () => {
  assert.equal(checkInfinitive('Hablar', 'hablar').status, 'correct');
  assert.equal(checkInfinitive('reir', 'reír').status, 'accent');
  assert.equal(checkInfinitive('levantar', 'levantarse').status, 'accent');
  assert.equal(checkInfinitive('comer', 'hablar').status, 'wrong');
});

test('compareSpeech: пословное сравнение', () => {
  const r = compareSpeech(['mi abuela habla tres idiomas'], 'Mi abuela habla tres idiomas.');
  assert.equal(r.score, 1);
  const r2 = compareSpeech(['mi abuela habló idiomas'], 'Mi abuela habla tres idiomas.');
  assert.ok(r2.score < 1 && r2.score > 0.5);
});

test('FSRS: интервалы растут при успехах и сбрасываются при ошибке', () => {
  const t0 = Date.UTC(2026, 0, 1);
  let c = fsrs.review({}, 3, t0);
  assert.ok(c.ivl >= 1 && c.ivl <= 5, 'первый интервал ' + c.ivl);
  const first = c.ivl;
  c = fsrs.review(c, 3, c.due);
  assert.ok(c.ivl > first, 'второй интервал больше');
  const s = c.s;
  c = fsrs.review(c, 1, c.due);
  assert.ok(c.s < s, 'стабильность падает после ошибки');
  assert.equal(c.lapses, 1);
  assert.ok(c.ivl < 0.01, 'после ошибки — через 10 минут');
  const easy = fsrs.review({}, 4, t0);
  const hard = fsrs.review({}, 2, t0);
  assert.ok(easy.s > hard.s);
});

test('Планировщик: первое занятие знакомит с новыми глаголами', () => {
  store.state.onboarded = true;
  store.state.unlocked = ['pres', 'indef'];
  const q = sch.buildSession(20);
  const intros = q.filter((x) => x.kind === 'intro');
  assert.equal(intros.length, 5);
  assert.deepEqual(intros.map((x) => x.inf), ['ser', 'estar', 'tener', 'hacer', 'ir']);
  for (let i = 1; i < q.length; i++) {
    if (q[i].inf === q[i - 1].inf) assert.equal(q[i - 1].kind, 'intro', 'один глагол подряд только после знакомства');
  }
  // каждый intro раньше своих карточек
  for (const it of intros) {
    const iIntro = q.indexOf(it);
    assert.ok(q.findIndex((x) => x.inf === it.inf && x.kind !== 'intro') > iIntro);
  }
});

test('Планировщик: запись ответов, повторения и пробелы по временам', () => {
  const q = sch.buildSession(20);
  for (const it of q) {
    if (it.kind === 'intro') sch.introduceVerb(it.inf);
    else sch.record(it, 3, 4000);
  }
  assert.equal(store.today().newV, 5);
  assert.equal(sch.dueCards().length, 0);
  const gaps = sch.gapCards(50);
  assert.ok(gaps.some((g) => g.tense === 'indef' && g.inf === 'ser'));
  // Через 30 дней всё к повторению
  const later = Date.now() + 30 * 86400000;
  assert.equal(sch.dueCards(later).length, 10);
  const ex = sch.chooseExercise({ kind: 'c', id: 'c:ser:pres', inf: 'ser', tense: 'pres' });
  assert.ok(ex.ex && ex.p >= 0 && ex.p <= 5);
  const fc = sch.forecast(14);
  assert.equal(fc.reduce((a, b) => a + b, 0), 10);
});

test('Планировщик: gradeFor', () => {
  assert.equal(sch.gradeFor({ status: 'wrong', ms: 1000 }), 1);
  assert.equal(sch.gradeFor({ status: 'accent', ms: 1000 }), 2);
  assert.equal(sch.gradeFor({ status: 'correct', ms: 1000, choice: true }), 2, 'узнавание — «с трудом»');
  assert.equal(sch.gradeFor({ status: 'correct', ms: 3000 }), 3, '«легко» автоматически не ставится');
  assert.equal(sch.gradeFor({ status: 'correct', ms: 30000 }), 2);
  assert.equal(sch.gradeFor({ status: 'wrong', override: true }), 2);
});

test('Экспорт/импорт: объединение берёт более свежую карточку', () => {
  const json = store.exportData();
  const data = store.parseImport(json);
  const id = Object.keys(data.cards)[0];
  data.cards[id] = { ...data.cards[id], last: Date.now() + 1000, s: 99 };
  data.cards['m:hablar'] = { s: 5, d: 5, reps: 1, last: 1, due: 2 };
  store.importData(data, 'merge');
  assert.equal(store.state.cards[id].s, 99);
  assert.ok(store.state.cards['m:hablar']);
  assert.throws(() => store.parseImport('{"x":1}'), /Verbos/);
  assert.throws(() => store.parseImport('not json'), /JSON/);
});

test('Все примеры: форма в скобках совпадает с движком', async () => {
  const { EXAMPLES } = await import('../js/data/examples.js');
  const { conjugate } = await import('../js/engine/conjugate.js');
  let n = 0;
  for (const [inf, list] of Object.entries(EXAMPLES)) {
    for (const ex of list) {
      const f = ex.es.match(/\[(.+?)\]/)[1].toLowerCase();
      const cell = conjugate(inf).T[ex.t][ex.p];
      assert.ok(cell && (cell.includes(f) || cell.map((x) => x.replace(/^no /, '')).includes(f)), `${inf} ${ex.t} ${ex.p}: ${f}`);
      n++;
    }
  }
  assert.ok(n >= 392 * 3);
});

test('Примеры: частотные глаголы — по 2 на каждое время, остальные — по 1 на основные', async () => {
  const { EXAMPLES, EXAMPLE_COUNT } = await import('../js/data/examples.js');
  const { target } = await import('../tools/examples-plan.mjs');
  const { VERBS, TENSE_IDS } = await import('../js/engine/conjugate.js');
  const short = [];
  let n = 0;
  for (const v of VERBS) {
    const list = EXAMPLES[v.inf] || [];
    n += list.length;
    for (const t of TENSE_IDS) if (list.filter((e) => e.t === t).length < target(v.inf, t)) short.push(`${v.inf} ${t}`);
  }
  assert.deepEqual(short, []);
  assert.equal(n, EXAMPLE_COUNT);
});

test('После ошибки повтор спрашивает ту же форму, и следующий показ — тоже', () => {
  store.state.verbs.tener = store.state.verbs.tener || { intro: Date.now() };
  const id = 'c:tener:indef';
  store.state.cards[id] = fsrs.review({}, 3, Date.now() - 10 * 86400000);
  const it = { kind: 'c', id, inf: 'tener', tense: 'indef', retry: 0, step: 0, p: 0 };
  sch.record(it, 1, 3000);
  assert.equal(store.state.cards[id].missP, 0);
  for (let i = 0; i < 50; i++) {
    assert.equal(sch.chooseExercise({ ...it, retry: 1 }).p, 0, 'повтор в занятии');
    assert.equal(sch.chooseExercise({ ...it, retry: 0 }).p, 0, 'следующий плановый показ');
  }
  sch.record({ ...it, p: 0 }, 3, 3000);
  assert.equal(store.state.cards[id].missP, undefined, 'после верного ответа снимается');
});

test('К повторению — всё со сроком до конца сегодняшнего дня', () => {
  const id = 'c:tener:pres';
  const evening = new Date(); evening.setHours(23, 0, 0, 0);
  store.state.cards[id] = { ...fsrs.review({}, 3, Date.now() - 5 * 86400000), due: evening.getTime() };
  const morning = new Date(); morning.setHours(8, 0, 0, 0);
  assert.ok(sch.dueCards(morning.getTime()).includes(id));
  const tomorrow = new Date(evening.getTime() + 2 * 3600000);
  store.state.cards[id].due = tomorrow.getTime() + 86400000;
  assert.ok(!sch.dueCards(morning.getTime()).includes(id));
});

test('Новая карточка возвращается на следующий день', () => {
  const id = 'c:hacer:fut';
  delete store.state.cards[id];
  const it = { kind: 'c', id, inf: 'hacer', tense: 'fut', retry: 0, step: 0, p: 1 };
  sch.record(it, 2, 3000);
  sch.record({ ...it, step: 1 }, 3, 3000);
  const c = store.state.cards[id];
  assert.ok(c.due - Date.now() <= 86400000 + 1000, 'не позже чем через сутки');
});

test('«Трудная» карточка перестаёт быть трудной после 3 верных ответов подряд', () => {
  const id = 'c:ser:indef';
  store.state.cards[id] = { ...fsrs.review({}, 3, Date.now() - 86400000), lapses: 6 };
  const it = { kind: 'c', id, inf: 'ser', tense: 'indef', retry: 0, step: 0, p: 2 };
  sch.record(it, 1, 3000);
  assert.ok(store.state.cards[id].leech);
  for (let i = 0; i < 3; i++) sch.record(it, 3, 3000);
  assert.ok(!store.state.cards[id].leech);
});

test('Карточки глагола, убранного из базы (fumar), не попадают в занятия и «трудные»', () => {
  store.state.verbs.fumar = { intro: Date.now() - 30 * 86400000 };
  const old = { ...fsrs.review({}, 1, Date.now() - 5 * 86400000), lapses: 9, leech: true };
  store.state.cards['m:fumar'] = old;
  store.state.cards['c:fumar:pres'] = old;
  assert.ok(!sch.dueCards().some((id) => id.includes(':fumar')));
  assert.ok(!sch.hardestVerbs(30).includes('fumar'));
  assert.ok(!sch.buildSession(20).some((it) => it.inf === 'fumar'));
  sch.forecast();
  delete store.state.verbs.fumar;
  delete store.state.cards['m:fumar'];
  delete store.state.cards['c:fumar:pres'];
});

test('Новое время не предлагается, если в текущем одни ошибки', () => {
  store.state.unlocked = ['pres'];
  for (const v of sch.nextNewVerbs(0)) void v;
  let n = 0;
  for (const inf of ['hablar', 'comer', 'vivir', 'trabajar', 'estudiar', 'leer', 'escribir', 'abrir', 'beber', 'mirar', 'llevar', 'dejar', 'llegar', 'pasar', 'quedar', 'creer', 'seguir', 'encontrar', 'llamar', 'venir', 'pensar', 'salir', 'volver', 'tomar', 'conocer', 'vivir']) {
    store.state.verbs[inf] = { intro: Date.now() };
    store.state.cards['c:' + inf + ':pres'] = fsrs.review({}, 1, Date.now());
    n++;
  }
  assert.ok(n >= 25);
  assert.equal(sch.unlockSuggestion(), null);
});

test('haber: только простые времена и безличное hay; глаголы состояния без estar + gerundio', async () => {
  const { conjugate, hasTense, personsFor } = await import('../js/engine/conjugate.js');
  assert.deepEqual(personsFor('haber', 'perf'), [2], 'только безличное «ha habido»');
  assert.equal(conjugate('haber').T.perf[3], null, '«hemos habido» не бывает');
  assert.deepEqual(conjugate('haber').T.prog[2], ['está habiendo']);
  assert.ok(hasTense('haber', 'pres') && hasTense('haber', 'subjimp'));
  assert.equal(checkForm('hay', { inf: 'haber', tense: 'pres', p: 2 }).status, 'correct');
  assert.equal(checkForm('ha', { inf: 'haber', tense: 'pres', p: 2 }).status, 'correct');
  assert.ok(!hasTense('saber', 'prog') && !hasTense('poder', 'prog'));
  assert.ok(hasTense('tener', 'prog'));
  assert.deepEqual(conjugate('parecerse').T.pres[0], ['me parezco'], 'возвратный глагол сохраняет теги базового');
  assert.equal(checkForm('satisface', { inf: 'satisfacer', tense: 'imp', p: 1 }).status, 'correct');
  assert.equal(checkForm('satisfaz', { inf: 'satisfacer', tense: 'imp', p: 1 }).status, 'correct');
  assert.ok(personsFor('haber', 'pres').length === 6);
});

test('Контекстные фразы: без неподходящих глаголов и неграмматичных лиц', async () => {
  const { TENSE } = await import('../js/data/tenses.js');
  assert.equal(sch.contextOk('haber', 'pres'), false);
  assert.equal(sch.contextOk('ser', 'indef'), false);
  assert.equal(sch.contextOk('nacer', 'perf'), false);
  assert.equal(sch.contextOk('trabajar', 'perf'), true);
  const yoFrames = TENSE.subjperf.frames.filter((f) => !f.noP?.includes(0)).map((f) => f.es);
  assert.ok(!yoFrames.some((f) => /Me alegro de que|Espero que/.test(f)));
  // «Hoy yo trabajo» — тоже уместно для рамки perfecto
  const hoy = TENSE.perf.frames.find((f) => f.es.startsWith('Hoy'));
  assert.ok(hoy.alt.includes('pres'));
});

test('Примеры с vosotros не попадаются, если vosotros выключен', () => {
  store.state.settings.vosotros = false;
  for (let i = 0; i < 300; i++) {
    for (const inf of ['ser', 'tener', 'hacer', 'ir', 'decir']) {
      for (const t of ['pres', 'indef', 'imperf', 'fut']) {
        const ex = sch.exampleFor(inf, t);
        if (ex) assert.notEqual(ex.p, 4);
      }
    }
  }
  store.state.settings.vosotros = true;
});

test('Сравнение речи: форма глагола должна совпасть точно, с ударением', () => {
  assert.ok(compareSpeech(['ellos comieran'], 'Ellos comieron.', 'comieron').score < 0.7);
  assert.ok(compareSpeech(['el hablo'], 'Él habló.', 'habló').score < 0.7);
  assert.equal(compareSpeech(['él habló'], 'Él habló.', 'habló').score, 1);
  assert.equal(compareSpeech(['el habló'], 'Él habló.', 'habló').score, 1, 'остальные слова — без учёта ударений');
});

test('Произнесённая форма: ударение и окончание различают формы', () => {
  assert.equal(matchSpokenForm(['habló'], ['habló'], 'hablar').status, 'ok');
  assert.equal(matchSpokenForm(['él habló'], ['habló'], 'hablar').status, 'ok');
  const o = matchSpokenForm(['hablo'], ['habló'], 'hablar');
  assert.equal(o.status, 'other');
  assert.equal(o.other.t, 'pres');
  assert.equal(matchSpokenForm(['trabajo', 'trabajó'], ['trabajó'], 'trabajar').status, 'other', 'не берём «любой из 5 вариантов»');
  assert.equal(matchSpokenForm(['este', 'esté'], ['esté'], 'estar').status, 'ok', 'лучший вариант — не форма глагола, второй точный');
  assert.equal(matchSpokenForm(['comieran'], ['comieron'], 'comer').status, 'other');
  assert.equal(matchSpokenForm(['nada que ver'], ['comieron'], 'comer').status, 'no');
  assert.equal(matchSpokenForm(['hablar'], ['hablar']).status, 'ok');
});

// Прогресс не должен теряться при обновлениях: файл в формате версии 1.2 читается без потерь
test('Совместимость: старый прогресс читается новой версией без потерь', async () => {
  const { readFileSync } = await import('node:fs');
  const raw = readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8');
  const old = JSON.parse(raw);
  const s = store.parseImport(raw);
  assert.deepEqual(s.cards, old.cards);
  assert.deepEqual(s.verbs, old.verbs);
  assert.deepEqual(s.days, old.days);
  assert.deepEqual(s.unlocked, old.unlocked);
  assert.deepEqual(s.seenTenses, old.seenTenses);
  assert.equal(s.created, old.created);
  assert.equal(s.lastExport, old.lastExport);
  for (const [k, v] of Object.entries(old.settings)) {
    // Список упражнений пополняется: прежние выборы сохраняются, новые упражнения включены
    if (k === 'ex') for (const [e, on] of Object.entries(v)) assert.equal(s.settings.ex[e], on, `упражнение ${e} сохранено`);
    else assert.deepEqual(s.settings[k], v, `настройка ${k} сохранена`);
  }
  for (const k of Object.keys(store.DEFAULT_SETTINGS)) assert.ok(k in s.settings, `новая настройка ${k} получила значение по умолчанию`);
  assert.deepEqual(s.profile, { name: '', avatar: '' });
});

test('Версия приложения совпадает с версией service worker, все модули в офлайн-кэше', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const { APP_VERSION } = await import('../js/version.js');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(sw.match(/const VERSION = '(.+?)'/)[1], 'v' + APP_VERSION);
  const js = readdirSync(new URL('../js/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\\/g, '/'));
  // Данные и словари языков кэшируются только для выбранного языка (LANG_FILES в sw.js), остальное — в FILES.
  // Русский словарь общий: i18n.js берёт из него недостающие строки.
  const langFile = (f) => f.startsWith('data/i18n/') || (/^locales\/[\w-]+\.js$/.test(f) && !['locales/index.js', 'locales/ru.js'].includes(f));
  // js/native/ — только магазинная сборка (Capacitor, native/www): веб-версия эти файлы не загружает, service worker там не работает
  const nativeFile = (f) => f.startsWith('native/');
  for (const f of js) {
    if (nativeFile(f)) assert.ok(!sw.includes(`'js/${f}'`), `js/${f} — только для магазинной сборки`);
    else if (langFile(f)) assert.ok(!sw.includes(`'js/${f}'`), `js/${f} кэшируется только для своего языка`);
    else assert.ok(sw.includes(`'js/${f}'`), `js/${f} есть в sw.js`);
  }
  // Если файла из списка нет, обновление не установится на телефонах
  const { existsSync } = await import('node:fs');
  for (const [, f] of sw.matchAll(/^ {2}'([^']+)',?$/gm)) if (f !== './') assert.ok(existsSync(new URL('../' + f, import.meta.url)), `${f} из sw.js существует`);
});

test('День засчитан в серию — событие verbos:day-counted ровно на пороговом ответе', () => {
  const seen = [];
  globalThis.dispatchEvent = (e) => seen.push(e.type);
  const d = store.today();
  const goal = store.streakGoal();
  d.n = goal - 2;
  try {
    const it = { kind: 'm', id: sch.idM('tener'), inf: 'tener', ex: 'm-choice-es', retry: 0, step: 0 };
    sch.record(it, 3, 1000);
    assert.deepEqual(seen, []);
    assert.equal(store.streak().todayDone, false);
    sch.record(it, 1, 1000); // неверный ответ тоже считается
    assert.deepEqual(seen, ['verbos:day-counted']);
    assert.equal(store.streak().todayDone, true);
    sch.record(it, 3, 1000);
    assert.equal(seen.length, 1, 'после порога событие не повторяется');
  } finally {
    delete globalThis.dispatchEvent;
  }
});
