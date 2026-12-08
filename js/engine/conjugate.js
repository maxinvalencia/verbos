// Движок спряжения испанских глаголов.
// Формы строятся по правилам + теги неправильностей из data/verbs.js.
// Каждая ячейка таблицы — массив допустимых вариантов: [основной, ...альтернативы] или null.

import { VERBS, BY_INF } from '../data/verbs.js';

export const PERSONS = ['yo', 'tú', 'él / ella / Ud.', 'nosotros', 'vosotros', 'ellos / ellas / Uds.'];
export const PERSONS_SHORT = ['yo', 'tú', 'él', 'nosotros', 'vosotros', 'ellos'];
const REFL = ['me', 'te', 'se', 'nos', 'os', 'se'];

export const TENSE_IDS = ['pres', 'prog', 'perf', 'indef', 'imperf', 'fut', 'imp', 'cond', 'plusc',
  'subj', 'impneg', 'subjperf', 'subjimp', 'futperf', 'condperf', 'subjplusc'];

// ---------- орфография и ударение ----------

const ACC = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };
const UNACC = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' };
export const stripAccents = (s) => s.replace(/[áéíóú]/g, (c) => UNACC[c]);

// Слоговые ядра (группы гласных). Сильные: a e o и ударные í ú.
function nuclei(w) {
  const res = [];
  let cur = null;
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    let isV = 'aeiouáéíóúü'.includes(c);
    if (c === 'u' && (w[i - 1] === 'q' || (w[i - 1] === 'g' && 'eéií'.includes(w[i + 1] || '')))) isV = false;
    if (c === 'y' && i === w.length - 1 && i > 0 && 'aeiou'.includes(w[i - 1])) isV = true;
    if (!isV) { cur = null; continue; }
    const strong = 'aeoáéóíú'.includes(c);
    if (cur) {
      const prev = w[cur.idx[cur.idx.length - 1]];
      if (strong && 'aeoáéóíú'.includes(prev)) cur = null;
    }
    if (!cur) { cur = { idx: [] }; res.push(cur); }
    cur.idx.push(i);
  }
  return res;
}

function nucleusStress(w, nuc) {
  for (const i of nuc.idx) if ('áéíóú'.includes(w[i])) return i;
  for (const i of nuc.idx) if ('aeo'.includes(w[i])) return i;
  return nuc.idx[nuc.idx.length - 1];
}

// Индекс ударной гласной (по графическому ударению или по правилам).
export function stressIndex(word) {
  const w = word.toLowerCase();
  const acc = [...w].findIndex((c) => 'áéíóú'.includes(c));
  if (acc >= 0) return acc;
  const nucs = nuclei(w);
  if (!nucs.length) return -1;
  const last = w[w.length - 1];
  const n = ('aeiouns'.includes(last) && nucs.length > 1) ? nucs[nucs.length - 2] : nucs[nucs.length - 1];
  return nucleusStress(w, n);
}

// Ставит графическое ударение на idx, только если правила его требуют.
function restress(word, idx) {
  const bare = stripAccents(word);
  if (idx < 0 || stressIndex(bare) === idx) return bare;
  return bare.slice(0, idx) + (ACC[bare[idx]] || bare[idx]) + bare.slice(idx + 1);
}

// Энклитика: levanta + te → levántate; levantemos + nos → levantémonos
function attach(form, clitic, drop) {
  const idx = stressIndex(form);
  let base = form;
  if (drop && base.endsWith(drop)) base = base.slice(0, -1);
  return restress(base + clitic, idx);
}

function prefixForm(prefix, form, dropH) {
  let f = form;
  if (dropH && f.startsWith('h')) f = f.slice(1);
  const idx = stressIndex(f);
  return restress(prefix + f, idx + prefix.length);
}

function accentLastVowel(s) {
  for (let i = s.length - 1; i >= 0; i--) {
    if (ACC[s[i]]) return s.slice(0, i) + ACC[s[i]] + s.slice(i + 1);
  }
  return s;
}

// Соединение основы и окончания с сохранением звучания (c→qu, g→gu, z→c, g→j, gu→g, i→y …)
function join(stem, end, type, naive) {
  if (naive) return stem + end;
  const e0 = stripAccents(end[0] || '');
  let s = stem;
  let e = end;
  if (type === 'ar') {
    if (e0 === 'e') {
      if (s.endsWith('gu')) s = s.slice(0, -2) + 'gü';
      else if (s.endsWith('c')) s = s.slice(0, -1) + 'qu';
      else if (s.endsWith('g')) s = s.slice(0, -1) + 'gu';
      else if (s.endsWith('z')) s = s.slice(0, -1) + 'c';
    }
  } else {
    if (e0 === 'a' || e0 === 'o') {
      if (s.endsWith('gu')) s = s.slice(0, -2) + 'g';
      else if (s.endsWith('qu')) s = s.slice(0, -2) + 'c';
      else if (s.endsWith('g')) s = s.slice(0, -1) + 'j';
      else if (s.endsWith('c')) s = s.slice(0, -1) + 'z';
    }
    // безударное i между гласными → y; ударное i после a/e/o → í
    if (e[0] === 'i') {
      const vowelStem = /[aeo]$/.test(s);
      const uStem = /u$/.test(s) && !/[gq]u$/.test(s);
      if ((vowelStem || uStem) && /^i[aeoó]/.test(e)) e = 'y' + e.slice(1);
      else if (vowelStem) e = 'í' + e.slice(1);
    }
  }
  return s + e;
}

// ---------- окончания ----------

const END = {
  pres: { ar: ['o', 'as', 'a', 'amos', 'áis', 'an'], er: ['o', 'es', 'e', 'emos', 'éis', 'en'], ir: ['o', 'es', 'e', 'imos', 'ís', 'en'] },
  indef: { ar: ['é', 'aste', 'ó', 'amos', 'asteis', 'aron'], er: ['í', 'iste', 'ió', 'imos', 'isteis', 'ieron'], ir: ['í', 'iste', 'ió', 'imos', 'isteis', 'ieron'] },
  imperf: { ar: ['aba', 'abas', 'aba', 'ábamos', 'abais', 'aban'], er: ['ía', 'ías', 'ía', 'íamos', 'íais', 'ían'], ir: ['ía', 'ías', 'ía', 'íamos', 'íais', 'ían'] },
  fut: ['é', 'ás', 'á', 'emos', 'éis', 'án'],
  cond: ['ía', 'ías', 'ía', 'íamos', 'íais', 'ían'],
  subj: { ar: ['e', 'es', 'e', 'emos', 'éis', 'en'], er: ['a', 'as', 'a', 'amos', 'áis', 'an'], ir: ['a', 'as', 'a', 'amos', 'áis', 'an'] },
};
const STRONG_PRET = ['e', 'iste', 'o', 'imos', 'isteis', 'ieron'];
const BOOT = [true, true, true, false, false, true];

const AUX = {
  perf: ['he', 'has', 'ha', 'hemos', 'habéis', 'han'],
  plusc: ['había', 'habías', 'había', 'habíamos', 'habíais', 'habían'],
  futperf: ['habré', 'habrás', 'habrá', 'habremos', 'habréis', 'habrán'],
  condperf: ['habría', 'habrías', 'habría', 'habríamos', 'habríais', 'habrían'],
  subjperf: ['haya', 'hayas', 'haya', 'hayamos', 'hayáis', 'hayan'],
  subjplusc: ['hubiera', 'hubieras', 'hubiera', 'hubiéramos', 'hubierais', 'hubieran'],
  subjplusc2: ['hubiese', 'hubieses', 'hubiese', 'hubiésemos', 'hubieseis', 'hubiesen'],
  prog: ['estoy', 'estás', 'está', 'estamos', 'estáis', 'están'],
};

// Полностью или частично особые глаголы
const SPECIAL = {
  ser: {
    pres: ['soy', 'eres', 'es', 'somos', 'sois', 'son'],
    indef: ['fui', 'fuiste', 'fue', 'fuimos', 'fuisteis', 'fueron'],
    imperf: ['era', 'eras', 'era', 'éramos', 'erais', 'eran'],
    subj: ['sea', 'seas', 'sea', 'seamos', 'seáis', 'sean'],
    tu: 'sé', pp: 'sido', ger: 'siendo',
  },
  ir: {
    pres: ['voy', 'vas', 'va', 'vamos', 'vais', 'van'],
    indef: ['fui', 'fuiste', 'fue', 'fuimos', 'fuisteis', 'fueron'],
    imperf: ['iba', 'ibas', 'iba', 'íbamos', 'ibais', 'iban'],
    subj: ['vaya', 'vayas', 'vaya', 'vayamos', 'vayáis', 'vayan'],
    tu: 've', impNos: ['vamos', 'vayamos'], pp: 'ido', ger: 'yendo',
  },
  estar: {
    pres: ['estoy', 'estás', 'está', 'estamos', 'estáis', 'están'],
    subj: ['esté', 'estés', 'esté', 'estemos', 'estéis', 'estén'],
    pret: 'estuv',
  },
  haber: {
    pres: ['he', 'has', 'ha', 'hemos', 'habéis', 'han'],
    subj: ['haya', 'hayas', 'haya', 'hayamos', 'hayáis', 'hayan'],
    pret: 'hub', fut: 'habr', noimp: true,
  },
  dar: {
    pres: ['doy', 'das', 'da', 'damos', 'dais', 'dan'],
    indef: ['di', 'diste', 'dio', 'dimos', 'disteis', 'dieron'],
    subj: ['dé', 'des', 'dé', 'demos', 'deis', 'den'],
  },
  ver: {
    pres: ['veo', 'ves', 've', 'vemos', 'veis', 'ven'],
    indef: ['vi', 'viste', 'vio', 'vimos', 'visteis', 'vieron'],
    imperf: ['veía', 'veías', 'veía', 'veíamos', 'veíais', 'veían'],
    yo: 'veo', pp: 'visto',
  },
  saber: {
    yo: 'sé', pret: 'sup', fut: 'sabr',
    subj: ['sepa', 'sepas', 'sepa', 'sepamos', 'sepáis', 'sepan'],
  },
  caber: { yo: 'quepo', pret: 'cup', fut: 'cabr' },
  oír: { pres: ['oigo', 'oyes', 'oye', 'oímos', 'oís', 'oyen'], yo: 'oigo' },
  reír: {
    pres: ['río', 'ríes', 'ríe', 'reímos', 'reís', 'ríen'],
    indef: ['reí', 'reíste', 'rio', 'reímos', 'reísteis', 'rieron'],
    subj: ['ría', 'rías', 'ría', 'riamos', 'riais', 'rían'],
    ger: 'riendo', pp: 'reído', tu: 'ríe',
  },
};

// ---------- изменения основы ----------

function changeStem(stem, ch) {
  const map = { ie: ['e', 'ie'], ue: ['o', 'ue'], i: ['e', 'i'], uue: ['u', 'ue'], iie: ['i', 'ie'] };
  const [from, to] = map[ch];
  const k = stem.lastIndexOf(from);
  if (k < 0) return stem;
  let r = stem.slice(0, k) + to + stem.slice(k + 1);
  if (r.startsWith('ue')) r = 'h' + r; // oler → huelo
  return r;
}

// -ir: e→i, o→u в 3-м лице претерита, герундии, nosotros/vosotros субхунтива
function weakStem(stem, ch) {
  if (ch === 'ie' || ch === 'i') {
    const k = stem.lastIndexOf('e');
    return k < 0 ? stem : stem.slice(0, k) + 'i' + stem.slice(k + 1);
  }
  if (ch === 'ue') {
    const k = stem.lastIndexOf('o');
    return k < 0 ? stem : stem.slice(0, k) + 'u' + stem.slice(k + 1);
  }
  return stem;
}

function accStem(stem, v) {
  const plain = stripAccents(v);
  const k = stem.lastIndexOf(plain);
  return k < 0 ? stem : stem.slice(0, k) + ACC[plain] + stem.slice(k + 1);
}

// ---------- простые формы ----------

function simpleForms(core, tags, opts = {}) {
  if (tags.base && !opts.regular) return derivedForms(core, tags.base, opts);
  const sp = opts.regular ? {} : (SPECIAL[core] || {});
  const t = opts.regular ? {} : { ...tags, ...sp };
  const plain = stripAccents(core);
  const type = plain.slice(-2);
  const stem = plain.slice(0, -2);
  const isIr = type === 'ir';
  const ch = t.ch;
  const uir = !opts.regular && isIr && /[^gq]uir$/.test(plain); // y в construyo — настоящая неправильность
  const J = (s, e) => join(s, e, type, opts.naive);
  const F = {};

  // Presente
  const pres = END.pres[type].map((e, p) => {
    let s = stem;
    if (BOOT[p]) {
      if (ch) s = changeStem(s, ch);
      if (t.acc) s = accStem(s, t.acc);
    }
    if (uir && !/^[ií]/.test(e)) s += 'y';
    return J(s, e);
  });
  if (t.zc) pres[0] = stem.slice(0, -1) + 'zco';
  if (t.yo) pres[0] = t.yo;
  F.pres = t.pres ? [...t.pres] : pres;

  // Pretérito indefinido
  if (t.indef) F.indef = [...t.indef];
  else if (t.pret) {
    const ps = t.pret;
    F.indef = STRONG_PRET.map((e, p) => {
      if (p === 2 && ps.endsWith('c')) return ps.slice(0, -1) + 'zo';
      if (p === 5 && ps.endsWith('j')) return ps + 'eron';
      return ps + e;
    });
  } else {
    F.indef = END.indef[type].map((e, p) => {
      let s = stem;
      if (isIr && ch && (p === 2 || p === 5)) s = weakStem(s, ch);
      return J(s, e);
    });
  }

  // Imperfecto
  F.imperf = t.imperf ? [...t.imperf] : END.imperf[type].map((e) => stem + e);

  // Futuro / Condicional
  const fs = t.fut || plain;
  F.fut = END.fut.map((e) => fs + e);
  F.cond = END.cond.map((e) => fs + e);

  // Presente de subjuntivo
  if (t.subj) F.subj = [...t.subj];
  else if (t.yo || t.zc) {
    const ys = F.pres[0].slice(0, -1);
    F.subj = END.subj[type].map((e) => ys + e);
  } else {
    F.subj = END.subj[type].map((e, p) => {
      let s = stem;
      if (ch) {
        if (BOOT[p]) s = changeStem(s, ch);
        else if (isIr) s = weakStem(s, ch);
      }
      if (t.acc && BOOT[p]) s = accStem(s, t.acc);
      if (uir) s += 'y';
      return J(s, e);
    });
  }

  // Imperfecto de subjuntivo (от 3 л. мн. ч. претерита)
  const b = F.indef[5].slice(0, -3);
  const bA = accentLastVowel(b);
  F.subjimp = ['ra', 'ras', 'ra', 'ramos', 'rais', 'ran'].map((e, p) => (p === 3 ? bA : b) + e);
  F.subjimp2 = ['se', 'ses', 'se', 'semos', 'seis', 'sen'].map((e, p) => (p === 3 ? bA : b) + e);

  // Participio / Gerundio
  F.pp = t.pp || J(stem, type === 'ar' ? 'ado' : 'ido');
  F.ger = t.ger || (type === 'ar' ? stem + 'ando' : J(isIr && ch ? weakStem(stem, ch) : stem, 'iendo'));

  // Imperativo afirmativo
  const tu = t.tu ? t.tu.split('/') : [F.pres[2]];
  F.imp = t.noimp ? [null, null, null, null, null, null]
    : [null, tu, [F.subj[2]], t.impNos || [F.subj[3]], [core.slice(0, -1) + 'd'], [F.subj[5]]];
  F.noimp = !!t.noimp;
  return F;
}

function derivedForms(core, baseInf, opts) {
  const baseEntry = BY_INF[baseInf];
  const baseTags = baseEntry ? baseEntry.tags : {};
  const B = simpleForms(baseInf, baseTags, opts);
  let prefix;
  let dropH = false;
  if (core.endsWith(baseInf)) prefix = core.slice(0, core.length - baseInf.length);
  else if (baseInf.startsWith('h') && core.endsWith(baseInf.slice(1))) {
    prefix = core.slice(0, core.length - baseInf.length + 1);
    dropH = true;
  } else throw new Error(`base mismatch: ${core} / ${baseInf}`);
  const P = (f) => (f == null ? f : prefixForm(prefix, f, dropH));
  const F = {};
  for (const k of ['pres', 'indef', 'imperf', 'fut', 'cond', 'subj', 'subjimp', 'subjimp2']) F[k] = B[k].map(P);
  F.pp = P(B.pp);
  F.ger = P(B.ger);
  F.imp = B.imp.map((c) => (c ? c.map(P) : null));
  F.noimp = B.noimp;
  return F;
}

// ---------- полная таблица ----------

const cache = new Map();

// Флаги для планировщика, а не для спряжения
const FLAG_TAGS = ['noprog', 'noctx', 'aux', 'noimp'];
function resolveTags(v) {
  const own = Object.keys(v.tags).filter((k) => !FLAG_TAGS.includes(k));
  if (v.refl && !own.length && BY_INF[v.core]) {
    const flags = {};
    for (const k of FLAG_TAGS) if (v.tags[k]) flags[k] = true;
    // флаги самого возвратного глагола; noctx базового не переносим (llamar ≠ llamarse)
    const core = { ...BY_INF[v.core].tags };
    delete core.noctx;
    return { ...core, ...flags };
  }
  return v.tags;
}

export function getVerb(inf) {
  return BY_INF[inf];
}

function build(v, opts = {}) {
  const tags = opts.regular ? {} : resolveTags(v);
  const S = simpleForms(v.core, tags, opts);
  const one = (x) => [x];
  const T = {};
  T.pres = S.pres.map(one);
  T.indef = S.indef.map(one);
  T.imperf = S.imperf.map(one);
  T.fut = S.fut.map(one);
  T.cond = S.cond.map(one);
  T.subj = S.subj.map(one);
  T.subjimp = S.subjimp.map((f, p) => [f, S.subjimp2[p]]);
  for (const k of ['perf', 'plusc', 'futperf', 'condperf', 'subjperf']) T[k] = AUX[k].map((a) => [a + ' ' + S.pp]);
  T.subjplusc = AUX.subjplusc.map((a, p) => [a + ' ' + S.pp, AUX.subjplusc2[p] + ' ' + S.pp]);
  T.prog = AUX.prog.map((a) => [a + ' ' + S.ger]);
  const noImp = S.noimp || tags.noimp || tags.p3;
  T.imp = noImp ? Array(6).fill(null) : S.imp.map((c) => (c ? [...c] : null));
  if (tags['tu+'] && T.imp[1]) T.imp[1].push(tags['tu+']);
  T.impneg = noImp ? Array(6).fill(null) : S.subj.map((f, p) => (p === 0 ? null : ['no ' + f]));
  let ger = S.ger;

  if (v.refl) {
    for (const k of TENSE_IDS) {
      if (k === 'imp' || k === 'impneg' || k === 'prog') continue;
      T[k] = T[k].map((cell, p) => cell && cell.map((f) => REFL[p] + ' ' + f));
    }
    T.prog = AUX.prog.map((a, p) => [REFL[p] + ' ' + a + ' ' + S.ger, a + ' ' + attach(S.ger, REFL[p])]);
    if (!noImp) {
      T.imp = T.imp.map((cell, p) => {
        if (!cell) return null;
        const out = [];
        for (const f of cell) {
          if (p === 1) out.push(attach(f, 'te'));
          if (p === 2 || p === 5) out.push(attach(f, 'se'));
          if (p === 3) out.push(attach(f, 'nos', 's'));
          if (p === 4) {
            if (f === 'id') out.push('idos', 'iros');
            else out.push(attach(f, 'os', 'd'));
          }
        }
        return out;
      });
      T.impneg = S.subj.map((f, p) => (p === 0 ? null : ['no ' + REFL[p] + ' ' + f]));
    }
    ger = attach(S.ger, 'se');
  }
  // haber: в сложных временах и с estar — только безличное 3 л. ед. ч. (ha habido, está habiendo);
  // «hemos habido» по-испански не говорят. В настоящем времени 3 л. ед. ч. — ещё и безличное hay.
  if (tags.aux) {
    for (const k of ['prog', 'perf', 'plusc', 'futperf', 'condperf', 'subjperf', 'subjplusc']) T[k] = T[k].map((c, p) => (p === 2 ? c : null));
    T.pres[2] = [...T.pres[2], 'hay'];
  }
  // Глаголы состояния не ставим в estar + gerundio
  if (tags.noprog) T.prog = Array(6).fill(null);
  return { inf: v.inf, pp: S.pp, ger, T, noImp: !!noImp };
}

export function conjugate(inf) {
  if (cache.has(inf)) return cache.get(inf);
  const v = BY_INF[inf];
  if (!v) throw new Error('Unknown verb: ' + inf);
  const r = build(v);
  cache.set(inf, r);
  return r;
}

// Спряжение «как будто правильный» (для подсветки неправильностей и диагностики ошибок)
const regCache = new Map();
export function conjugateRegular(inf) {
  if (regCache.has(inf)) return regCache.get(inf);
  const v = BY_INF[inf];
  const r = build({ ...v, tags: {} }, { regular: true });
  regCache.set(inf, r);
  return r;
}
const naiveCache = new Map();
export function conjugateNaive(inf) {
  if (naiveCache.has(inf)) return naiveCache.get(inf);
  const v = BY_INF[inf];
  const r = build({ ...v, tags: {} }, { regular: true, naive: true });
  naiveCache.set(inf, r);
  return r;
}

// У ir (и irse) нет основы: форма «по правилу» — голое окончание вроде «ieron», «o».
// Как неверный вариант в упражнениях она бессмысленна
export function hasRegularStem(inf) {
  return inf.replace(/se$/, '').length > 2;
}

export function form(inf, tense, p) {
  const cell = conjugate(inf).T[tense][p];
  return cell ? cell[0] : null;
}

// Лица, которые имеют смысл для данного глагола и времени
export function personsFor(inf, tense, vosotros = true) {
  const v = BY_INF[inf];
  const tags = resolveTags(v);
  const T = conjugate(inf).T[tense];
  let ps = [0, 1, 2, 3, 4, 5].filter((p) => T[p]);
  if (tags.p3) ps = ps.filter((p) => p === 2 || p === 5);
  if (!vosotros) ps = ps.filter((p) => p !== 4);
  return ps;
}

export function hasTense(inf, tense) {
  return conjugate(inf).T[tense].some(Boolean);
}

// Какие лица в этом времени отличаются от «правильного» спряжения
export function irregularPersons(inf, tense) {
  const A = conjugate(inf).T[tense];
  const R = conjugateRegular(inf).T[tense];
  const out = [];
  for (let p = 0; p < 6; p++) if (A[p] && R[p] && A[p][0] !== R[p][0]) out.push(p);
  return out;
}

export function isIrregularIn(inf, tense) {
  return irregularPersons(inf, tense).length > 0;
}

// Сегменты для подсветки: [[текст, класс|null], ...]; 'irr' — неправильность, 'orth' — орфография
export function highlight(inf, tense, p, alt = 0) {
  const cell = conjugate(inf).T[tense][p];
  if (!cell) return null;
  const f = cell[alt] ?? cell[0];
  const reg = conjugateRegular(inf).T[tense][p];
  const regF = reg ? (reg[alt] ?? reg[0]) : f;
  if (f !== regF) return diffSegs(f, regF, 'irr');
  const nv = conjugateNaive(inf).T[tense][p];
  const nvF = nv ? (nv[alt] ?? nv[0]) : f;
  if (f !== nvF) return diffSegs(f, nvF, 'orth');
  return [[f, null]];
}

export function diffSegs(f, ref, cls) {
  let a = 0;
  while (a < f.length && a < ref.length && f[a] === ref[a]) a++;
  let b = 0;
  while (b < f.length - a && b < ref.length - a && f[f.length - 1 - b] === ref[ref.length - 1 - b]) b++;
  let mid = f.slice(a, f.length - b);
  if (!mid && a > 0) { a -= 1; mid = f.slice(a, f.length - b); }
  return [[f.slice(0, a), null], [mid, cls], [f.slice(f.length - b), null]].filter((s) => s[0]);
}

// ---------- группы глаголов ----------

// Группа → ключ названия в словаре интерфейса (js/locales); порядок — порядок в списках
export const GROUPS = {
  regular: 'group.regular',
  special: 'group.special',
  'e-ie': 'group.e-ie',
  'o-ue': 'group.o-ue',
  'e-i': 'group.e-i',
  'u-ue': 'group.u-ue',
  'yo-g': 'group.yo-g',
  zc: 'group.zc',
  pret: 'group.pret',
  fut: 'group.fut',
  pp: 'group.pp',
  uir: 'group.uir',
  acc: 'group.acc',
  orth: 'group.orth',
  refl: 'group.refl',
};

export function verbGroups(inf) {
  const v = BY_INF[inf];
  let tags = resolveTags(v);
  const g = new Set();
  if (tags.base) {
    if (BY_INF[tags.base]) {
      for (const x of verbGroups(tags.base)) if (x !== 'refl' && x !== 'regular') g.add(x);
    } else if (SPECIAL[tags.base]) g.add('special');
  }
  if (SPECIAL[v.core]) g.add('special');
  const chMap = { ie: 'e-ie', ue: 'o-ue', i: 'e-i', uue: 'u-ue', iie: 'e-ie' };
  if (tags.ch) g.add(chMap[tags.ch]);
  if (tags.yo && /go$/.test(tags.yo)) g.add('yo-g');
  if (tags.zc) g.add('zc');
  if (tags.pret) g.add('pret');
  if (tags.fut) g.add('fut');
  if (tags.pp) g.add('pp');
  if (tags.acc) g.add('acc');
  if (/[^gq]uir$/.test(stripAccents(v.core))) g.add('uir');
  if (/(car|gar|zar|ger|gir|guir|guar|[^aeiou]cer)$/.test(v.core)) g.add('orth');
  if (v.refl) g.add('refl');
  const irregular = TENSE_IDS.some((t) => isIrregularIn(inf, t));
  if (!irregular && !g.has('special')) g.add('regular');
  return [...g];
}

export { VERBS, BY_INF };
