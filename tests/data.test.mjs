// Тесты данных на языке ученика: значения глаголов, переводы примеров, теория, правило перевода фраз
// (js/data/lang.js, js/data/i18n/*.<язык>.js) и испанская часть, общая для всех языков.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT, jsFiles, read, scan } from './lib/source.mjs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { visibilityState: 'visible' };

const { VERBS } = await import('../js/data/verbs.js');
const { TENSES } = await import('../js/data/tenses.js');
const { EXAMPLES, EXAMPLE_COUNT, EXAMPLES_HASH } = await import('../js/data/examples.js');
const { LOCALES } = await import('../js/locales/index.js');
const lang = await import('../js/data/lang.js');
const { validateAll, validateLang, dataLangs, pendingLangs, registeredLangs, scriptProblem } = await import('../tools/validate-i18n.mjs');
const { buildExamples } = await import('../tools/build-examples.mjs');
const { examplesHash } = await import('../tools/examples-plan.mjs');

const CYR = /[Ѐ-ӿ]/;
const ALL = Object.values(EXAMPLES).flat();

test('Без загрузки языка данных нет: обращение к ним — ошибка, а не пустые строки', async () => {
  // Отдельный экземпляр модуля: в этом файле язык ещё не загружен
  const fresh = await import('../js/data/lang.js?not-loaded');
  assert.equal(fresh.dataLang(), null);
  assert.throws(() => fresh.meaning('ser'), /not loaded/);
  assert.throws(() => fresh.exampleTr(ALL[0]), /not loaded/);
  assert.throws(() => fresh.tenseText('pres'), /not loaded/);
  assert.throws(() => fresh.phraseRule(), /not loaded/);
});

test('Загрузка языка в Node: те же файлы, что в браузере; неизвестный язык не меняет текущий', async () => {
  assert.equal(await lang.setDataLang('ru'), 'ru');
  assert.equal(lang.dataLang(), 'ru');
  assert.deepEqual(lang.dataFiles('ru'), ['js/data/i18n/verbs.ru.js', 'js/data/i18n/tenses.ru.js', 'js/data/i18n/examples.ru.js', 'js/data/i18n/phrase.ru.js']);
  for (const f of lang.dataFiles('ru')) assert.ok(existsSync(join(ROOT, f)), f);
  await assert.rejects(lang.setDataLang('xx'));
  await assert.rejects(lang.setDataLang('../locales/ru'));
  assert.equal(lang.dataLang(), 'ru');
  assert.equal(lang.meaning('ser'), 'быть (суть, характеристика)');
});

// Язык из LOCALES обязан быть полным; язык, которого там нет, может лежать в дереве недоделанным —
// его проверяет node tools/validate-i18n.mjs <код>, а тестам он не мешает
const LANGS = Object.keys(LOCALES);
const OTHERS = LANGS.filter((c) => c !== 'ru');

test('Каждый язык интерфейса — с полными данными и словарём (node tools/validate-i18n.mjs)', async () => {
  for (const code of LANGS) assert.ok(dataLangs().includes(code), code);
  assert.deepEqual(registeredLangs(), [...LANGS].sort());
  assert.deepEqual(await validateAll(), []);
});

test('Языки в работе: найдены в дереве, но в проверку по умолчанию не входят', async () => {
  const pending = pendingLangs();
  assert.ok(pending.every((c) => !LOCALES[c] && dataLangs().includes(c)));
  // Правила перевода фраз новых языков уже лежат в дереве
  for (const c of ['uk', 'de', 'fr', 'it', 'pl', 'pt-BR']) assert.ok(dataLangs().includes(c), c);
  // Явный запрос проверяет язык целиком: несуществующий язык — ошибки, а не падение
  const none = await validateLang('xx');
  assert.ok(none.some((e) => /нет файлов/.test(e)) && none.some((e) => /нет словаря/.test(e)), none.join('\n'));
});

test('Все глаголы со значением, все примеры с переводом, теория по всем временам', async () => {
  await lang.setDataLang('ru');
  assert.equal(VERBS.length, 392);
  for (const v of VERBS) assert.ok(lang.meaning(v.inf), v.inf);
  assert.equal(ALL.length, 6153);
  assert.equal(EXAMPLE_COUNT, ALL.length);
  const tr = new Set();
  for (const ex of ALL) {
    const s = lang.exampleTr(ex);
    assert.ok(s && !/[[\]]/.test(s), ex.es);
    tr.add(ex);
  }
  assert.equal(tr.size, ALL.length);
  assert.equal(lang.exampleTr({ ...ALL[0] }), undefined, 'перевод — только у примеров из js/data/examples.js');
  assert.equal(TENSES.length, 16);
  for (const T of TENSES) {
    const x = lang.tenseText(T.id);
    assert.equal(x.use.length, T.use.length, T.id);
    assert.equal(x.markers.length, T.markers.length, T.id);
    assert.equal(x.why.length, T.frames.length, T.id);
    x.use.forEach((u, i) => assert.equal(u.es, T.use[i], T.id));
  }
});

test('Маркеры: «испанское слово — перевод», пояснение к слову — в скобках', async () => {
  await lang.setDataLang('ru');
  assert.equal(lang.tenseText('pres').markers[0], 'siempre — всегда');
  assert.equal(lang.tenseText('prog').markers[0], 'ahora (mismo) — прямо сейчас');
  assert.equal(lang.tenseText('subj').markers[6], 'cuando (о будущем) — когда');
  assert.equal(lang.tenseText('subjimp').markers[0], 'si (нереальное) — если бы');
  assert.equal(lang.tenseText('subjplusc').markers[0], 'si (о прошлом) — если бы тогда');
});

test('Одинаковые значения у разных глаголов — только там, где они одинаковы и в русском', async () => {
  // Упражнение «значение: выбор» считает одинаковые значения одним ответом: иначе вариант-ловушка неотличим от верного
  const parse = async (code) => new Map((await import(`../js/data/i18n/verbs.${code}.js`)).default.trim().split('\n').map((l) => l.split('|')));
  const ru = await parse('ru');
  for (const code of OTHERS) {
    const m = await parse(code);
    assert.deepEqual([...m.keys()], [...ru.keys()], `${code}: тот же порядок глаголов`);
    const by = new Map();
    for (const [inf, s] of m) by.set(s, [...(by.get(s) || []), inf]);
    for (const [s, infs] of by) {
      if (infs.length > 1) assert.ok(infs.every((x) => ru.get(x) === ru.get(infs[0])), `${code}: «${s}» — ${infs.join(', ')}`);
    }
  }
});

test('Данные всех языков: теория той же формы, что у русского, значения и переводы — своим алфавитом', async () => {
  const { default: ru } = await import('../js/data/i18n/tenses.ru.js');
  for (const code of OTHERS) {
    const { default: x } = await import(`../js/data/i18n/tenses.${code}.js`);
    for (const T of TENSES) {
      for (const k of ['use', 'irr', 'markers', 'tips', 'why']) assert.equal(x[T.id][k].length, ru[T.id][k].length, `${code}: ${T.id}.${k}`);
      for (const s of JSON.stringify(x[T.id]).match(/"(?:[^"\\]|\\.)*"/g)) assert.equal(scriptProblem(code, JSON.parse(s)), null, `${code}: ${T.id}: ${s}`);
    }
    const verbs = (await import(`../js/data/i18n/verbs.${code}.js`)).default;
    assert.equal(scriptProblem(code, verbs), null, `${code}: значения глаголов`);
    const tr = (await import(`../js/data/i18n/examples.${code}.js`)).default;
    assert.equal(scriptProblem(code, tr), null, `${code}: переводы примеров`);
  }
});

test('Английские данные: названия времён как в учебниках, значения в форме «to …»', async () => {
  const { default: en } = await import('../js/data/i18n/tenses.en.js');
  // Названия времён — как в английских учебниках испанского
  assert.equal(en.indef.name, 'Preterite (simple past)');
  assert.equal(en.imperf.name, 'Imperfect');
  assert.equal(en.subj.name, 'Present subjunctive');
  const verbs = (await import('../js/data/i18n/verbs.en.js')).default.trim().split('\n').map((l) => l.split('|'));
  const noTo = verbs.filter(([, m]) => !m.startsWith('to ')).map(([inf]) => inf);
  assert.deepEqual(noTo, ['poder', 'haber', 'deber'], 'модальные и вспомогательный — без «to»');
  assert.ok(!CYR.test(verbs.flat().join(' ')));
});

test('Файлы примеров собраны из текущих исходников data-src/examples', () => {
  // Только языки интерфейса: перевод языка в работе может быть недописан
  const { files, errors } = buildExamples({ langs: OTHERS });
  assert.deepEqual(errors, []);
  // Переводы примеров — у каждого языка интерфейса (другие языки из data-src/i18n собираются, только когда переведено всё)
  assert.deepEqual(Object.keys(files).sort(), ['js/data/examples.js', ...LANGS.map((c) => `js/data/i18n/examples.${c}.js`)].sort());
  for (const [path, text] of Object.entries(files)) assert.ok(read(path) === text, `${path} устарел: node tools/build-examples.mjs`);
  assert.equal(examplesHash(EXAMPLES), EXAMPLES_HASH);
});

test('Испанская часть данных без кириллицы; текст на языке ученика — только в файлах с кодом языка', () => {
  const found = [];
  for (const f of jsFiles('js/data')) {
    if (f.startsWith('js/data/i18n/')) {
      // js/data/i18n/<файл>.<язык>.js, <файл> — из DATA_FILES
      const m = f.match(/^js\/data\/i18n\/(\w+)\.([a-z]{2,3}(?:-[A-Z]{2})?)\.js$/);
      assert.ok(m && lang.DATA_FILES.includes(m[1]), `${f}: имя файла языка`);
      continue;
    }
    scan(read(f)).code.split('\n').forEach((l, i) => {
      if (CYR.test(l)) found.push(`${f}:${i + 1}: ${l.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(found, []);
});

test('sw.js кэширует те же файлы языка, что загружает js/data/lang.js, и не удаляет общие', () => {
  // sw.js — обычный скрипт: выполняем его в отдельном контексте и достаём списки и проверку «файл другого языка»
  const src = readFileSync(join(ROOT, 'sw.js'), 'utf8') + '\n;globalThis.__sw = { FILES, LANG_FILES, otherLang };';
  const ctx = vm.createContext({ self: { addEventListener: () => {} }, location: { href: 'https://x.test/app/sw.js' }, URL });
  new vm.Script(src).runInContext(ctx);
  const { FILES, LANG_FILES, otherLang } = ctx.__sw;
  for (const code of ['ru', 'en', 'uk', 'de', 'fr', 'it', 'pl', 'pt-BR']) {
    assert.deepEqual([...LANG_FILES(code)], [`js/locales/${code}.js`, ...lang.dataFiles(code)]);
    for (const f of FILES) assert.equal(otherLang(`https://x.test/app/${f}`, code), false, `${f} остаётся в кэше при языке ${code}`);
    for (const f of LANG_FILES(code)) assert.equal(otherLang(`https://x.test/app/${f}`, code), false, f);
  }
  assert.equal(otherLang('https://x.test/app/js/data/i18n/examples.ru.js', 'en'), true);
  assert.equal(otherLang('https://x.test/app/js/locales/de.js', 'pt-BR'), true);
  assert.equal(otherLang('https://x.test/app/js/locales/ru.js', 'en'), false, 'русский словарь общий');
  assert.equal(otherLang('https://x.test/app/js/data/i18n/verbs.pt-BR.js', 'pt-BR'), false);
  assert.equal(otherLang('https://x.test/app/js/data/i18n/verbs.pt-BR.js', 'uk'), true);
  assert.equal(otherLang('https://x.test/app/js/typography.js', 'fr'), false);
});

test('Хранилище, журнал и синхронизация не читают данные языка ученика', () => {
  for (const f of ['js/store.js', 'js/log.js', 'js/sync.js', 'js/backup.js']) {
    assert.ok(!/data\/(lang|i18n)/.test(scan(read(f)).code), f);
  }
});

test('В прогресс, журнал и файл экспорта не попадает текст на языке ученика', async () => {
  await lang.setDataLang('ru');
  const store = await import('../js/store.js');
  const sch = await import('../js/scheduler.js');
  const { logRange } = await import('../js/log.js');
  for (const inf of ['hablar', 'tener', 'poder']) {
    sch.introduceVerb(inf);
    sch.record({ kind: 'm', id: sch.idM(inf), inf, ex: 'm-choice-es', retry: 0, step: 0 }, 3, 2000);
    const it = { kind: 'c', id: sch.idC(inf, 'pres'), inf, tense: 'pres', retry: 0, step: 0 };
    for (let i = 0; i < 20; i++) {
      const c = sch.chooseExercise(it);
      sch.record({ ...it, ex: c.ex, p: c.p }, i % 2 ? 3 : 1, 3000);
    }
  }
  assert.ok((await logRange()).length > 0);
  const out = await store.exportFile();
  assert.match(out, /"log":/);
  assert.ok(!CYR.test(out), 'экспорт и копия в облаке — без перевода');
});
