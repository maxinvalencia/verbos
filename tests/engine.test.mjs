import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conjugate, VERBS, TENSE_IDS, highlight, verbGroups, personsFor } from '../js/engine/conjugate.js';

const row = (inf, t) => conjugate(inf).T[t].map((c) => (c ? c[0] : null));
const cell = (inf, t, p) => conjugate(inf).T[t][p];
const eq = (inf, t, exp) => assert.deepEqual(row(inf, t), exp, `${inf} ${t}`);
const has = (inf, t, p, f) => assert.ok(cell(inf, t, p).includes(f), `${inf} ${t} ${p}: ${cell(inf, t, p)} ∌ ${f}`);

test('regular -ar/-er/-ir', () => {
  eq('hablar', 'pres', ['hablo', 'hablas', 'habla', 'hablamos', 'habláis', 'hablan']);
  eq('hablar', 'indef', ['hablé', 'hablaste', 'habló', 'hablamos', 'hablasteis', 'hablaron']);
  eq('hablar', 'imperf', ['hablaba', 'hablabas', 'hablaba', 'hablábamos', 'hablabais', 'hablaban']);
  eq('hablar', 'fut', ['hablaré', 'hablarás', 'hablará', 'hablaremos', 'hablaréis', 'hablarán']);
  eq('hablar', 'cond', ['hablaría', 'hablarías', 'hablaría', 'hablaríamos', 'hablaríais', 'hablarían']);
  eq('hablar', 'subj', ['hable', 'hables', 'hable', 'hablemos', 'habléis', 'hablen']);
  eq('hablar', 'subjimp', ['hablara', 'hablaras', 'hablara', 'habláramos', 'hablarais', 'hablaran']);
  has('hablar', 'subjimp', 3, 'hablásemos');
  eq('hablar', 'imp', [null, 'habla', 'hable', 'hablemos', 'hablad', 'hablen']);
  eq('hablar', 'impneg', [null, 'no hables', 'no hable', 'no hablemos', 'no habléis', 'no hablen']);
  eq('hablar', 'perf', ['he hablado', 'has hablado', 'ha hablado', 'hemos hablado', 'habéis hablado', 'han hablado']);
  eq('hablar', 'prog', ['estoy hablando', 'estás hablando', 'está hablando', 'estamos hablando', 'estáis hablando', 'están hablando']);
  eq('hablar', 'subjplusc', ['hubiera hablado', 'hubieras hablado', 'hubiera hablado', 'hubiéramos hablado', 'hubierais hablado', 'hubieran hablado']);
  eq('comer', 'indef', ['comí', 'comiste', 'comió', 'comimos', 'comisteis', 'comieron']);
  eq('comer', 'imp', [null, 'come', 'coma', 'comamos', 'comed', 'coman']);
  eq('vivir', 'pres', ['vivo', 'vives', 'vive', 'vivimos', 'vivís', 'viven']);
  eq('vivir', 'subj', ['viva', 'vivas', 'viva', 'vivamos', 'viváis', 'vivan']);
});

test('ser / ir / estar / haber / dar / ver / saber', () => {
  eq('ser', 'pres', ['soy', 'eres', 'es', 'somos', 'sois', 'son']);
  eq('ser', 'indef', ['fui', 'fuiste', 'fue', 'fuimos', 'fuisteis', 'fueron']);
  eq('ser', 'imperf', ['era', 'eras', 'era', 'éramos', 'erais', 'eran']);
  eq('ser', 'imp', [null, 'sé', 'sea', 'seamos', 'sed', 'sean']);
  eq('ser', 'subjimp', ['fuera', 'fueras', 'fuera', 'fuéramos', 'fuerais', 'fueran']);
  eq('ir', 'pres', ['voy', 'vas', 'va', 'vamos', 'vais', 'van']);
  eq('ir', 'imperf', ['iba', 'ibas', 'iba', 'íbamos', 'ibais', 'iban']);
  eq('ir', 'fut', ['iré', 'irás', 'irá', 'iremos', 'iréis', 'irán']);
  eq('ir', 'imp', [null, 've', 'vaya', 'vamos', 'id', 'vayan']);
  has('ir', 'imp', 3, 'vayamos');
  eq('ir', 'impneg', [null, 'no vayas', 'no vaya', 'no vayamos', 'no vayáis', 'no vayan']);
  eq('ir', 'prog', ['estoy yendo', 'estás yendo', 'está yendo', 'estamos yendo', 'estáis yendo', 'están yendo']);
  eq('estar', 'indef', ['estuve', 'estuviste', 'estuvo', 'estuvimos', 'estuvisteis', 'estuvieron']);
  eq('estar', 'imp', [null, 'está', 'esté', 'estemos', 'estad', 'estén']);
  eq('haber', 'pres', ['he', 'has', 'ha', 'hemos', 'habéis', 'han']);
  eq('haber', 'fut', ['habré', 'habrás', 'habrá', 'habremos', 'habréis', 'habrán']);
  eq('haber', 'indef', ['hube', 'hubiste', 'hubo', 'hubimos', 'hubisteis', 'hubieron']);
  eq('haber', 'imp', [null, null, null, null, null, null]);
  eq('dar', 'indef', ['di', 'diste', 'dio', 'dimos', 'disteis', 'dieron']);
  eq('dar', 'subj', ['dé', 'des', 'dé', 'demos', 'deis', 'den']);
  eq('dar', 'imp', [null, 'da', 'dé', 'demos', 'dad', 'den']);
  eq('dar', 'subjimp', ['diera', 'dieras', 'diera', 'diéramos', 'dierais', 'dieran']);
  eq('ver', 'pres', ['veo', 'ves', 've', 'vemos', 'veis', 'ven']);
  eq('ver', 'indef', ['vi', 'viste', 'vio', 'vimos', 'visteis', 'vieron']);
  eq('ver', 'imperf', ['veía', 'veías', 'veía', 'veíamos', 'veíais', 'veían']);
  eq('ver', 'subj', ['vea', 'veas', 'vea', 'veamos', 'veáis', 'vean']);
  eq('ver', 'fut', ['veré', 'verás', 'verá', 'veremos', 'veréis', 'verán']);
  eq('ver', 'perf', ['he visto', 'has visto', 'ha visto', 'hemos visto', 'habéis visto', 'han visto']);
  eq('saber', 'pres', ['sé', 'sabes', 'sabe', 'sabemos', 'sabéis', 'saben']);
  eq('saber', 'indef', ['supe', 'supiste', 'supo', 'supimos', 'supisteis', 'supieron']);
  eq('saber', 'fut', ['sabré', 'sabrás', 'sabrá', 'sabremos', 'sabréis', 'sabrán']);
  eq('saber', 'imp', [null, 'sabe', 'sepa', 'sepamos', 'sabed', 'sepan']);
  eq('caber', 'pres', ['quepo', 'cabes', 'cabe', 'cabemos', 'cabéis', 'caben']);
  eq('caber', 'subj', ['quepa', 'quepas', 'quepa', 'quepamos', 'quepáis', 'quepan']);
});

test('tener / hacer / decir / venir / poner / salir / poder / querer', () => {
  eq('tener', 'pres', ['tengo', 'tienes', 'tiene', 'tenemos', 'tenéis', 'tienen']);
  eq('tener', 'indef', ['tuve', 'tuviste', 'tuvo', 'tuvimos', 'tuvisteis', 'tuvieron']);
  eq('tener', 'fut', ['tendré', 'tendrás', 'tendrá', 'tendremos', 'tendréis', 'tendrán']);
  eq('tener', 'subj', ['tenga', 'tengas', 'tenga', 'tengamos', 'tengáis', 'tengan']);
  eq('tener', 'imp', [null, 'ten', 'tenga', 'tengamos', 'tened', 'tengan']);
  eq('tener', 'subjimp', ['tuviera', 'tuvieras', 'tuviera', 'tuviéramos', 'tuvierais', 'tuvieran']);
  eq('hacer', 'pres', ['hago', 'haces', 'hace', 'hacemos', 'hacéis', 'hacen']);
  eq('hacer', 'indef', ['hice', 'hiciste', 'hizo', 'hicimos', 'hicisteis', 'hicieron']);
  eq('hacer', 'cond', ['haría', 'harías', 'haría', 'haríamos', 'haríais', 'harían']);
  eq('hacer', 'imp', [null, 'haz', 'haga', 'hagamos', 'haced', 'hagan']);
  eq('hacer', 'perf', ['he hecho', 'has hecho', 'ha hecho', 'hemos hecho', 'habéis hecho', 'han hecho']);
  eq('decir', 'pres', ['digo', 'dices', 'dice', 'decimos', 'decís', 'dicen']);
  eq('decir', 'indef', ['dije', 'dijiste', 'dijo', 'dijimos', 'dijisteis', 'dijeron']);
  eq('decir', 'fut', ['diré', 'dirás', 'dirá', 'diremos', 'diréis', 'dirán']);
  eq('decir', 'imp', [null, 'di', 'diga', 'digamos', 'decid', 'digan']);
  eq('decir', 'prog', ['estoy diciendo', 'estás diciendo', 'está diciendo', 'estamos diciendo', 'estáis diciendo', 'están diciendo']);
  eq('decir', 'subjimp', ['dijera', 'dijeras', 'dijera', 'dijéramos', 'dijerais', 'dijeran']);
  eq('venir', 'pres', ['vengo', 'vienes', 'viene', 'venimos', 'venís', 'vienen']);
  eq('venir', 'indef', ['vine', 'viniste', 'vino', 'vinimos', 'vinisteis', 'vinieron']);
  eq('venir', 'imp', [null, 'ven', 'venga', 'vengamos', 'venid', 'vengan']);
  assert.equal(conjugate('venir').pp, 'venido');
  assert.equal(conjugate('venir').T.prog[0][0], 'estoy viniendo');
  eq('poner', 'indef', ['puse', 'pusiste', 'puso', 'pusimos', 'pusisteis', 'pusieron']);
  eq('poner', 'perf', ['he puesto', 'has puesto', 'ha puesto', 'hemos puesto', 'habéis puesto', 'han puesto']);
  eq('salir', 'fut', ['saldré', 'saldrás', 'saldrá', 'saldremos', 'saldréis', 'saldrán']);
  eq('salir', 'imp', [null, 'sal', 'salga', 'salgamos', 'salid', 'salgan']);
  eq('poder', 'pres', ['puedo', 'puedes', 'puede', 'podemos', 'podéis', 'pueden']);
  eq('poder', 'indef', ['pude', 'pudiste', 'pudo', 'pudimos', 'pudisteis', 'pudieron']);
  eq('poder', 'subj', ['pueda', 'puedas', 'pueda', 'podamos', 'podáis', 'puedan']);
  assert.equal(conjugate('poder').ger, 'pudiendo');
  assert.equal(conjugate('poder').T.prog[0], null, 'глагол состояния — без estar + gerundio');
  eq('querer', 'indef', ['quise', 'quisiste', 'quiso', 'quisimos', 'quisisteis', 'quisieron']);
  eq('querer', 'fut', ['querré', 'querrás', 'querrá', 'querremos', 'querréis', 'querrán']);
  eq('valer', 'pres', ['valgo', 'vales', 'vale', 'valemos', 'valéis', 'valen']);
  assert.equal(conjugate('valer').T.imp[1], null, 'императив valer в речи не используется (noimp)');
  eq('andar', 'indef', ['anduve', 'anduviste', 'anduvo', 'anduvimos', 'anduvisteis', 'anduvieron']);
  eq('traer', 'indef', ['traje', 'trajiste', 'trajo', 'trajimos', 'trajisteis', 'trajeron']);
  eq('traer', 'subj', ['traiga', 'traigas', 'traiga', 'traigamos', 'traigáis', 'traigan']);
  assert.equal(conjugate('traer').pp, 'traído');
  assert.equal(conjugate('traer').ger, 'trayendo');
});

test('stem changes', () => {
  eq('pensar', 'pres', ['pienso', 'piensas', 'piensa', 'pensamos', 'pensáis', 'piensan']);
  eq('pensar', 'subj', ['piense', 'pienses', 'piense', 'pensemos', 'penséis', 'piensen']);
  eq('pensar', 'imp', [null, 'piensa', 'piense', 'pensemos', 'pensad', 'piensen']);
  eq('dormir', 'pres', ['duermo', 'duermes', 'duerme', 'dormimos', 'dormís', 'duermen']);
  eq('dormir', 'indef', ['dormí', 'dormiste', 'durmió', 'dormimos', 'dormisteis', 'durmieron']);
  eq('dormir', 'subj', ['duerma', 'duermas', 'duerma', 'durmamos', 'durmáis', 'duerman']);
  assert.equal(conjugate('dormir').T.prog[0][0], 'estoy durmiendo');
  eq('dormir', 'subjimp', ['durmiera', 'durmieras', 'durmiera', 'durmiéramos', 'durmierais', 'durmieran']);
  eq('pedir', 'pres', ['pido', 'pides', 'pide', 'pedimos', 'pedís', 'piden']);
  eq('pedir', 'indef', ['pedí', 'pediste', 'pidió', 'pedimos', 'pedisteis', 'pidieron']);
  eq('pedir', 'subj', ['pida', 'pidas', 'pida', 'pidamos', 'pidáis', 'pidan']);
  eq('sentir', 'indef', ['sentí', 'sentiste', 'sintió', 'sentimos', 'sentisteis', 'sintieron']);
  eq('sentir', 'subj', ['sienta', 'sientas', 'sienta', 'sintamos', 'sintáis', 'sientan']);
  assert.equal(conjugate('sentir').T.prog[2][0], 'está sintiendo');
  eq('jugar', 'pres', ['juego', 'juegas', 'juega', 'jugamos', 'jugáis', 'juegan']);
  eq('jugar', 'indef', ['jugué', 'jugaste', 'jugó', 'jugamos', 'jugasteis', 'jugaron']);
  eq('jugar', 'subj', ['juegue', 'juegues', 'juegue', 'juguemos', 'juguéis', 'jueguen']);
  eq('morir', 'indef', ['morí', 'moriste', 'murió', 'morimos', 'moristeis', 'murieron']);
  assert.equal(conjugate('morir').pp, 'muerto');
  eq('oler', 'pres', ['huelo', 'hueles', 'huele', 'olemos', 'oléis', 'huelen']);
  eq('oler', 'subj', ['huela', 'huelas', 'huela', 'olamos', 'oláis', 'huelan']);
  eq('adquirir', 'pres', ['adquiero', 'adquieres', 'adquiere', 'adquirimos', 'adquirís', 'adquieren']);
  eq('adquirir', 'subj', ['adquiera', 'adquieras', 'adquiera', 'adquiramos', 'adquiráis', 'adquieran']);
  eq('volver', 'pres', ['vuelvo', 'vuelves', 'vuelve', 'volvemos', 'volvéis', 'vuelven']);
  eq('comprobar', 'pres', ['compruebo', 'compruebas', 'comprueba', 'comprobamos', 'comprobáis', 'comprueban']);
  eq('recomendar', 'pres', ['recomiendo', 'recomiendas', 'recomienda', 'recomendamos', 'recomendáis', 'recomiendan']);
  eq('seguir', 'pres', ['sigo', 'sigues', 'sigue', 'seguimos', 'seguís', 'siguen']);
  eq('seguir', 'indef', ['seguí', 'seguiste', 'siguió', 'seguimos', 'seguisteis', 'siguieron']);
  eq('seguir', 'subj', ['siga', 'sigas', 'siga', 'sigamos', 'sigáis', 'sigan']);
  assert.equal(conjugate('seguir').T.prog[0][0], 'estoy siguiendo');
  eq('elegir', 'pres', ['elijo', 'eliges', 'elige', 'elegimos', 'elegís', 'eligen']);
  eq('elegir', 'subj', ['elija', 'elijas', 'elija', 'elijamos', 'elijáis', 'elijan']);
  eq('corregir', 'indef', ['corregí', 'corregiste', 'corrigió', 'corregimos', 'corregisteis', 'corrigieron']);
  eq('torcer', 'pres', ['tuerzo', 'tuerces', 'tuerce', 'torcemos', 'torcéis', 'tuercen']);
  eq('torcer', 'subj', ['tuerza', 'tuerzas', 'tuerza', 'torzamos', 'torzáis', 'tuerzan']);
  eq('sonreír', 'pres', ['sonrío', 'sonríes', 'sonríe', 'sonreímos', 'sonreís', 'sonríen']);
});

test('spelling changes', () => {
  eq('buscar', 'indef', ['busqué', 'buscaste', 'buscó', 'buscamos', 'buscasteis', 'buscaron']);
  eq('buscar', 'subj', ['busque', 'busques', 'busque', 'busquemos', 'busquéis', 'busquen']);
  eq('llegar', 'indef', ['llegué', 'llegaste', 'llegó', 'llegamos', 'llegasteis', 'llegaron']);
  eq('empezar', 'indef', ['empecé', 'empezaste', 'empezó', 'empezamos', 'empezasteis', 'empezaron']);
  eq('empezar', 'subj', ['empiece', 'empieces', 'empiece', 'empecemos', 'empecéis', 'empiecen']);
  eq('almorzar', 'subj', ['almuerce', 'almuerces', 'almuerce', 'almorcemos', 'almorcéis', 'almuercen']);
  eq('coger', 'pres', ['cojo', 'coges', 'coge', 'cogemos', 'cogéis', 'cogen']);
  eq('vencer', 'pres', ['venzo', 'vences', 'vence', 'vencemos', 'vencéis', 'vencen']);
  eq('distinguir', 'pres', ['distingo', 'distingues', 'distingue', 'distinguimos', 'distinguís', 'distinguen']);
  eq('averiguar', 'indef', ['averigüé', 'averiguaste', 'averiguó', 'averiguamos', 'averiguasteis', 'averiguaron']);
  eq('averiguar', 'subj', ['averigüe', 'averigües', 'averigüe', 'averigüemos', 'averigüéis', 'averigüen']);
  eq('leer', 'indef', ['leí', 'leíste', 'leyó', 'leímos', 'leísteis', 'leyeron']);
  assert.equal(conjugate('leer').pp, 'leído');
  assert.equal(conjugate('leer').T.prog[0][0], 'estoy leyendo');
  eq('leer', 'subjimp', ['leyera', 'leyeras', 'leyera', 'leyéramos', 'leyerais', 'leyeran']);
  eq('creer', 'indef', ['creí', 'creíste', 'creyó', 'creímos', 'creísteis', 'creyeron']);
  eq('caer', 'indef', ['caí', 'caíste', 'cayó', 'caímos', 'caísteis', 'cayeron']);
  eq('caer', 'pres', ['caigo', 'caes', 'cae', 'caemos', 'caéis', 'caen']);
  assert.equal(conjugate('caer').pp, 'caído');
  eq('oír', 'pres', ['oigo', 'oyes', 'oye', 'oímos', 'oís', 'oyen']);
  eq('oír', 'indef', ['oí', 'oíste', 'oyó', 'oímos', 'oísteis', 'oyeron']);
  eq('oír', 'imp', [null, 'oye', 'oiga', 'oigamos', 'oíd', 'oigan']);
  eq('oír', 'fut', ['oiré', 'oirás', 'oirá', 'oiremos', 'oiréis', 'oirán']);
  eq('oír', 'imperf', ['oía', 'oías', 'oía', 'oíamos', 'oíais', 'oían']);
  assert.equal(conjugate('oír').pp, 'oído');
  eq('construir', 'pres', ['construyo', 'construyes', 'construye', 'construimos', 'construís', 'construyen']);
  eq('construir', 'indef', ['construí', 'construiste', 'construyó', 'construimos', 'construisteis', 'construyeron']);
  eq('construir', 'subj', ['construya', 'construyas', 'construya', 'construyamos', 'construyáis', 'construyan']);
  assert.equal(conjugate('construir').pp, 'construido');
  assert.equal(conjugate('construir').T.prog[0][0], 'estoy construyendo');
  eq('enviar', 'pres', ['envío', 'envías', 'envía', 'enviamos', 'enviáis', 'envían']);
  eq('enviar', 'subj', ['envíe', 'envíes', 'envíe', 'enviemos', 'enviéis', 'envíen']);
  eq('enviar', 'indef', ['envié', 'enviaste', 'envió', 'enviamos', 'enviasteis', 'enviaron']);
  eq('continuar', 'pres', ['continúo', 'continúas', 'continúa', 'continuamos', 'continuáis', 'continúan']);
  eq('prohibir', 'pres', ['prohíbo', 'prohíbes', 'prohíbe', 'prohibimos', 'prohibís', 'prohíben']);
  eq('esquiar', 'indef', ['esquié', 'esquiaste', 'esquió', 'esquiamos', 'esquiasteis', 'esquiaron']);
  eq('conocer', 'pres', ['conozco', 'conoces', 'conoce', 'conocemos', 'conocéis', 'conocen']);
  eq('conocer', 'subj', ['conozca', 'conozcas', 'conozca', 'conozcamos', 'conozcáis', 'conozcan']);
  eq('conducir', 'indef', ['conduje', 'condujiste', 'condujo', 'condujimos', 'condujisteis', 'condujeron']);
  eq('conducir', 'pres', ['conduzco', 'conduces', 'conduce', 'conducimos', 'conducís', 'conducen']);
});

test('reír family', () => {
  eq('reírse', 'pres', ['me río', 'te ríes', 'se ríe', 'nos reímos', 'os reís', 'se ríen']);
  eq('reírse', 'indef', ['me reí', 'te reíste', 'se rio', 'nos reímos', 'os reísteis', 'se rieron']);
  eq('reírse', 'imp', [null, 'ríete', 'ríase', 'riámonos', 'reíos', 'ríanse']);
  eq('sonreír', 'indef', ['sonreí', 'sonreíste', 'sonrió', 'sonreímos', 'sonreísteis', 'sonrieron']);
  eq('sonreír', 'subj', ['sonría', 'sonrías', 'sonría', 'sonriamos', 'sonriáis', 'sonrían']);
  eq('sonreír', 'imp', [null, 'sonríe', 'sonría', 'sonriamos', 'sonreíd', 'sonrían']);
  eq('sonreír', 'fut', ['sonreiré', 'sonreirás', 'sonreirá', 'sonreiremos', 'sonreiréis', 'sonreirán']);
  assert.equal(conjugate('sonreír').pp, 'sonreído');
});

test('derived verbs', () => {
  eq('mantener', 'pres', ['mantengo', 'mantienes', 'mantiene', 'mantenemos', 'mantenéis', 'mantienen']);
  eq('mantener', 'imp', [null, 'mantén', 'mantenga', 'mantengamos', 'mantened', 'mantengan']);
  eq('mantener', 'fut', ['mantendré', 'mantendrás', 'mantendrá', 'mantendremos', 'mantendréis', 'mantendrán']);
  eq('obtener', 'indef', ['obtuve', 'obtuviste', 'obtuvo', 'obtuvimos', 'obtuvisteis', 'obtuvieron']);
  eq('componer', 'imp', [null, 'compón', 'componga', 'compongamos', 'componed', 'compongan']);
  eq('prevenir', 'imp', [null, 'prevén', 'prevenga', 'prevengamos', 'prevenid', 'prevengan']);
  assert.equal(conjugate('proponer').pp, 'propuesto');
  assert.equal(conjugate('devolver').pp, 'devuelto');
  assert.equal(conjugate('descubrir').pp, 'descubierto');
  assert.equal(conjugate('describir').pp, 'descrito');
  eq('satisfacer', 'pres', ['satisfago', 'satisfaces', 'satisface', 'satisfacemos', 'satisfacéis', 'satisfacen']);
  eq('satisfacer', 'indef', ['satisfice', 'satisficiste', 'satisfizo', 'satisficimos', 'satisficisteis', 'satisficieron']);
  eq('satisfacer', 'fut', ['satisfaré', 'satisfarás', 'satisfará', 'satisfaremos', 'satisfaréis', 'satisfarán']);
  assert.equal(conjugate('satisfacer').pp, 'satisfecho');
  eq('deshacer', 'imp', [null, 'deshaz', 'deshaga', 'deshagamos', 'deshaced', 'deshagan']);
  eq('conseguir', 'pres', ['consigo', 'consigues', 'consigue', 'conseguimos', 'conseguís', 'consiguen']);
  eq('atraer', 'indef', ['atraje', 'atrajiste', 'atrajo', 'atrajimos', 'atrajisteis', 'atrajeron']);
  assert.equal(conjugate('atraer').pp, 'atraído');
  eq('reconocer', 'pres', ['reconozco', 'reconoces', 'reconoce', 'reconocemos', 'reconocéis', 'reconocen']);
  eq('impedir', 'indef', ['impedí', 'impediste', 'impidió', 'impedimos', 'impedisteis', 'impidieron']);
});

test('reflexive verbs', () => {
  eq('levantarse', 'pres', ['me levanto', 'te levantas', 'se levanta', 'nos levantamos', 'os levantáis', 'se levantan']);
  eq('levantarse', 'perf', ['me he levantado', 'te has levantado', 'se ha levantado', 'nos hemos levantado', 'os habéis levantado', 'se han levantado']);
  eq('levantarse', 'imp', [null, 'levántate', 'levántese', 'levantémonos', 'levantaos', 'levántense']);
  eq('levantarse', 'impneg', [null, 'no te levantes', 'no se levante', 'no nos levantemos', 'no os levantéis', 'no se levanten']);
  has('levantarse', 'prog', 0, 'me estoy levantando');
  has('levantarse', 'prog', 0, 'estoy levantándome');
  eq('sentarse', 'imp', [null, 'siéntate', 'siéntese', 'sentémonos', 'sentaos', 'siéntense']);
  eq('vestirse', 'imp', [null, 'vístete', 'vístase', 'vistámonos', 'vestíos', 'vístanse']);
  eq('vestirse', 'pres', ['me visto', 'te vistes', 'se viste', 'nos vestimos', 'os vestís', 'se visten']);
  eq('acostarse', 'imp', [null, 'acuéstate', 'acuéstese', 'acostémonos', 'acostaos', 'acuéstense']);
  eq('dormirse', 'imp', [null, 'duérmete', 'duérmase', 'durmámonos', 'dormíos', 'duérmanse']);
  eq('ponerse', 'imp', [null, 'ponte', 'póngase', 'pongámonos', 'poneos', 'pónganse']);
  eq('irse', 'pres', ['me voy', 'te vas', 'se va', 'nos vamos', 'os vais', 'se van']);
  eq('irse', 'imp', [null, 'vete', 'váyase', 'vámonos', 'idos', 'váyanse']);
  has('irse', 'imp', 4, 'iros');
  eq('irse', 'impneg', [null, 'no te vayas', 'no se vaya', 'no nos vayamos', 'no os vayáis', 'no se vayan']);
  eq('despedirse', 'pres', ['me despido', 'te despides', 'se despide', 'nos despedimos', 'os despedís', 'se despiden']);
  eq('despedirse', 'imp', [null, 'despídete', 'despídase', 'despidámonos', 'despedíos', 'despídanse']);
  eq('graduarse', 'imp', [null, 'gradúate', 'gradúese', 'graduémonos', 'graduaos', 'gradúense']);
  eq('reunirse', 'pres', ['me reúno', 'te reúnes', 'se reúne', 'nos reunimos', 'os reunís', 'se reúnen']);
  eq('hacerse', 'imp', [null, 'hazte', 'hágase', 'hagámonos', 'haceos', 'háganse']);
  eq('divertirse', 'imp', [null, 'diviértete', 'diviértase', 'divirtámonos', 'divertíos', 'diviértanse']);
  eq('quejarse', 'imp', [null, 'quéjate', 'quéjese', 'quejémonos', 'quejaos', 'quéjense']);
  assert.equal(conjugate('levantarse').ger, 'levantándose');
});

test('p3 & noimp', () => {
  assert.deepEqual(personsFor('gustar', 'pres'), [2, 5]);
  eq('gustar', 'imp', [null, null, null, null, null, null]);
  assert.deepEqual(personsFor('hablar', 'imp', false), [1, 2, 3, 5]);
});

test('highlight', () => {
  const segs = highlight('tener', 'pres', 1);
  assert.deepEqual(segs, [['t', null], ['i', 'irr'], ['enes', null]]);
  const b = highlight('buscar', 'indef', 0);
  assert.deepEqual(b, [['bus', null], ['qu', 'orth'], ['é', null]]);
  assert.deepEqual(highlight('hablar', 'pres', 0), [['hablo', null]]);
});

test('all verbs conjugate without errors and with sane output', () => {
  for (const v of VERBS) {
    const c = conjugate(v.inf);
    for (const t of TENSE_IDS) {
      for (const cell of c.T[t]) {
        if (!cell) continue;
        for (const f of cell) {
          assert.ok(typeof f === 'string' && f.length > 1, `${v.inf} ${t}: ${f}`);
          assert.ok(!/undefined|null/.test(f), `${v.inf} ${t}: ${f}`);
          assert.ok(/^[a-záéíóúüñ ]+$/.test(f), `${v.inf} ${t}: ${f}`);
        }
      }
    }
    verbGroups(v.inf);
  }
});
