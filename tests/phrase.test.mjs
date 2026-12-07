// Тесты перевода фраз: сборка из слов и ввод целиком (без браузера).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

const store = await import('../js/store.js');
const sch = await import('../js/scheduler.js');
const { EXAMPLES } = await import('../js/data/examples.js');
const { conjugate } = await import('../js/engine/conjugate.js');
const ph = await import('../js/phrase.js');
// Перевод фраз сверяется с переводом примера: нужны данные языка ученика
const { setDataLang, exampleTr } = await import('../js/data/lang.js');
await setDataLang('ru');
const { tr } = await import('../js/i18n.js');

const find = (inf, pred) => {
  const ex = EXAMPLES[inf].find(pred);
  assert.ok(ex, `пример для ${inf} есть`);
  return ex;
};
// «Mis padres [tienen] una casa en el pueblo.»
const tienen = find('tener', (e) => e.t === 'pres' && e.p === 5);
// «¿[Puede] usted repetir la pregunta, por favor?» — «Вы можете повторить вопрос, пожалуйста?»
const puede = find('poder', (e) => e.t === 'pres' && e.p === 2 && /^Вы /.test(exampleTr(e)));
const lc = (a) => a.map((w) => w.toLowerCase());

test('Каждый пример собирается из своих плиток и принимается при вводе целиком', () => {
  let n = 0;
  for (const [inf, list] of Object.entries(EXAMPLES)) {
    for (const ex of list) {
      n++;
      const bank = ph.phraseBank(ex, inf);
      const where = `${inf}: ${ex.es}`;
      assert.deepEqual(lc(bank.answer), lc(ph.phraseWords(ph.phraseText(ex))), where);
      assert.equal(bank.tiles.length, bank.answer.length + bank.extra.length, where);
      assert.ok(bank.extra.length <= 3, where);
      assert.ok(!bank.extra.some((w) => lc(bank.answer).includes(w)), 'лишние слова не совпадают со словами фразы: ' + where);
      assert.ok(conjugate(inf).T[ex.t][ex.p].includes(bank.expected), 'показанная форма есть в таблице: ' + where);
      assert.equal(ph.checkBuilt(bank.answer, bank, ex, inf).status, 'correct', where);
      const r = ph.checkPhrase(ph.phraseText(ex), ex, inf);
      assert.equal(r.status, 'correct', where);
      assert.equal(r.exact, true, where);
    }
  }
  assert.ok(n > 6000);
});

test('Плитки: неверные формы глагола, без подсказки заглавной буквой', () => {
  for (let i = 0; i < 20; i++) {
    const bank = ph.phraseBank(tienen, 'tener');
    assert.equal(bank.answer[0], 'mis', 'первое слово не выдаёт себя заглавной буквой');
    assert.ok(bank.extra.includes('tenen'), 'форма «по правилу» у неправильного глагола');
    assert.equal(bank.extra.length, 3);
  }
  // Обращение на «вы»: usted, vosotros и ustedes по-русски не различить — такие формы в лишние не идут
  const all = new Set();
  for (let i = 0; i < 60; i++) ph.phraseBank(puede, 'poder').extra.forEach((w) => all.add(w));
  assert.ok(!all.has('podéis') && !all.has('pueden'), [...all].join(' '));
  assert.ok(all.has('puedes') || all.has('podemos') || all.has('puedo'));
  // «Мои родители» — не обращение: «tiene» здесь просто неверно
  const they = new Set();
  for (let i = 0; i < 60; i++) ph.phraseBank(tienen, 'tener').extra.forEach((w) => they.add(w));
  assert.ok(they.has('tiene') || they.has('tenéis'));
  const noVos = new Set();
  const usted = find('hablar', (e) => e.t === 'pres' && e.p === 2);
  for (let i = 0; i < 40; i++) ph.phraseBank(usted, 'hablar', { vosotros: false }).extra.forEach((w) => noVos.add(w));
  assert.ok(!noVos.has('habláis'), 'vosotros выключен в настройках');
  // Имена собственные остаются с заглавной
  const named = Object.values(EXAMPLES).flat().find((e) => /^(Marta|Carlos|Elena|Pablo),/.test(e.es));
  const inf = Object.keys(EXAMPLES).find((k) => EXAMPLES[k].includes(named));
  assert.match(ph.phraseBank(named, inf).answer[0], /^[A-Z]/);
});

test('Сборка: другой порядок — почти верно, неверная форма — ошибка с объяснением', () => {
  const bank = ph.phraseBank(tienen, 'tener');
  const swapped = ['en', 'el', 'pueblo', 'mis', 'padres', 'tienen', 'una', 'casa'];
  const a = ph.checkBuilt(swapped, bank, tienen, 'tener');
  assert.equal(a.status, 'accent');
  assert.match(tr(a.note), /порядок/);
  assert.equal(ph.checkBuilt(['mis', 'padres', 'tienen'], bank, tienen, 'tener').status, 'accent', 'не всё собрано');
  const b = ph.checkBuilt(['mis', 'padres', 'tenen', 'una', 'casa', 'en', 'el', 'pueblo'], bank, tienen, 'tener');
  assert.equal(b.status, 'wrong');
  assert.match(tr(b.note), /неправильный/);
  assert.equal(b.expected, 'tienen');
  const c = ph.checkBuilt(['mis', 'padres', 'una', 'casa'], bank, tienen, 'tener');
  assert.equal(c.status, 'wrong');
  assert.match(tr(c.note), /нет глагола/);
  // Составная форма: слова формы должны стоять подряд
  const prog = find('tener', (e) => e.t === 'prog' && e.p === 3);
  const pb = ph.phraseBank(prog, 'tener');
  const broken = pb.answer.filter((w) => w !== 'teniendo').concat('teniendo');
  assert.equal(ph.checkBuilt(broken, pb, prog, 'tener').status, 'wrong');
});

test('Ввод фразы: оценивается форма глагола', () => {
  const ok = ph.checkPhrase('mis padres tienen una casa en el pueblo', tienen, 'tener');
  assert.deepEqual([ok.status, ok.exact, ok.attempted, ok.expected], ['correct', true, 'tienen', 'tienen']);
  // Другие слова вокруг — не ошибка
  const free = ph.checkPhrase('Mis padres tienen una casa en la aldea', tienen, 'tener');
  assert.equal(free.status, 'correct');
  assert.equal(free.exact, false);
  // …даже если совпал только глагол: тот же смысл можно передать иначе
  const own = ph.checkPhrase('Los papás míos tienen su vivienda allá', tienen, 'tener');
  assert.deepEqual([own.status, own.partial, own.formExact], ['correct', false, true]);
  assert.ok(free.words.some((w) => w.w === 'pueblo' && !w.ok));
  // Только глагол — фраза не переведена
  const bare = ph.checkPhrase('tienen', tienen, 'tener');
  assert.equal(bare.status, 'accent');
  assert.equal(bare.partial, true);
  assert.match(tr(bare.note), /не полностью/);
  assert.equal(ph.checkPhrase('Mis padres tienen', tienen, 'tener').status, 'accent');
  assert.equal(ph.checkPhrase('Mis padres tienen una casa', tienen, 'tener').status, 'correct');
  // Другое лицо
  const p = ph.checkPhrase('Mis padres tiene una casa en el pueblo', tienen, 'tener');
  assert.equal(p.status, 'wrong', '«родители» — не обращение, единственное число здесь ошибка');
  assert.match(tr(p.note), /Ud\./);
  // Обращение на «вы»: usted, vosotros, ustedes по-русски не различить — это не ошибка, а уточнение
  for (const [form, q] of [['podéis', 4], ['pueden', 5]]) {
    const y = ph.checkPhrase(`¿${form} repetir la pregunta, por favor?`, puede, 'poder');
    assert.deepEqual([y.status, y.person, y.attempted], ['person', q, form]);
  }
  assert.equal(ph.checkPhrase('¿Puedes repetir la pregunta, por favor?', puede, 'poder').status, 'wrong', '«ты» вместо «вы» — ошибка');
  const impUd = find('ser', (e) => e.t === 'imp' && e.p === 2);
  assert.equal(ph.checkPhrase(ph.phraseText(impUd).replace(/sea/i, 'sed'), impUd, 'ser').status, 'person', 'повелительное: «будьте» — и usted, и vosotros');
  const w = ph.checkPhrase('Mis padres tenemos una casa en el pueblo', tienen, 'tener');
  assert.equal(w.status, 'wrong');
  assert.match(tr(w.note), /nosotros/);
  assert.equal(w.attempted, 'tenemos');
  // Другое время
  const t = ph.checkPhrase('Mis padres tenían una casa en el pueblo', tienen, 'tener');
  assert.equal(t.status, 'wrong');
  assert.match(tr(t.note), /Imperfecto/i);
  // Перерегуляризация и опечатка
  const reg = ph.checkPhrase('Mis padres tenen una casa en el pueblo', tienen, 'tener');
  assert.equal(reg.status, 'wrong');
  assert.equal(reg.attempted, 'tenen');
  // Нет глагола вовсе
  const none = ph.checkPhrase('mis padres una casa en el pueblo', tienen, 'tener');
  assert.equal(none.status, 'wrong');
  assert.equal(none.attempted, '');
  assert.match(tr(none.note), /tener/);
  assert.equal(ph.checkPhrase('   ', tienen, 'tener').status, 'wrong');
  assert.equal(ph.checkPhrase('qwerty asdf', tienen, 'tener').status, 'wrong');
});

test('Ввод фразы: ударения, составные формы, отрицательный императив, две формы subjuntivo', () => {
  // habló без ударения — это hablo (presente, yo): ударение меняет смысл
  const strip = (w) => w.normalize('NFD').replace(/\u0301/g, '');
  const [pInf, pret] = Object.entries(EXAMPLES).flatMap(([inf, l]) => l.map((e) => [inf, e]))
    .find(([inf, e]) => e.t === 'indef' && e.p === 2 && conjugate(inf).T.pres[0].includes(strip(ph.phraseForm(e).toLowerCase())));
  const form = ph.phraseForm(pret);
  const noAcc = ph.checkPhrase(ph.phraseText(pret).replace(form, strip(form)), pret, pInf);
  assert.equal(noAcc.status, 'wrong');
  assert.match(tr(noAcc.note), /Ударение меняет смысл/);
  const fut = find('hablar', (e) => e.t === 'fut' && e.p === 0);
  const futNo = ph.phraseText(fut).replace('hablaré', 'hablare');
  assert.equal(ph.checkPhrase(futNo, fut, 'hablar').status, 'accent');
  assert.equal(ph.checkPhrase(futNo, fut, 'hablar', { accentMode: 'strict' }).status, 'wrong');

  const perf = find('hablar', (e) => e.t === 'perf' && e.p === 1);
  const r = ph.checkPhrase(ph.phraseText(perf), perf, 'hablar');
  assert.equal(r.attempted, 'has hablado', 'составная форма целиком, а не «has»');
  const wrongAux = ph.checkPhrase(ph.phraseText(perf).replace(/has hablado/i, 'ha hablado'), perf, 'hablar');
  assert.equal(wrongAux.attempted, 'ha hablado');
  assert.notEqual(wrongAux.status, 'correct');

  const neg = find('ser', (e) => e.t === 'impneg' && e.p === 1);
  const n = ph.checkPhrase(ph.phraseText(neg), neg, 'ser');
  assert.deepEqual([n.status, n.exact, n.expected], ['correct', true, 'no seas']);

  const subj = find('hablar', (e) => e.t === 'subjimp');
  const [ra, se] = conjugate('hablar').T.subjimp[subj.p];
  const inEx = ph.phraseForm(subj).toLowerCase();
  const other = inEx === ra ? se : ra;
  const alt = ph.checkPhrase(ph.phraseText(subj).replace(new RegExp(inEx, 'i'), other), subj, 'hablar');
  assert.deepEqual([alt.status, alt.exact, alt.expected], ['correct', true, other], 'вторая форма (-ra / -se) тоже верна');

  const refl = find('levantarse', (e) => e.t === 'pres' && e.p === 0);
  assert.equal(ph.checkPhrase(ph.phraseText(refl), refl, 'levantarse').attempted, 'me levanto');
  assert.equal(ph.checkPhrase(ph.phraseText(refl).replace('me levanto', 'levanto'), refl, 'levantarse').status, 'wrong');
});

test('Расписание: фразы — только зрелым карточкам, лицо берётся из примера; длинные фразы не собираются', () => {
  sch.introduceVerb('tener');
  const it = { kind: 'c', id: 'c:tener:pres', inf: 'tener', tense: 'pres', retry: 0 };
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(sch.chooseExercise({ ...it, isNew: true }).ex);
  assert.deepEqual([...seen], ['choice'], 'новая карточка — как раньше');
  store.state.cards[it.id] = { s: 10, d: 5, due: Date.now() - 1, last: Date.now() - 86400000 * 10, reps: 5, lapses: 0 };
  const got = {};
  for (let i = 0; i < 600; i++) {
    const c = sch.chooseExercise(it);
    got[c.ex] = (got[c.ex] || 0) + 1;
    if (c.ex === 'build' || c.ex === 'translate') {
      assert.equal(c.example.t, 'pres');
      assert.equal(c.p, c.example.p);
      if (c.ex === 'build') assert.ok(ph.canBuild(c.example));
    }
  }
  assert.ok(got.build > 10 && got.translate > 10, JSON.stringify(got));
  store.state.settings.ex.build = false;
  store.state.settings.ex.translate = false;
  for (let i = 0; i < 300; i++) assert.ok(!['build', 'translate'].includes(sch.chooseExercise(it).ex), 'выключены в настройках');
  store.state.settings.ex.build = true;
  store.state.settings.ex.translate = true;

  for (let i = 0; i < 50; i++) {
    const c = sch.choosePracticeExercise({ ...it, practice: true, exChoices: ['build'] });
    assert.equal(c.ex, 'build');
    assert.ok(ph.canBuild(c.example));
  }
  const long = Object.values(EXAMPLES).flat().find((e) => !ph.canBuild(e));
  assert.ok(ph.phraseWords(ph.phraseText(long)).length > ph.BUILD_MAX_WORDS);
  // На целую фразу времени больше: 30 секунд — ещё не «с трудом»
  assert.equal(sch.gradeFor({ status: 'correct', ms: 30000, slowMs: 50000 }), 3);
  assert.equal(sch.gradeFor({ status: 'correct', ms: 60000, slowMs: 50000 }), 2);
});

test('Старый прогресс: новые упражнения включены, остальное без изменений', () => {
  const raw = JSON.parse(readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8'));
  const s = store.parseImport(JSON.stringify(raw));
  assert.equal(s.settings.ex.build, true);
  assert.equal(s.settings.ex.translate, true);
  assert.deepEqual(s.cards, raw.cards);
  assert.deepEqual(s.verbs, raw.verbs);
  const off = store.parseImport(JSON.stringify({ ...raw, settings: { ...raw.settings, ex: { ...raw.settings.ex, cloze: false } } }));
  assert.equal(off.settings.ex.cloze, false, 'выключенное раньше остаётся выключенным');
});
