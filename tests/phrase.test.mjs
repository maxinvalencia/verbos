// Тесты перевода фраз: сборка из слов и ввод целиком (без браузера).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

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

test('Пример с пропуском: «вы» без usted/vosotros/ustedes в испанской фразе — один раз просим лицо', () => {
  // «¿Cuánto [gastáis] en comida al mes?» — «Сколько вы тратите на еду в месяц?»: по переводу не различить
  const gast = find('gastar', (e) => e.t === 'pres' && e.p === 4 && /^¿Cuánto \[gastáis\]/.test(e.es));
  assert.equal(ph.clozeYouPerson('gastan', gast, 'gastar'), 5);
  assert.equal(ph.clozeYouPerson('gasta', gast, 'gastar'), 2);
  assert.equal(ph.clozeYouPerson('gastais', gast, 'gastar'), null, 'верная форма без ударения — не про лицо');
  assert.equal(ph.clozeYouPerson('gastáis', gast, 'gastar'), null);
  assert.equal(ph.clozeYouPerson('gastas', gast, 'gastar'), null, '«ты» по-русски различается: это ошибка');
  assert.equal(ph.clozeYouPerson('gastamos', gast, 'gastar'), null);
  // Обращение названо в испанской фразе — лицо видно и без перевода
  assert.match(puede.es, /usted/);
  assert.equal(ph.clozeYouPerson('podéis', puede, 'poder'), null);
});

// Английское правило: «you» — это и tú, и usted, и vosotros, и ustedes
const { default: enRule } = await import('../js/data/i18n/phrase.en.js');
const { default: ruRule } = await import('../js/data/i18n/phrase.ru.js');

test('Правило для английского: you, your, yourself — обращение; young, youth и he, they — нет', () => {
  assert.deepEqual(enRule.youGroups, [[1, 2, 4, 5]]);
  for (const s of ['Can you repeat the question, please?', 'You’re late again.', 'Is this your book?', 'Do it yourselves.',
    'That one is yours.', 'See y’all tomorrow!', 'I hope you slept well.', 'YOU did it.']) {
    assert.ok(enRule.youRe.test(s), s);
  }
  for (const s of ['My parents have a house in the village.', 'The young man is my brother.', 'In my youth I played soccer.',
    'They said he would come.', 'Bayou country', 'We know what to do.']) {
    assert.ok(!enRule.youRe.test(s), s);
  }
});

test('Английский перевод: tú тоже не отличить от usted, vosotros, ustedes; «he» и «they» различаются', () => {
  const tienes = find('tener', (e) => e.t === 'subj' && e.p === 1);
  const rule = enRule;
  assert.deepEqual(ph.youAlternatives(tienes, { rule, text: 'I hope you have a good trip, Sofía.' }), [2, 4, 5]);
  assert.deepEqual(ph.youAlternatives(puede, { rule, text: 'Can you repeat the question, please?' }), [1, 4, 5]);
  assert.deepEqual(ph.youAlternatives(tienen, { rule, text: 'My parents have a house in the village.' }), [], 'не обращение');
  const he = find('hablar', (e) => e.t === 'pres' && e.p === 2);
  assert.deepEqual(ph.youAlternatives(he, { rule, text: 'He speaks three languages.' }), []);
  // Повелительное наклонение — обращение и без «you»
  const imp = find('tener', (e) => e.t === 'imp' && e.p === 1);
  assert.deepEqual(ph.youAlternatives(imp, { rule, text: 'Pablo, be careful with the dog.' }), [2, 4, 5]);
  // Русское правило: «ты» различается, «вы» — нет
  assert.deepEqual(ph.youAlternatives(tienes, { rule: ruRule, text: 'София, надеюсь, ты хорошо съездишь.' }), []);
  assert.deepEqual(ph.youAlternatives(puede, { rule: ruRule, text: 'Вы можете повторить вопрос, пожалуйста?' }), [4, 5]);
});

// Лица 2 и 5 — это и usted / ustedes, и él / ellos: «you», «вы» в переводе бывают и при глаголе третьего лица
const byEs = (inf, re) => find(inf, (e) => re.test(e.es));
const hermana = byEs('estudiar', /^Baja la música, que tu hermana \[está estudiando\]/);
const coger = byEs('coger', /^¿Usted \[cogería\] el tren/);
const padres = byEs('estar', /^Mis padres \[estarían\] encantados de conoceros/);
const perro = byEs('molestar', /^Señor, su perro \[está molestando\]/);

test('Лица 2 и 5: обращение — только если испанская фраза называет usted / ustedes', () => {
  const en = { rule: enRule };
  assert.deepEqual(ph.youAlternatives(hermana, { ...en, text: 'Turn the music down, your sister is studying.' }), [], 'подлежащее — tu hermana');
  assert.deepEqual(ph.youAlternatives(coger, { ...en, text: 'Would you take the train or the plane to Seville?' }), [1, 4, 5]);
  assert.deepEqual(ph.youAlternatives(perro, { ...en, text: 'Sir, your dog is bothering the customers.' }), []);
  const cat = byEs('robar', /el gato lo \[robará\]/);
  assert.deepEqual(ph.youAlternatives(cat, { ...en, text: 'If you leave the ham on the table, the cat will steal it.' }), []);
  // По-русски — то же для «вы»
  const ru = { rule: ruRule };
  assert.deepEqual(ph.youAlternatives(padres, { ...ru, text: 'Мои родители были бы рады с вами познакомиться.' }), []);
  assert.deepEqual(ph.youAlternatives(perro, { ...ru, text: 'Сеньор, ваша собака мешает посетителям.' }), []);
  assert.deepEqual(ph.youAlternatives(coger, { ...ru, text: 'Вы бы поехали в Севилью на поезде или полетели на самолёте?' }), [4, 5]);
  // Повелительное наклонение и лица 1, 4 — как раньше
  const imp = find('ser', (e) => e.t === 'imp' && e.p === 2 && !/usted/i.test(e.es));
  assert.deepEqual(ph.youAlternatives(imp, { ...en, text: 'Sir, be patient, the doctor will be here soon.' }), [1, 4, 5]);
});

test('Русский: «вы» при глаголе третьего лица — ошибка, а не уточнение лица', () => {
  assert.equal(ph.checkPhrase(ph.phraseText(padres).replace('estarían', 'estaríais'), padres, 'estar').status, 'wrong');
  assert.equal(ph.clozeYouPerson('estaríais', padres, 'estar'), null);
  const wrongP = ph.checkPhrase(ph.phraseText(coger).replace('cogería', 'cogerían'), coger, 'coger');
  assert.deepEqual([wrongP.status, wrongP.person], ['person', 5], 'настоящее обращение — как раньше');
});

// Все примеры: сколько фраз лица 2 и 5 (не повелительное наклонение) считаются обращением на каждом языке интерфейса
const { IMPERATIVE } = await import('../js/data/tenses.js');
const { exampleIndex } = await import('../js/data/examples.js');
const { LOCALES } = await import('../js/locales/index.js');
const FORMAL = /(^|[^\p{L}])(usted|ustedes|uds?)(?![\p{L}])/iu;
for (const code of Object.keys(LOCALES)) {
  test(`Все примеры (${code}): обращение в лицах 2 и 5 — только с usted / ustedes в испанской фразе`, async () => {
    const tr = (await import(`../js/data/i18n/examples.${code}.js`)).default.split('\n');
    const { default: rule } = await import(`../js/data/i18n/phrase.${code}.js`);
    const found = [];
    for (const list of Object.values(EXAMPLES)) {
      for (const ex of list) {
        if (![2, 5].includes(ex.p) || IMPERATIVE.has(ex.t)) continue;
        if (!ph.youAlternatives(ex, { rule, text: tr[exampleIndex(ex)] }).length) continue;
        found.push(ex.es);
        assert.match(ex.es.replace(/\[.*?\]/g, ' '), FORMAL, `${ex.es} — ${tr[exampleIndex(ex)]}`);
      }
    }
    // Без youRe обращением считаются все такие фразы группы (их 21); с youRe — те, где обращение видно в переводе
    assert.ok(found.length <= 25, `${found.length} обращений`);
    if (rule.youGroups.flat().some((p) => [2, 5].includes(p))) assert.ok(found.length > 0, 'обращения есть');
  });
}

// Правило каждого языка (js/data/i18n/phrase.<язык>.js): какие «вы» перевод не различает.
// Ожидания — таблица групп, а не переводы примеров: правило проверяется до того, как переведены примеры.
// Без youRe перевод не читается, поэтому text здесь — нарочно пустой.
const GROUPS = {
  ru: [[2, 4, 5]],
  en: [[1, 2, 4, 5]],
  uk: [[2, 4, 5]],
  de: [[2, 5]],
  fr: [[2, 4, 5]],
  it: [[4, 5]],
  pl: [[2, 5]],
  'pt-BR': [[1, 2], [4, 5]],
};
// Альтернативы лица p — остальные лица его группы
const expectAlt = (groups, p) => (groups.find((g) => g.includes(p)) || []).filter((q) => q !== p);
const sample = {
  imp: [1, 2, 4, 5].map((p) => Object.values(EXAMPLES).flat().find((e) => e.t === 'imp' && e.p === p)),
  impneg: [1, 2, 4, 5].map((p) => Object.values(EXAMPLES).flat().find((e) => e.t === 'impneg' && e.p === p)),
  // Не повелительное: tú и vosotros — всегда обращение
  tu: find('tener', (e) => e.t === 'subj' && e.p === 1),
  vos: byEs('gastar', /^¿Cuánto \[gastáis\]/),
  // usted / ustedes названы в испанской фразе
  usted: coger,
  ustedes: byEs('cantar', /^¿\[Cantarían\] ustedes/),
};
// Третье лицо: «Mis padres [tienen]…», «…tu hermana [está estudiando]», «Señor, su perro [está molestando]…»
const third = () => [tienen, hermana, perro, find('hablar', (e) => e.t === 'pres' && e.p === 2 && !FORMAL.test(e.es))];

for (const [code, groups] of Object.entries(GROUPS)) {
  test(`Правило перевода фраз (${code}): группы обращений ${JSON.stringify(groups)}`, async () => {
    const { default: rule } = await import(`../js/data/i18n/phrase.${code}.js`);
    assert.deepEqual(rule.youGroups, groups);
    if (!['ru', 'en'].includes(code)) assert.ok(!('youRe' in rule), 'перевод не читается: подлежащее часто опущено');
    // Для ru и en перевод читается: подставляем текст с обращением, чтобы проверялась сама таблица
    // (и вежливое «Sie», «Proszę» для немецкого и польского: без него повелительное ustedes читается как «ihr», «wy» —
    // проверяется отдельно)
    const text = { ru: 'Вы …', en: 'You …', de: '… Sie …', pl: 'Proszę …' }[code] ?? '';
    const alt = (ex) => ph.youAlternatives(ex, { rule, text });
    for (const ex of [...sample.imp, ...sample.impneg]) {
      assert.ok(ex, 'пример повелительного наклонения есть');
      assert.deepEqual(alt(ex), expectAlt(groups, ex.p), `повелительное, лицо ${ex.p}: ${ex.es}`);
    }
    for (const ex of [sample.tu, sample.vos, sample.usted, sample.ustedes]) {
      assert.deepEqual(alt(ex), expectAlt(groups, ex.p), `лицо ${ex.p}: ${ex.es}`);
    }
    for (const ex of third()) assert.deepEqual(alt(ex), [], `третье лицо: ${ex.es}`);
    // Лицо примера и альтернативы — одна группа: из каждой альтернативы видна та же группа
    for (const g of groups) for (const p of g) for (const q of expectAlt(groups, p)) assert.ok(expectAlt(groups, q).includes(p));
  });
}

test('Правило без youRe: перевод примера не читается, третье лицо без usted — не обращение', () => {
  const rule = { youGroups: [[2, 5]] };
  const text = { get length() { throw new Error('перевод прочитан'); } };
  // text, который нельзя прочитать: правило не должно к нему обращаться
  assert.deepEqual(ph.youAlternatives(sample.usted, { rule, text }), [5]);
  assert.deepEqual(ph.youAlternatives(he(), { rule, text }), []);
  // Перевод ученика не загружен как нужный язык — правило без youRe его и не спрашивает
  assert.deepEqual(ph.youAlternatives(sample.ustedes, { rule }), [2]);
  assert.deepEqual(ph.youGroup({ youGroups: [[1, 2], [4, 5]] }, 4), [4, 5]);
  assert.deepEqual(ph.youGroup({ youGroups: [[1, 2], [4, 5]] }, 0), []);
});
function he() {
  return find('hablar', (e) => e.t === 'pres' && e.p === 2 && !FORMAL.test(e.es));
}

// Полная проверка на английских переводах примеров — когда они собраны (node tools/build-examples.mjs)
const EN_BUILT = existsSync(new URL('../js/data/i18n/examples.en.js', import.meta.url));
test('Перевод фраз с английского: обращение «you» — уточнение лица, а не ошибка', { skip: !EN_BUILT && 'js/data/i18n/examples.en.js ещё не собран' }, async () => {
  await setDataLang('en');
  try {
    // Каждый пример с tú, usted, vosotros, ustedes в английском переводе — обращение «you» или повелительное наклонение
    for (const [inf, list] of Object.entries(EXAMPLES)) {
      for (const ex of list) if (ex.p === 1) assert.deepEqual(ph.youAlternatives(ex), [2, 4, 5], `${inf}: ${ex.es} — ${exampleTr(ex)}`);
    }
    const tienes = find('tener', (e) => e.t === 'subj' && e.p === 1 && !/\btú\b/.test(e.es));
    const text = ph.phraseText(tienes);
    const ud = ph.checkPhrase(text.replace(/tengas/i, 'tenga'), tienes, 'tener');
    assert.deepEqual([ud.status, ud.person], ['person', 2]);
    assert.equal(ph.checkPhrase(text.replace(/tengas/i, 'tengamos'), tienes, 'tener').status, 'wrong', 'nosotros — не «you»');
    assert.equal(ph.clozeYouPerson('tengáis', tienes, 'tener'), 4);
    const all = new Set();
    for (let i = 0; i < 60; i++) ph.phraseBank(tienes, 'tener').extra.forEach((w) => all.add(w));
    assert.ok(!all.has('tenga') && !all.has('tengáis') && !all.has('tengan'), [...all].join(' '));
    // «My parents» — не обращение и по-английски
    assert.equal(ph.checkPhrase('Mis padres tiene una casa en el pueblo', tienen, 'tener').status, 'wrong');
    // Usted по-английски не видно: tú вместо usted — уточнение лица
    const cog = ph.checkPhrase(ph.phraseText(coger).replace('cogería', 'cogerías'), coger, 'coger');
    assert.deepEqual([cog.status, cog.person], ['person', 1]);
    // «…your sister is studying»: подлежащее — tu hermana, tú-форма — ошибка и годится в лишние плитки
    assert.match(exampleTr(hermana), /\byour sister\b/);
    assert.equal(ph.checkPhrase(ph.phraseText(hermana).replace('está estudiando', 'estás estudiando'), hermana, 'estudiar').status, 'wrong');
    assert.equal(ph.clozeYouPerson('estás estudiando', hermana, 'estudiar'), null);
    assert.equal(ph.clozeYouPerson('cogerías', coger, 'coger'), null, 'usted названо в испанской фразе');
    const tiles = new Set();
    for (let i = 0; i < 200; i++) ph.phraseBank(hermana, 'estudiar').extra.forEach((w) => tiles.add(w));
    assert.ok(tiles.has('estás'), [...tiles].join(' '));
  } finally {
    await setDataLang('ru');
  }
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

// Немецкий: «Sie» — usted и ustedes; ustedes детям и друзьям переведено на «ihr», и это читается как vosotros
const { default: deRule } = await import('../js/data/i18n/phrase.de.js');

test('Немецкий перевод: просьба с «Sie» — usted / ustedes, без «Sie» к нескольким людям — ещё и vosotros', () => {
  const rule = deRule;
  assert.deepEqual(rule.youGroups, [[2, 5]]);
  const ninos = byEs('jugar', /^Niños, no \[jueguen\] cerca de la carretera/);
  assert.equal(ninos.p, 5);
  assert.deepEqual(ph.youAlternatives(ninos, { rule, text: 'Kinder, spielt nicht in der Nähe der Straße, das ist gefährlich.' }), [4]);
  assert.deepEqual(ph.youAlternatives(ninos, { rule, text: 'Kinder, spielen Sie nicht in der Nähe der Straße.' }), [2]);
  // «sie» со строчной — «они», «её»: не вежливое обращение
  assert.deepEqual(ph.youAlternatives(ninos, { rule, text: 'Kinder, lasst sie in Ruhe.' }), [4]);
  // usted в повелительном без «Sie» не бывает; лицо 2 правило не трогает
  const usted = byEs('venir', /^Señora Martín, \[venga\] a mi despacho/);
  assert.deepEqual(ph.youAlternatives(usted, { rule, text: 'Frau Martín, kommen Sie bitte um zehn in mein Büro.' }), [5]);
  // vosotros и tú по-немецки различаются всегда
  const vos = sample.imp[2];
  assert.equal(vos.p, 4);
  assert.deepEqual(ph.youAlternatives(vos, { rule, text: 'Habt Geduld.' }), []);
  assert.deepEqual(ph.youAlternatives(sample.imp[0], { rule, text: 'Hab Geduld.' }), []);
  // Вне повелительного наклонения formalRe не применяется
  assert.deepEqual(ph.youAlternatives(coger, { rule, text: 'Würden Sie den Zug oder das Flugzeug nach Sevilla nehmen?' }), [5]);
  assert.deepEqual(ph.youAlternatives(tienen, { rule, text: 'Meine Eltern haben ein Haus im Dorf.' }), []);
  // У языков без formalRe ничего не меняется
  assert.deepEqual(ph.youAlternatives(ninos, { rule: ruRule, text: 'Дети, не играйте у дороги, это опасно.' }), [2, 4]);
});

test('Польский перевод: «Proszę», «Niech państwo» — usted / ustedes, без них к нескольким людям — ещё и vosotros', async () => {
  const { default: rule } = await import('../js/data/i18n/phrase.pl.js');
  const ninos = byEs('jugar', /^Niños, no \[jueguen\] cerca de la carretera/);
  assert.deepEqual(ph.youAlternatives(ninos, { rule, text: 'Dzieci, nie bawcie się przy drodze, to niebezpieczne.' }), [4]);
  assert.deepEqual(ph.youAlternatives(ninos, { rule, text: 'Proszę nie bawić się przy drodze.' }), [2]);
  assert.deepEqual(ph.youAlternatives(ninos, { rule, text: 'Niech państwo nie stoją przy drodze.' }), [2]);
  // «panie» и «pani» — слова целиком: «panienki», «kompanie» вежливым обращением не считаются
  assert.ok(!rule.formalRe.test('Dziewczyny, nie rozmawiajcie tak głośno w kompanii.'));
  assert.ok(rule.formalRe.test('Panie Kowalski, niech pan wejdzie.'));
});

test('у ir среди лишних слов нет голых окончаний («ieron», «o»)', () => {
  const endings = new Set(['o', 'as', 'a', 'amos', 'áis', 'an', 'es', 'e', 'emos', 'éis', 'en', 'í', 'iste', 'ió', 'imos', 'isteis', 'ieron', 'ía', 'ías', 'íamos', 'íais', 'ían']);
  for (const inf of ['ir', 'irse']) {
    for (const ex of EXAMPLES[inf] || []) {
      for (let i = 0; i < 5; i++) {
        const bad = ph.phraseBank(ex, inf).extra.filter((w) => endings.has(w));
        assert.deepEqual(bad, [], `${inf}: ${ex.s}`);
      }
    }
  }
});
