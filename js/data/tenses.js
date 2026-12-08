// Времена: порядок = учебная последовательность (по программе Instituto Cervantes).
// Здесь испанская часть, общая для всех языков. Тексты на языке ученика — js/data/i18n/tenses.<язык>.js.
// use: испанские примеры употребления; markers: маркеры времени (испанские слова);
// frames: «контекстные рамки» — {S} = подлежащее, ___ = глагол;
// alt — другие времена, которые здесь тоже звучат естественно (не считаются ошибкой);
// noP — лица, с которыми рамка неграмматична (Me alegro de que yo… → нужно me alegro de + инфинитив).

export const TENSES = [
  {
    id: 'pres', es: 'Presente', lvl: 'A1', mood: 'Indicativo', model: 'hablo',
    use: [
      'Trabajo de lunes a viernes.',
      'El agua hierve a cien grados.',
      '¿Qué haces? — Leo un libro.',
      'Mañana salgo a las ocho.',
      'Vivo aquí desde 2020.',
    ],
    markers: ['siempre', 'normalmente', 'todos los días', 'a menudo', 'los lunes', 'nunca', 'ahora'],
    frames: [
      { es: 'Normalmente {S} ___ por la mañana.' },
      { es: '{S} ___ todos los días.' },
      { es: 'A menudo {S} ___.' },
      { es: 'Los domingos {S} ___.' },
      { es: 'Casi siempre {S} ___.' },
    ],
  },
  {
    id: 'prog', es: 'Presente continuo', lvl: 'A1', mood: 'Perífrasis', model: 'estoy hablando',
    use: [
      'Estoy hablando por teléfono.',
      'Este mes estamos trabajando mucho.',
    ],
    markers: ['ahora (mismo)', 'en este momento', 'estos días', 'todavía'],
    frames: [
      { es: 'Ahora mismo {S} ___.', alt: ['pres'] },
      { es: 'En este momento {S} ___.', alt: ['pres'] },
      { es: 'Mira, {S} ___ ahora.', alt: ['pres'] },
    ],
  },
  {
    id: 'perf', es: 'Pretérito perfecto', lvl: 'A2', mood: 'Indicativo', model: 'he hablado',
    use: [
      'Hoy he comido paella.',
      '¿Has estado en México?',
      'Ya he terminado, pero todavía no he llamado.',
      'He perdido las llaves.',
    ],
    markers: ['hoy', 'esta mañana', 'esta semana', 'este año', 'ya', 'todavía no', 'alguna vez', 'nunca'],
    frames: [
      { es: 'Hoy {S} ___.', alt: ['pres', 'indef'] },
      { es: 'Esta mañana {S} ___.', alt: ['indef'] },
      { es: 'Este año {S} ya ___ dos veces.', alt: ['indef'] },
      { es: 'Esta semana {S} todavía no ___.', alt: ['indef'] },
      { es: '¿Alguna vez {S} ___?', alt: ['indef'] },
    ],
  },
  {
    id: 'indef', es: 'Pretérito indefinido', lvl: 'A2', mood: 'Indicativo', model: 'hablé',
    use: [
      'Ayer fui al cine con Marta.',
      'Llegué, vi la casa y la compré.',
      'Viví en Madrid tres años.',
    ],
    markers: ['ayer', 'anoche', 'la semana pasada', 'el año pasado', 'en 2015', 'hace dos días', 'de repente'],
    frames: [
      { es: 'Ayer {S} ___.' },
      { es: 'El año pasado {S} ___.', alt: ['imperf'] },
      { es: 'Anoche {S} ___.' },
      { es: 'Hace dos semanas {S} ___.' },
      { es: 'En 2019 {S} ___.', alt: ['imperf'] },
    ],
  },
  {
    id: 'imperf', es: 'Pretérito imperfecto', lvl: 'A2', mood: 'Indicativo', model: 'hablaba',
    use: [
      'De niño jugaba al fútbol todos los días.',
      'Eran las diez y hacía frío.',
      'Leía cuando sonó el teléfono.',
      'Quería un café, por favor.',
    ],
    markers: ['antes', 'de niño / de pequeño', 'siempre', 'a menudo', 'todos los veranos', 'mientras', 'en aquella época'],
    frames: [
      { es: 'Antes {S} siempre ___.' },
      { es: 'En aquella época {S} ___ todos los días.' },
      { es: 'Mientras {S} ___, empezó a llover.' },
      { es: 'Cuando vivíamos en el pueblo, {S} ___ a menudo.' },
    ],
  },
  {
    id: 'fut', es: 'Futuro simple', lvl: 'A2', mood: 'Indicativo', model: 'hablaré',
    use: [
      'El año que viene viajaré a Perú.',
      'Te llamaré mañana. Mañana lloverá.',
      '¿Dónde está Ana? — Estará en casa.',
    ],
    markers: ['mañana', 'pasado mañana', 'la semana que viene', 'el próximo año', 'dentro de dos días', 'algún día'],
    frames: [
      { es: 'Mañana {S} ___.', alt: ['pres'] },
      { es: 'El año que viene {S} ___.', alt: ['pres'] },
      { es: 'Dentro de una semana {S} ___.', alt: ['pres'] },
      { es: 'Algún día {S} ___.' },
    ],
  },
  {
    id: 'imp', es: 'Imperativo afirmativo', lvl: 'A2', mood: 'Imperativo', model: 'habla',
    use: [
      'Abre la ventana, por favor.',
      'Duerme más y bebe agua.',
      '¡Vamos! ¡Comamos juntos!',
    ],
    markers: ['por favor', 'ahora', 'ya'],
    frames: [
      { es: '¡___ ahora mismo! ({S})' },
      { es: 'Por favor, ___ ({S}).' },
      { es: '¡___ ya, que es tarde! ({S})' },
    ],
  },
  {
    id: 'cond', es: 'Condicional simple', lvl: 'B1', mood: 'Indicativo', model: 'hablaría',
    use: [
      'Con más dinero viajaría por todo el mundo.',
      '¿Podrías ayudarme?',
      'Yo que tú, hablaría con ella.',
      'Dijo que vendría.',
    ],
    markers: ['yo que tú', 'en tu lugar', 'me gustaría', 'con más tiempo', 'en ese caso'],
    frames: [
      { es: 'Con más tiempo, {S} ___.' },
      { es: 'En ese caso, {S} ___.', alt: ['fut', 'pres'] },
      { es: 'Me dijeron que {S} ___ al día siguiente.', alt: ['subjimp'] },
    ],
  },
  {
    id: 'plusc', es: 'Pretérito pluscuamperfecto', lvl: 'B1', mood: 'Indicativo', model: 'había hablado',
    use: [
      'Cuando llegué, la película ya había empezado.',
      'Nunca había visto el mar antes de aquel viaje.',
      'Me dijo que había perdido el tren.',
    ],
    markers: ['ya', 'todavía no', 'nunca antes', 'cuando llegué…', 'antes de…'],
    frames: [
      { es: 'Cuando llegué, {S} ya ___.', alt: ['imperf'] },
      { es: 'Antes de aquel viaje, {S} nunca ___.', alt: ['indef'] },
      { es: 'Me contaron que {S} ya ___.', alt: ['indef', 'imperf'] },
    ],
  },
  {
    id: 'subj', es: 'Presente de subjuntivo', lvl: 'B1', mood: 'Subjuntivo', model: 'hable',
    use: [
      'Quiero que vengas a mi fiesta.',
      'Me alegra que estés aquí.',
      'No creo que llueva hoy.',
      'Es importante que estudies.',
      'Cuando llegues, llámame.',
      'Ojalá haga sol mañana.',
    ],
    markers: ['quiero que', 'espero que', 'ojalá', 'es importante que', 'es posible que', 'no creo que', 'cuando', 'para que'],
    frames: [
      { es: 'Es importante que {S} ___.' },
      { es: 'Ojalá {S} ___.', alt: ['subjimp', 'subjperf', 'subjplusc'] },
      { es: 'Es posible que {S} ___ mañana.' },
      { es: 'Cuando {S} ___, avísame.' },
      { es: 'No creo que {S} ___.', alt: ['subjperf'] },
    ],
  },
  {
    id: 'impneg', es: 'Imperativo negativo', lvl: 'B1', mood: 'Imperativo', model: 'no hables',
    use: [
      'No toques eso.',
      'No se preocupe, señora.',
    ],
    markers: ['no', 'nunca', 'tampoco'],
    frames: [
      { es: '¡No ___ ahora! ({S})' },
      { es: 'Por favor, no ___ ({S}).' },
    ],
  },
  {
    id: 'subjperf', es: 'Pretérito perfecto de subjuntivo', lvl: 'B1', mood: 'Subjuntivo', model: 'haya hablado',
    use: [
      'Espero que hayas dormido bien.',
      'No creo que haya llegado todavía.',
      'Me alegro de que hayáis venido.',
    ],
    markers: ['espero que… ya', 'no creo que', 'me alegro de que', 'cuando hayas terminado'],
    frames: [
      { es: 'Espero que {S} ya ___.', alt: ['subj'], noP: [0] },
      { es: 'Me alegro de que {S} ___.', alt: ['subj'], noP: [0] },
      { es: 'Es posible que {S} ya ___.', alt: ['subj'] },
      { es: 'No creo que {S} ya ___.', alt: ['subj'] },
    ],
  },
  {
    id: 'subjimp', es: 'Pretérito imperfecto de subjuntivo', lvl: 'B2', mood: 'Subjuntivo', model: 'hablara',
    use: [
      'Si tuviera tiempo, aprendería japonés.',
      'Quería que vinieras.',
      'Ojalá fuera verano.',
      'Habla como si lo supiera todo.',
    ],
    markers: ['si', 'quería que', 'me pidió que', 'ojalá', 'como si'],
    frames: [
      { es: 'Si {S} ___, todo sería más fácil.' },
      { es: 'Mi madre quería que {S} ___.' },
      { es: 'Ojalá {S} ___ más a menudo.', alt: ['subj'] },
      { es: 'Me pidieron que {S} ___.' },
    ],
  },
  {
    id: 'futperf', es: 'Futuro perfecto', lvl: 'B2', mood: 'Indicativo', model: 'habré hablado',
    use: [
      'Para el viernes habré terminado el proyecto.',
      '¿Por qué no viene? — Se habrá dormido.',
    ],
    markers: ['para mañana', 'para entonces', 'a las diez ya', 'dentro de un año'],
    frames: [
      { es: 'Para mañana {S} ya ___.', alt: ['fut'] },
      { es: 'Mañana a las diez {S} ya ___.', alt: ['fut'] },
      { es: 'Dentro de un año {S} ya ___.', alt: ['fut'] },
    ],
  },
  {
    id: 'condperf', es: 'Condicional compuesto', lvl: 'B2', mood: 'Indicativo', model: 'habría hablado',
    use: [
      'Con más tiempo, habría visitado el museo.',
      'Yo en tu lugar no lo habría hecho.',
      'Si lo hubiera sabido, habría venido.',
    ],
    markers: ['yo en tu lugar', 'con más tiempo', 'de haberlo sabido', 'si hubiera…'],
    frames: [
      { es: 'De haberlo sabido, {S} ___.' },
      { es: 'Con más tiempo, {S} ___ entonces.' },
      { es: 'Yo pensaba que {S} ya ___.', alt: ['plusc'], noP: [0] },
    ],
  },
  {
    id: 'subjplusc', es: 'Pluscuamperfecto de subjuntivo', lvl: 'B2', mood: 'Subjuntivo', model: 'hubiera hablado',
    use: [
      'Si hubiera estudiado más, habría aprobado.',
      'Ojalá no hubiera dicho eso.',
      'Me sorprendió que no hubieran llamado.',
    ],
    markers: ['si', 'ojalá', 'como si', 'me molestó que'],
    frames: [
      { es: 'Si {S} ___, habría sido mejor.' },
      { es: 'Ojalá {S} ___ antes.', alt: ['subjimp'] },
      { es: 'No creía que {S} ya ___.', alt: ['subjimp'] },
    ],
  },
];

export const TENSE = Object.fromEntries(TENSES.map((t, i) => [t.id, { ...t, order: i }]));
export const IMPERATIVE = new Set(['imp', 'impneg']);

// Подлежащие для рамок
export const SUBJECTS = [['yo'], ['tú'], ['él', 'ella', 'usted'], ['nosotros', 'nosotras'], ['vosotros', 'vosotras'], ['ellos', 'ellas', 'ustedes']];
export const ADDRESSEE = [null, 'tú', 'usted', 'nosotros', 'vosotros', 'ustedes'];
