// Тесты локализации: словарь, множественное число, подстановки, выбор языка и то,
// что в коде не осталось текста интерфейса мимо словаря.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { ROOT, jsFiles, read, scan } from './lib/source.mjs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
// Минимальный document: tn() создаёт элементы для <b>, <i> и т. п.
globalThis.document = {
  visibilityState: 'visible',
  createElement: (tag) => ({ tag, children: [], append(...a) { this.children.push(...a); } }),
};

const i18n = await import('../js/i18n.js');
const { t, tn, tr } = i18n;
const { default: ru } = await import('../js/locales/ru.js');
const { default: ruPhrase } = await import('../js/data/i18n/phrase.ru.js');

// Код вне словарей и данных: здесь не должно быть текста интерфейса
const CODE = jsFiles('js', ['js/locales', 'js/data']);

test('Кириллица в js/ только в комментариях (кроме js/locales и js/data)', () => {
  const found = [];
  for (const f of CODE) {
    const lines = scan(read(f)).code.split('\n');
    lines.forEach((l, i) => {
      if (/[Ѐ-ӿ]/.test(l)) found.push(`${f}:${i + 1}: ${l.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(found, [], 'строки интерфейса — в js/locales');
});

// Ключ словаря в коде — строковый литерал вида «раздел.имя», раздел — один из разделов словаря
const KEY = /^[a-z][\w-]*(\.[\w-]+)+$/i;
const keys = Object.keys(ru);
const sections = new Set(keys.map((k) => k.split('.')[0]));
const usedKeys = () => {
  const used = new Map();
  for (const f of CODE) {
    for (const s of scan(read(f)).strings) {
      if (!s.template && KEY.test(s.value) && sections.has(s.value.split('.')[0]) && !used.has(s.value)) used.set(s.value, `${f}:${s.line}`);
    }
  }
  return used;
};

test('Каждый ключ из кода есть в русском словаре', () => {
  const missing = [...usedKeys()].filter(([k]) => !(k in ru)).map(([k, at]) => `${k} (${at})`);
  assert.deepEqual(missing, []);
});

test('В русском словаре нет неиспользуемых ключей', () => {
  const used = usedKeys();
  assert.deepEqual(keys.filter((k) => !used.has(k)), []);
});

test('Словарь: значения — строки или формы множественного числа; разметка только знакомая', () => {
  for (const [k, v] of Object.entries(ru)) {
    if (typeof v === 'object') {
      assert.deepEqual(Object.keys(v).sort(), ['few', 'many', 'one', 'other'], `${k}: формы для ru`);
      for (const form of Object.values(v)) assert.match(form, /\{n(um)?\}/, `${k}: в каждой форме есть число`);
    } else assert.equal(typeof v, 'string', k);
    for (const form of typeof v === 'object' ? Object.values(v) : [v]) {
      // Теги парные и не вложены сами в себя: <x>…</x>
      const open = [...form.matchAll(/<(\w+)>/g)].map((m) => m[1]);
      const close = [...form.matchAll(/<\/(\w+)>/g)].map((m) => m[1]);
      assert.deepEqual(open, close, `${k}: теги закрыты`);
    }
  }
});

test('Другие словари: только ключи русского и те же подстановки', async () => {
  for (const code of i18n.localeCodes()) {
    assert.ok(existsSync(join(ROOT, `js/locales/${code}.js`)), `файл словаря ${code}`);
    assert.doesNotThrow(() => new Intl.PluralRules(i18n.LOCALES[code].intl), code);
    const d = await i18n.loadLocale(code);
    const names = (v) => [...new Set([...JSON.stringify(v).matchAll(/\{(\w+)\}|<(\w+)>/g)].map((m) => m[0]))].sort();
    for (const [k, v] of Object.entries(d)) {
      assert.ok(k in ru, `${code}: лишний ключ ${k}`);
      assert.deepEqual(names(v), names(ru[k]), `${code}: подстановки в ${k}`);
    }
  }
  assert.ok(i18n.localeCodes().includes(i18n.REFERENCE));
});

const { pluralCategories, scriptProblem } = await import('../tools/validate-i18n.mjs');
// Языки интерфейса, кроме эталонного: у каждого — полный словарь
const OTHERS = i18n.localeCodes().filter((c) => c !== i18n.REFERENCE);

test('Словари всех языков: все ключи, формы множественного числа языка, свой алфавит', async () => {
  assert.ok(OTHERS.length > 0);
  for (const code of OTHERS) {
    const d = await i18n.loadLocale(code);
    assert.deepEqual(Object.keys(ru).filter((k) => !(k in d)), [], `${code}: переведены все строки`);
    // Категории — те, что Intl.PluralRules сообщает для локали языка: en — one/other, fr/it/pt — one/many/other,
    // uk/pl — one/few/many/other
    const cats = [...new Intl.PluralRules(i18n.LOCALES[code].intl).resolvedOptions().pluralCategories].sort();
    assert.deepEqual(pluralCategories(code), cats);
    for (const [k, v] of Object.entries(d)) {
      if (typeof v === 'object') assert.deepEqual(Object.keys(v).sort(), cats, `${code}: ${k} — формы языка`);
      for (const s of typeof v === 'object' ? Object.values(v) : [v]) assert.equal(scriptProblem(code, s), null, `${code}: ${k}: ${s}`);
    }
  }
});

test('Множественное число: t() берёт форму категории языка, без неё — other', async () => {
  try {
    for (const code of OTHERS) {
      await i18n.setLang(code);
      const rules = new Intl.PluralRules(i18n.LOCALES[code].intl);
      const d = await i18n.loadLocale(code);
      for (const [k, v] of Object.entries(d)) {
        if (typeof v !== 'object') continue;
        for (const n of [0, 1, 2, 3, 5, 11, 21, 22, 25, 101, 1.5, 1000000]) {
          const cat = n === 0 && i18n.LOCALES[code].zeroOther ? 'other' : rules.select(n);
          assert.equal(i18n.pluralCategory(n), cat, `${code}, n = ${n}`);
          const form = v[cat] ?? v.other;
          assert.equal(t(k, { n }), form.replace('{n}', String(n)), `${code}: ${k}, n = ${n}`);
        }
      }
    }
  } finally {
    await i18n.setLang('ru');
  }
});

test('Алфавит: в латинице нет кириллицы, в украинском — русских букв ы, э, ъ, ё', () => {
  assert.equal(scriptProblem('de', 'Sprechen Sie Englisch?'), null);
  assert.match(scriptProblem('fr', 'Bonjour, мир'), /кириллица/);
  assert.equal(scriptProblem('ru', 'Съешь ещё этих мягких булок'), null);
  assert.equal(scriptProblem('uk', 'Ви говорите англійською? Пʼять, з’їсти, ґанок'), null);
  for (const s of ['Вы говорите', 'это', 'объём', 'ещё']) assert.match(scriptProblem('uk', s), /не из алфавита/, s);
});

test('Английский словарь: кавычки “” и апостроф ’, 0 и 1 по-английски', async () => {
  assert.deepEqual(i18n.LOCALES.en, { name: 'English', intl: 'en-US' });
  const en = await i18n.loadLocale('en');
  const rules = new Intl.PluralRules('en-US');
  for (const [k, v] of Object.entries(en)) {
    for (const s of typeof v === 'object' ? Object.values(v) : [v]) {
      // Кавычки по-английски: “…”, апостроф ’
      assert.ok(!/[«»"]/.test(s) && !/\w'\w/.test(s), `${k}: кавычки и апостроф — “” и ’: ${s}`);
      const open = [...s.matchAll(/“/g)].length;
      assert.equal(open, [...s.matchAll(/”/g)].length, `${k}: парные кавычки`);
    }
  }
  // 0 и 1 по-английски: «0 verbs», «1 verb»
  assert.equal(en['count.verbs'][rules.select(0)].replace('{n}', 0), '0 verbs');
  assert.equal(en['count.verbs'][rules.select(1)].replace('{n}', 1), '1 verb');
  assert.equal(en['practice.combos'][rules.select(1)], '{verbs} × {tenses} = {n} combination');
});

test('Французская типографика: неразрывные пробелы перед ? ! ; : и внутри « »', async () => {
  const { typeset, typesetDeep, NNBSP, NBSP } = await import('../js/typography.js');
  assert.equal(typeset('fr', 'Vous parlez anglais ?'), `Vous parlez anglais${NNBSP}?`);
  assert.equal(typeset('fr', 'Quoi ?! Non !'), `Quoi${NNBSP}?! Non${NNBSP}!`);
  assert.equal(typeset('fr', 'Il dit : « Bonjour ; ça va ? »'), `Il dit${NBSP}: «${NNBSP}Bonjour${NNBSP}; ça va${NNBSP}?${NNBSP}»`);
  assert.equal(typeset('fr', `déjà${NBSP}?`), `déjà${NNBSP}?`, 'не тот неразрывный — исправляется');
  assert.equal(typeset('fr', 'À 10:30, voir https://x.test?a=1'), 'À 10:30, voir https://x.test?a=1', 'без пробела — как есть');
  assert.equal(typeset('fr', 'Votre réponse : <b>{answer}</b>'), `Votre réponse${NBSP}: <b>{answer}</b>`);
  assert.equal(typeset('fr', typeset('fr', 'Oui ? « a »')), typeset('fr', 'Oui ? « a »'), 'повторно — без изменений');
  for (const code of ['ru', 'en', 'de', 'it', 'pt-BR']) assert.equal(typeset(code, 'Hola ? « a » : b'), 'Hola ? « a » : b', code);
  // Апостроф внутри слова — типографский; кавычки и атрибуты HTML не трогаем
  assert.equal(typeset('en', "I don't know, it's Lucía's."), 'I don’t know, it’s Lucía’s.');
  assert.equal(typeset('fr', "J'espère que l'hôtel est ouvert ?"), `J’espère que l’hôtel est ouvert${NNBSP}?`);
  assert.equal(typeset('uk', "Я пам'ятаю"), 'Я пам’ятаю');
  assert.equal(typeset('it', "L'acqua dell'hotel"), 'L’acqua dell’hotel');
  assert.equal(typeset('en', "<a href='https://x.test'>the parents' house</a> 'quoted'"), "<a href='https://x.test'>the parents' house</a> 'quoted'");
  assert.equal(typeset('ru', "д'Артаньян"), "д'Артаньян", 'у русского правил нет');
  assert.equal(typeset('en', typeset('en', "don't")), 'don’t');
  assert.deepEqual(typesetDeep('fr', { a: 'x ?', b: ['y !', { one: 'z :' }], n: 1 }), { a: `x${NNBSP}?`, b: [`y${NNBSP}!`, { one: `z${NBSP}:` }], n: 1 });
  // Валидатор такие пробелы принимает: это не «лишние пробелы» (два пробельных символа подряд)
  assert.ok(!/\s{2}/.test(typeset('fr', 'Il dit : « Bonjour ; ça va ? »')));
});

test('Число комбинаций по-русски склоняется', () => {
  assert.deepEqual([1, 2, 5, 21].map((n) => t('practice.combos', { verbs: 'A', tenses: 'B', n })), [
    'A × B = 1 комбинация', 'A × B = 2 комбинации', 'A × B = 5 комбинаций', 'A × B = 21 комбинация',
  ]);
});

// Склонение, которое было в js/ui/dom.js до словаря: результат обязан совпасть
function oldPlural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

test('Множественное число по-русски: 1, 2, 5, 11, 21, 22, 25, 101', () => {
  const cases = { 1: 'one', 2: 'few', 5: 'many', 11: 'many', 21: 'one', 22: 'few', 25: 'many', 101: 'one' };
  for (const [n, cat] of Object.entries(cases)) assert.equal(i18n.pluralCategory(Number(n)), cat, `n = ${n}`);
  assert.deepEqual([1, 2, 5, 11, 21, 22, 25, 101].map((n) => t('count.verbs', { n })), [
    '1 глагол', '2 глагола', '5 глаголов', '11 глаголов', '21 глагол', '22 глагола', '25 глаголов', '101 глагол',
  ]);
  assert.equal(t('count.days', { n: 12 }), '12 дней');
  assert.equal(t('count.years', { n: 3 }), '3 года');
  assert.equal(t('count.cards', { n: 0 }), '0 карточек');
});

test('Множественное число совпадает с прежним склонением для 0…1000', () => {
  for (const [k, v] of Object.entries(ru)) {
    if (typeof v !== 'object') continue;
    // Слово после числа: «{n} день» → «день», «{verbs} × {tenses} = {n} комбинация» → «комбинация»
    const word = (form) => form.replace(/^.*\{n\}/, '').trim();
    for (let n = 0; n <= 1000; n++) {
      const expected = v.one.replace(word(v.one), oldPlural(n, word(v.one), word(v.few), word(v.many))).replace('{n}', n);
      assert.equal(t(k, { n }), expected, `${k}, n = ${n}`);
    }
  }
});

test('Подстановки: по имени, в любом порядке; неизвестная остаётся как есть', () => {
  assert.equal(t('practice.combos', { tenses: 'B', verbs: 'A', n: 7 }), 'A × B = 7 комбинаций');
  assert.equal(t('time.minutesShort', { n: 5 }), '5 мин');
  assert.equal(t('time.minutesShort'), '{n} мин');
  assert.equal(t('time.minutesShort', {}), '{n} мин');
  // Подставленное значение не разбирается повторно
  assert.equal(t('time.minutesShort', { n: '{n}' }), '{n} мин');
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(t('no.such.key'), 'no.such.key');
  } finally {
    console.warn = warn;
  }
});

test('tn: узлы и обёртки встают на свои места, текст рядом склеивается', () => {
  const node = { node: 'answer' };
  const out = tn('session.fb.yours', { muted: (c) => ({ muted: c }), answer: node });
  assert.deepEqual(out, [{ muted: ['Ваш ответ: '] }, node]);
  // Стандартный тег — элементом; подстановка внутри него
  const plain = (a) => a.map((x) => (x?.tag ? { tag: x.tag, children: plain(x.children) } : x));
  const tip = tn('session.listen.verb', { inf: 'hablar', gloss: 'говорить' });
  assert.deepEqual(plain(tip), ['Глагол: ', { tag: 'b', children: ['hablar'] }, ' — говорить']);
  // Строки-подстановки — текст, а не разметка
  const yours = tn('session.phrase.yours', { muted: (c) => c.join(''), text: '<b>x</b>' });
  assert.deepEqual(yours, ['Ваш перевод: <b>x</b>']);
  // Пустые подстановки пропадают, массивы разворачиваются
  assert.deepEqual(plain(tn('session.tenseIntro.form', { form: ['a', null, node] })), [{ tag: 'b', children: ['Как образуется. '] }, 'a', node]);
});

test('tr: сообщения модулей без DOM', () => {
  assert.equal(tr(null), '');
  assert.equal(tr(undefined), '');
  assert.equal(tr('как есть'), 'как есть');
  assert.equal(tr({ key: 'count.verbs', params: { n: 3 } }), '3 глагола');
});

test('Выбор языка по navigator.languages', () => {
  const { detectLang } = i18n;
  assert.equal(detectLang(['es-ES', 'ru-RU'], ['ru']), 'ru', 'первый доступный');
  assert.equal(detectLang(['de-DE'], ['ru']), 'ru', 'нет ни подходящего, ни en — ru');
  assert.equal(detectLang(['de-DE'], ['ru', 'en']), 'en', 'нет подходящего — en');
  assert.equal(detectLang([], ['ru', 'en']), 'en');
  assert.equal(detectLang(['RU'], ['ru', 'en']), 'ru', 'регистр не важен');
  assert.equal(detectLang(['pt-PT', 'en'], ['ru', 'en', 'pt-BR']), 'pt-BR', 'тот же язык без региона');
  assert.equal(detectLang(['en-GB', 'ru'], ['ru', 'en']), 'en', 'порядок предпочтений');
  assert.equal(detectLang(['zh_TW'], ['ru', 'zh-TW']), 'zh-TW');
  // Восемь языков: код с регионом, тот же язык без региона, ua — код страны, а не языка
  const all = ['ru', 'en', 'uk', 'de', 'fr', 'it', 'pl', 'pt-BR'];
  for (const p of ['pt', 'pt-PT', 'pt-BR', 'pt_br', 'PT-br']) assert.equal(detectLang([p], all), 'pt-BR', p);
  assert.equal(detectLang(['uk'], all), 'uk');
  assert.equal(detectLang(['uk-UA', 'ru'], all), 'uk');
  assert.equal(detectLang(['ua', 'de-AT'], all), 'de', 'ua пропускается');
  assert.equal(detectLang(['ua'], all), 'en');
  assert.equal(detectLang(['fr-CA'], all), 'fr');
  assert.equal(detectLang(['it-CH'], all), 'it');
  assert.equal(detectLang(['pl-PL'], all), 'pl');
});

test('Список языков: по самоназванию, кириллица после латиницы', () => {
  const planned = {
    ru: { name: 'Русский', intl: 'ru-RU' },
    en: { name: 'English', intl: 'en-US' },
    uk: { name: 'Українська', intl: 'uk-UA' },
    de: { name: 'Deutsch', intl: 'de-DE' },
    fr: { name: 'Français', intl: 'fr-FR' },
    it: { name: 'Italiano', intl: 'it-IT' },
    pl: { name: 'Polski', intl: 'pl-PL' },
    'pt-BR': { name: 'Português (Brasil)', intl: 'pt-BR', zeroOther: true },
  };
  assert.deepEqual(i18n.sortLocales(planned), ['de', 'en', 'fr', 'it', 'pl', 'pt-BR', 'ru', 'uk']);
  assert.deepEqual(i18n.localeCodes(), i18n.sortLocales(i18n.LOCALES), 'в списке выбора — тот же порядок');
  for (const [code, x] of Object.entries(i18n.LOCALES)) assert.deepEqual(x, planned[code], code);
  // Коды и локали Intl — правильные теги BCP 47
  for (const [code, x] of Object.entries(planned)) {
    assert.equal(Intl.getCanonicalLocales(code)[0], code);
    assert.equal(new Intl.PluralRules(x.intl).resolvedOptions().locale.split('-')[0], code.split('-')[0]);
  }
});

test('Смена языка: подписчики узнают о ней один раз', async () => {
  const seen = [];
  const off = i18n.onLangChange((c) => seen.push(c));
  await i18n.setLang('ru');
  assert.deepEqual(seen, [], 'тот же язык — без перерисовки');
  off();
  await assert.rejects(i18n.setLang('xx'));
  assert.equal(i18n.getLang(), 'ru');
  assert.equal(i18n.intlLocale(), 'ru-RU');
  assert.equal(i18n.fmtNumber(6153), (6153).toLocaleString('ru-RU'));
});

test('Правило перевода фраз: «вы» и лица — в данных русского языка, как было в phrase.js', () => {
  assert.deepEqual(ruPhrase.youGroups, [[2, 4, 5]]);
  assert.equal(String(ruPhrase.youRe), String(/(^|[^а-яё])(вы|вас|вам|вами|ваш[а-яё]*)(?![а-яё])/i));
});

// Модули без DOM должны работать в Node и не зависеть от языка интерфейса
test('Движок, проверка, хранилище, журнал и синхронизация не импортируют i18n.js', () => {
  const imports = (f) => [...scan(read(f)).code.matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)]
    .map((m) => normalize(join(dirname(f), m[1])).replace(/\\/g, '/'));
  const seen = new Set();
  const walk = (f, path) => {
    assert.notEqual(f, 'js/i18n.js', `${path.join(' → ')} → js/i18n.js`);
    if (seen.has(f)) return;
    seen.add(f);
    for (const g of imports(f)) walk(g, [...path, f]);
  };
  for (const f of ['js/check.js', 'js/phrase.js', 'js/engine/conjugate.js', 'js/scheduler.js', 'js/fsrs.js', 'js/store.js', 'js/log.js', 'js/sync.js', 'js/backup.js', 'js/data/lang.js']) {
    walk(f, []);
  }
});

test('Язык — настройка устройства: старый прогресс остаётся русским, новый выбирается при запуске', async () => {
  const store = await import('../js/store.js');
  assert.equal(store.DEFAULT_SETTINGS.lang, '');
  assert.equal(store.state.settings.lang, '', 'первый запуск: язык ещё не выбран');
  const raw = readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8');
  assert.equal(store.parseImport(raw).settings.lang, 'ru', 'прогресс до 1.7 — русский');
  const withLang = JSON.parse(raw);
  withLang.settings.lang = 'xx';
  assert.equal(store.parseImport(JSON.stringify(withLang)).settings.lang, 'xx', 'выбранный язык не меняется');
});

test('Язык устройства не меняют импорт с заменой, резервная копия и полная копия из облака', async () => {
  const store = await import('../js/store.js');
  const raw = readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8');
  const v17 = JSON.parse(raw);
  v17.settings.lang = 'de';
  v17.settings.dailyGoal = 77;

  // Файл до 1.7 (upgrade() даёт ему 'ru'): язык устройства остаётся, остальные настройки — из файла
  store.state.settings.lang = 'en';
  store.state.settings.theme = 'light';
  store.importData(store.parseImport(raw), 'replace');
  assert.equal(store.state.settings.lang, 'en');
  assert.equal(store.state.settings.theme, 'dark', 'остальные настройки взяты из файла, как раньше');
  assert.equal(store.state.settings.accentMode, 'strict');

  // Файл 1.7 со своим языком
  store.importData(store.parseImport(JSON.stringify(v17)), 'replace');
  assert.equal(store.state.settings.lang, 'en');
  assert.equal(store.state.settings.dailyGoal, 77);

  // Язык ещё не выбран — остаётся невыбранным, чтобы его определил первый запуск
  store.state.settings.lang = '';
  store.importData(store.parseImport(raw), 'replace');
  assert.equal(store.state.settings.lang, '');

  // Полная копия из облака: настройки — из копии, кроме языка
  store.state.settings.lang = 'en';
  store.state.settings.dailyGoal = 10;
  store.adoptRemote(store.parseImport(JSON.stringify(v17)), { full: true });
  assert.equal(store.state.settings.lang, 'en');
  assert.equal(store.state.settings.dailyGoal, 77);
  store.adoptRemote(store.parseImport(raw), { full: true });
  assert.equal(store.state.settings.lang, 'en', 'копия в облаке до 1.7');
  assert.equal(store.state.settings.theme, 'dark');
  // Обычная синхронизация оставляет настройки устройства целиком, как и раньше
  store.state.settings.dailyGoal = 12;
  store.adoptRemote(store.parseImport(JSON.stringify(v17)));
  assert.equal(store.state.settings.lang, 'en');
  assert.equal(store.state.settings.dailyGoal, 12);
});

test('Обычная загрузка прогресса до 1.7 с этого устройства даёт русский язык', async () => {
  const raw = readFileSync(new URL('./fixtures/progress-v1.json', import.meta.url), 'utf8');
  const saved = mem.get('verbos.v1');
  mem.set('verbos.v1', raw);
  try {
    // Отдельный экземпляр модуля читает localStorage заново
    const fresh = await import('../js/store.js?load-pre-1.7');
    assert.equal(fresh.state.settings.lang, 'ru');
    assert.equal(fresh.state.settings.theme, 'dark');
  } finally {
    if (saved == null) mem.delete('verbos.v1');
    else mem.set('verbos.v1', saved);
  }
});

test('index.html совпадает с русским словарём', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<html lang="ru">/);
  assert.ok(html.includes(`<title>${ru['app.title']}</title>`));
  assert.ok(html.includes(`<meta name="description" content="${ru['app.description']}">`));
  assert.ok(html.includes(`aria-label="${ru['app.sections']}"`));
});
