// Времена: порядок = учебная последовательность (по программе Instituto Cervantes).
// use: [{ t: объяснение, es: пример, ru: перевод }]
// frames: «контекстные рамки» — {S} = подлежащее, ___ = глагол; why — подсказка, почему это время;
// alt — другие времена, которые здесь тоже звучат естественно (не считаются ошибкой);
// noP — лица, с которыми рамка неграмматична (Me alegro de que yo… → нужно me alegro de + инфинитив).

export const TENSES = [
  {
    id: 'pres', es: 'Presente', ru: 'Настоящее время', lvl: 'A1', mood: 'Indicativo', model: 'hablo',
    what: 'Что происходит обычно, всегда или сейчас; факты; запланированное ближайшее будущее.',
    use: [
      { t: 'Привычки и регулярные действия', es: 'Trabajo de lunes a viernes.', ru: 'Я работаю с понедельника по пятницу.' },
      { t: 'Факты и общие истины', es: 'El agua hierve a cien grados.', ru: 'Вода кипит при ста градусах.' },
      { t: 'Действие в момент речи', es: '¿Qué haces? — Leo un libro.', ru: 'Что делаешь? — Читаю книгу.' },
      { t: 'Запланированное будущее', es: 'Mañana salgo a las ocho.', ru: 'Завтра я выхожу в восемь.' },
      { t: 'Длится до сих пор (desde, hace)', es: 'Vivo aquí desde 2020.', ru: 'Я живу здесь с 2020 года.' },
    ],
    form: 'Основа инфинитива + окончания: -ar → o, as, a, amos, áis, an; -er → o, es, e, emos, éis, en; -ir → o, es, e, imos, ís, en.',
    irr: [
      'Корень меняется под ударением во всех лицах, кроме nosotros/vosotros («сапожок»): e→ie (pienso), o→ue (puedo), e→i (pido), u→ue (juego).',
      'Особая форма yo: tengo, vengo, pongo, salgo, hago, digo, traigo, conozco, sé, veo, doy, estoy, quepo.',
      'Полностью неправильные: ser (soy, eres…), ir (voy, vas…), haber (he, has…).',
    ],
    markers: ['siempre — всегда', 'normalmente — обычно', 'todos los días — каждый день', 'a menudo — часто', 'los lunes — по понедельникам', 'nunca — никогда', 'ahora — сейчас'],
    tips: [
      'hablo (я говорю) ≠ habló (он сказал): ударение меняет время и лицо!',
      'У vosotros ударение пишется всегда: habláis, coméis, vivís.',
    ],
    frames: [
      { es: 'Normalmente {S} ___ por la mañana.', why: 'normalmente → привычка → Presente' },
      { es: '{S} ___ todos los días.', why: 'todos los días → регулярное действие → Presente' },
      { es: 'A menudo {S} ___.', why: 'a menudo → обычное действие → Presente' },
      { es: 'Los domingos {S} ___.', why: 'los domingos → регулярность → Presente' },
      { es: 'Casi siempre {S} ___.', why: 'casi siempre → привычка → Presente' },
    ],
  },
  {
    id: 'prog', es: 'Presente continuo', ru: 'Настоящее длительное (estar + gerundio)', lvl: 'A1', mood: 'Perífrasis', model: 'estoy hablando',
    what: 'Действие, которое происходит прямо сейчас или в текущий временный период.',
    use: [
      { t: 'Прямо сейчас', es: 'Estoy hablando por teléfono.', ru: 'Я сейчас говорю по телефону.' },
      { t: 'Временная ситуация', es: 'Este mes estamos trabajando mucho.', ru: 'В этом месяце мы много работаем.' },
    ],
    form: 'estar (estoy, estás, está, estamos, estáis, están) + герундий: -ar → -ando (hablando), -er/-ir → -iendo (comiendo, viviendo).',
    irr: [
      '-ir с изменением корня: e→i (pidiendo, diciendo, sintiendo, viniendo), o→u (durmiendo, muriendo).',
      'Гласная перед окончанием → -yendo: leyendo, oyendo, cayendo, trayendo, construyendo; ir → yendo.',
      'poder → pudiendo.',
    ],
    markers: ['ahora (mismo) — прямо сейчас', 'en este momento — в данный момент', 'estos días — в эти дни', 'todavía — всё ещё'],
    tips: [
      'Возвратные: «me estoy duchando» = «estoy duchándome» — оба варианта верны.',
      'Глаголы состояния (ser, tener, saber, conocer) в этой конструкции почти не используют.',
    ],
    frames: [
      { es: 'Ahora mismo {S} ___.', why: 'ahora mismo → действие в процессе → estar + gerundio', alt: ['pres'] },
      { es: 'En este momento {S} ___.', why: 'en este momento → прямо сейчас → estar + gerundio', alt: ['pres'] },
      { es: 'Mira, {S} ___ ahora.', why: 'mira… ahora → происходит на глазах → estar + gerundio', alt: ['pres'] },
    ],
  },
  {
    id: 'perf', es: 'Pretérito perfecto', ru: 'Прошедшее, связанное с настоящим', lvl: 'A2', mood: 'Indicativo', model: 'he hablado',
    what: 'Прошедшее действие в периоде, который ещё не закончился (сегодня, эта неделя), или жизненный опыт.',
    use: [
      { t: 'Сегодня / на этой неделе / в этом году', es: 'Hoy he comido paella.', ru: 'Сегодня я ел паэлью.' },
      { t: 'Опыт «когда-либо»', es: '¿Has estado en México?', ru: 'Ты бывал в Мексике?' },
      { t: 'Ya / todavía no', es: 'Ya he terminado, pero todavía no he llamado.', ru: 'Я уже закончил, но ещё не позвонил.' },
      { t: 'Результат важен сейчас', es: 'He perdido las llaves.', ru: 'Я потерял ключи (и их нет).' },
    ],
    form: 'haber (he, has, ha, hemos, habéis, han) + participio: -ar → -ado, -er/-ir → -ido. Причастие не изменяется.',
    irr: [
      'Неправильные причастия: abierto, cubierto, dicho, escrito, hecho, muerto, puesto, roto, visto, vuelto, resuelto, descubierto.',
      'Ударение на í после гласной: leído, oído, traído, caído, creído.',
    ],
    markers: ['hoy — сегодня', 'esta mañana — этим утром', 'esta semana — на этой неделе', 'este año — в этом году', 'ya — уже', 'todavía no — ещё не', 'alguna vez — когда-нибудь', 'nunca — никогда'],
    tips: [
      'В Испании perfecto — для «сегодня»; в Латинской Америке в таких случаях чаще используют indefinido.',
      'Между haber и причастием ничего не вставляют: «Lo he hecho», а не «He lo hecho».',
    ],
    frames: [
      { es: 'Hoy {S} ___.', why: 'hoy → период ещё не закончился → Pretérito perfecto', alt: ['pres', 'indef'] },
      { es: 'Esta mañana {S} ___.', why: 'esta mañana → сегодняшний период → Pretérito perfecto', alt: ['indef'] },
      { es: 'Este año {S} ya ___ dos veces.', why: 'este año + ya → незаконченный период → Pretérito perfecto', alt: ['indef'] },
      { es: 'Esta semana {S} todavía no ___.', why: 'todavía no → Pretérito perfecto', alt: ['indef'] },
      { es: '¿Alguna vez {S} ___?', why: 'alguna vez → жизненный опыт → Pretérito perfecto', alt: ['indef'] },
    ],
  },
  {
    id: 'indef', es: 'Pretérito indefinido', ru: 'Простое прошедшее (завершённое)', lvl: 'A2', mood: 'Indicativo', model: 'hablé',
    what: 'Завершённое действие в законченном периоде прошлого (вчера, в 2010 году). Похоже на русский совершенный вид: «сделал».',
    use: [
      { t: 'Завершённое событие', es: 'Ayer fui al cine con Marta.', ru: 'Вчера я сходил в кино с Мартой.' },
      { t: 'Цепочка действий', es: 'Llegué, vi la casa y la compré.', ru: 'Я приехал, увидел дом и купил его.' },
      { t: 'Ограниченный срок', es: 'Viví en Madrid tres años.', ru: 'Я прожил в Мадриде три года.' },
    ],
    form: '-ar → é, aste, ó, amos, asteis, aron; -er/-ir → í, iste, ió, imos, isteis, ieron.',
    irr: [
      'Сильные основы (окончания без ударения): tuve, estuve, pude, puse, supe, quise, vine, hice (hizo), anduve, dije (dijeron), traje, conduje.',
      'ser и ir совпадают: fui, fuiste, fue, fuimos, fuisteis, fueron. dar → di, dio; ver → vi, vio.',
      '-ir с изменением корня меняют e→i, o→u только в 3-м лице: pidió, pidieron, durmió, durmieron.',
      'Орфография: busqué, llegué, empecé (только yo); leyó, cayó, construyó, oyó.',
    ],
    markers: ['ayer — вчера', 'anoche — вчера вечером', 'la semana pasada — на прошлой неделе', 'el año pasado — в прошлом году', 'en 2015 — в 2015 году', 'hace dos días — два дня назад', 'de repente — вдруг'],
    tips: [
      'nosotros у -ar и -ir совпадает с presente (hablamos, vivimos) — время понятно из контекста.',
      'Сильные формы пишутся без ударения: tuve, hizo, dijo, vino.',
    ],
    frames: [
      { es: 'Ayer {S} ___.', why: 'ayer → законченный период → Indefinido' },
      { es: 'El año pasado {S} ___.', why: 'el año pasado → законченный период → Indefinido', alt: ['imperf'] },
      { es: 'Anoche {S} ___.', why: 'anoche → конкретный момент в прошлом → Indefinido' },
      { es: 'Hace dos semanas {S} ___.', why: 'hace + срок → завершённое событие → Indefinido' },
      { es: 'En 2019 {S} ___.', why: 'год в прошлом → Indefinido', alt: ['imperf'] },
    ],
  },
  {
    id: 'imperf', es: 'Pretérito imperfecto', ru: 'Прошедшее незавершённое', lvl: 'A2', mood: 'Indicativo', model: 'hablaba',
    what: 'Фон, описание, привычки в прошлом. Похоже на несовершенный вид: «делал, бывало».',
    use: [
      { t: 'Привычки в прошлом', es: 'De niño jugaba al fútbol todos los días.', ru: 'В детстве я играл в футбол каждый день.' },
      { t: 'Описание: время, погода, возраст', es: 'Eran las diez y hacía frío.', ru: 'Было десять часов, и было холодно.' },
      { t: 'Действие в процессе, которое прервали', es: 'Leía cuando sonó el teléfono.', ru: 'Я читал, когда зазвонил телефон.' },
      { t: 'Вежливая просьба', es: 'Quería un café, por favor.', ru: 'Я хотел бы кофе, пожалуйста.' },
    ],
    form: '-ar → aba, abas, aba, ábamos, abais, aban; -er/-ir → ía, ías, ía, íamos, íais, ían.',
    irr: ['Всего три неправильных глагола: ser (era), ir (iba), ver (veía).'],
    markers: ['antes — раньше', 'de niño / de pequeño — в детстве', 'siempre — всегда', 'a menudo — часто', 'todos los veranos — каждое лето', 'mientras — пока', 'en aquella época — в то время'],
    tips: [
      'Indefinido — «что случилось» (событие), imperfecto — «как было» (фон).',
      'Mientras yo cocinaba (фон), llegó Ana (событие).',
    ],
    frames: [
      { es: 'Antes {S} siempre ___.', why: 'antes + siempre → привычка в прошлом → Imperfecto' },
      { es: 'En aquella época {S} ___ todos los días.', why: 'en aquella época → описание прошлого → Imperfecto' },
      { es: 'Mientras {S} ___, empezó a llover.', why: 'mientras → фоновое действие → Imperfecto' },
      { es: 'Cuando vivíamos en el pueblo, {S} ___ a menudo.', why: 'a menudo в прошлом → привычка → Imperfecto' },
    ],
  },
  {
    id: 'fut', es: 'Futuro simple', ru: 'Будущее время', lvl: 'A2', mood: 'Indicativo', model: 'hablaré',
    what: 'Будущие действия, обещания, прогнозы — и предположения о настоящем.',
    use: [
      { t: 'Будущее', es: 'El año que viene viajaré a Perú.', ru: 'В следующем году я поеду в Перу.' },
      { t: 'Обещание или прогноз', es: 'Te llamaré mañana. Mañana lloverá.', ru: 'Я позвоню тебе завтра. Завтра будет дождь.' },
      { t: 'Предположение о настоящем', es: '¿Dónde está Ana? — Estará en casa.', ru: 'Где Ана? — Наверное, дома.' },
    ],
    form: 'Весь инфинитив + é, ás, á, emos, éis, án (одинаково для -ar, -er, -ir).',
    irr: ['12 особых основ: tendr-, pondr-, saldr-, vendr-, valdr-, podr-, sabr-, cabr-, habr-, querr-, har-, dir-. Окончания те же: tendré, haré, diré.'],
    markers: ['mañana — завтра', 'pasado mañana — послезавтра', 'la semana que viene — на следующей неделе', 'el próximo año — в следующем году', 'dentro de dos días — через два дня', 'algún día — когда-нибудь'],
    tips: ['В разговоре часто говорят «ir a + инфинитив»: Voy a comer. Futuro звучит увереннее или как обещание.'],
    frames: [
      { es: 'Mañana {S} ___.', why: 'mañana → будущее → Futuro', alt: ['pres'] },
      { es: 'El año que viene {S} ___.', why: 'el año que viene → Futuro', alt: ['pres'] },
      { es: 'Dentro de una semana {S} ___.', why: 'dentro de… → через какое-то время → Futuro', alt: ['pres'] },
      { es: 'Algún día {S} ___.', why: 'algún día → когда-нибудь → Futuro' },
    ],
  },
  {
    id: 'imp', es: 'Imperativo afirmativo', ru: 'Повелительное наклонение', lvl: 'A2', mood: 'Imperativo', model: 'habla',
    what: 'Просьба, приказ, совет, инструкция: «говори!», «садитесь!», «давайте пойдём!».',
    use: [
      { t: 'Просьбы и инструкции', es: 'Abre la ventana, por favor.', ru: 'Открой окно, пожалуйста.' },
      { t: 'Советы', es: 'Duerme más y bebe agua.', ru: 'Спи больше и пей воду.' },
      { t: 'Призыв (nosotros)', es: '¡Vamos! ¡Comamos juntos!', ru: 'Пошли! Давайте поедим вместе!' },
    ],
    form: 'tú = 3-е лицо presente (habla, come, escribe); vosotros = инфинитив с -d вместо -r (hablad, comed, escribid); usted, nosotros, ustedes = presente de subjuntivo (hable, hablemos, hablen).',
    irr: [
      'Особые формы tú: di (decir), haz (hacer), ve (ir), pon (poner), sal (salir), sé (ser), ten (tener), ven (venir).',
      'Местоимения пишутся слитно: siéntate, levántese, dímelo. nosotros теряет -s (sentémonos), vosotros теряет -d (sentaos; исключение — idos).',
    ],
    markers: ['por favor — пожалуйста', 'ahora — сейчас', 'ya — уже, сейчас же'],
    tips: ['Ударение остаётся на том же слоге, поэтому появляется знак: levanta → levántate, siente → siéntese.'],
    frames: [
      { es: '¡___ ahora mismo! ({S})', why: 'приказ → Imperativo' },
      { es: 'Por favor, ___ ({S}).', why: 'просьба → Imperativo' },
      { es: '¡___ ya, que es tarde! ({S})', why: 'побуждение → Imperativo' },
    ],
  },
  {
    id: 'cond', es: 'Condicional simple', ru: 'Условное наклонение («сделал бы»)', lvl: 'B1', mood: 'Indicativo', model: 'hablaría',
    what: '«Сделал бы»: гипотезы, вежливость, советы, будущее с точки зрения прошлого.',
    use: [
      { t: 'Гипотеза', es: 'Con más dinero viajaría por todo el mundo.', ru: 'С бо́льшими деньгами я бы путешествовал по всему миру.' },
      { t: 'Вежливость', es: '¿Podrías ayudarme?', ru: 'Ты не мог бы мне помочь?' },
      { t: 'Совет', es: 'Yo que tú, hablaría con ella.', ru: 'На твоём месте я бы поговорил с ней.' },
      { t: 'Будущее в прошлом', es: 'Dijo que vendría.', ru: 'Он сказал, что придёт.' },
    ],
    form: 'Весь инфинитив + ía, ías, ía, íamos, íais, ían.',
    irr: ['Те же 12 основ, что в Futuro: tendría, pondría, saldría, vendría, podría, sabría, querría, haría, diría…'],
    markers: ['yo que tú — я на твоём месте', 'en tu lugar — на твоём месте', 'me gustaría — мне хотелось бы', 'con más tiempo — будь у меня больше времени', 'en ese caso — в таком случае'],
    tips: ['comía (ел) ≠ comería (съел бы): окончания похожи, но в condicional они присоединяются к инфинитиву.'],
    frames: [
      { es: 'Con más tiempo, {S} ___.', why: 'гипотеза («будь больше времени») → Condicional' },
      { es: 'En ese caso, {S} ___.', why: 'en ese caso → гипотетический результат → Condicional', alt: ['fut', 'pres'] },
      { es: 'Me dijeron que {S} ___ al día siguiente.', why: 'будущее с точки зрения прошлого → Condicional', alt: ['subjimp'] },
    ],
  },
  {
    id: 'plusc', es: 'Pretérito pluscuamperfecto', ru: 'Предпрошедшее («уже сделал тогда»)', lvl: 'B1', mood: 'Indicativo', model: 'había hablado',
    what: 'Действие, которое произошло раньше другого действия в прошлом.',
    use: [
      { t: 'Раньше другого прошлого события', es: 'Cuando llegué, la película ya había empezado.', ru: 'Когда я пришёл, фильм уже начался.' },
      { t: 'Опыт до момента в прошлом', es: 'Nunca había visto el mar antes de aquel viaje.', ru: 'До той поездки я никогда не видел моря.' },
      { t: 'Косвенная речь', es: 'Me dijo que había perdido el tren.', ru: 'Он сказал мне, что опоздал на поезд.' },
    ],
    form: 'haber в imperfecto (había, habías, había, habíamos, habíais, habían) + participio.',
    irr: ['Неправильные причастия те же: había hecho, había dicho, había vuelto, había visto.'],
    markers: ['ya — уже', 'todavía no — ещё не', 'nunca antes — никогда раньше', 'cuando llegué… — когда я пришёл…', 'antes de… — до…'],
    tips: ['Сначала определите «точку» в прошлом (cuando llegué), затем — что было ещё раньше.'],
    frames: [
      { es: 'Cuando llegué, {S} ya ___.', why: 'раньше другого прошлого действия → Pluscuamperfecto', alt: ['imperf'] },
      { es: 'Antes de aquel viaje, {S} nunca ___.', why: 'опыт до момента в прошлом → Pluscuamperfecto', alt: ['indef'] },
      { es: 'Me contaron que {S} ya ___.', why: 'косвенная речь о более раннем событии → Pluscuamperfecto', alt: ['indef', 'imperf'] },
    ],
  },
  {
    id: 'subj', es: 'Presente de subjuntivo', ru: 'Сослагательное наклонение (настоящее)', lvl: 'B1', mood: 'Subjuntivo', model: 'hable',
    what: 'Желания, эмоции, сомнения, оценки, цели — обычно после «que» и некоторых союзов.',
    use: [
      { t: 'Желание, просьба', es: 'Quiero que vengas a mi fiesta.', ru: 'Я хочу, чтобы ты пришёл на мою вечеринку.' },
      { t: 'Эмоция', es: 'Me alegra que estés aquí.', ru: 'Я рад, что ты здесь.' },
      { t: 'Сомнение', es: 'No creo que llueva hoy.', ru: 'Не думаю, что сегодня будет дождь.' },
      { t: 'Оценка', es: 'Es importante que estudies.', ru: 'Важно, чтобы ты учился.' },
      { t: 'Будущее после cuando', es: 'Cuando llegues, llámame.', ru: 'Когда приедешь, позвони мне.' },
      { t: 'Ojalá, para que', es: 'Ojalá haga sol mañana.', ru: 'Хоть бы завтра было солнечно.' },
    ],
    form: '«Обмен гласных»: -ar → -e (hable), -er/-ir → -a (coma, viva). Основа берётся от формы yo в presente: tengo → tenga, hago → haga, conozco → conozca, pienso → piense.',
    irr: [
      'Особые: ser (sea), ir (vaya), estar (esté), haber (haya), dar (dé), saber (sepa).',
      '-ir с изменением корня меняются и в nosotros/vosotros: durmamos, sintamos, pidamos.',
    ],
    markers: ['quiero que — хочу, чтобы', 'espero que — надеюсь, что', 'ojalá — хоть бы', 'es importante que — важно, чтобы', 'es posible que — возможно, что', 'no creo que — не думаю, что', 'cuando (о будущем) — когда', 'para que — чтобы'],
    tips: [
      'Один субъект — инфинитив: Quiero ir. Разные — que + subjuntivo: Quiero que vayas.',
      'Creo que + indicativo, но No creo que + subjuntivo.',
    ],
    frames: [
      { es: 'Es importante que {S} ___.', why: 'es importante que → Subjuntivo' },
      { es: 'Ojalá {S} ___.', why: 'ojalá → желание → Subjuntivo', alt: ['subjimp', 'subjperf', 'subjplusc'] },
      { es: 'Es posible que {S} ___ mañana.', why: 'es posible que → вероятность → Subjuntivo' },
      { es: 'Cuando {S} ___, avísame.', why: 'cuando + будущее → Subjuntivo' },
      { es: 'No creo que {S} ___.', why: 'no creo que → сомнение → Subjuntivo', alt: ['subjperf'] },
    ],
  },
  {
    id: 'impneg', es: 'Imperativo negativo', ru: 'Отрицательный императив («не делай!»)', lvl: 'B1', mood: 'Imperativo', model: 'no hables',
    what: 'Запрет или совет чего-то не делать.',
    use: [
      { t: 'Запрет', es: 'No toques eso.', ru: 'Не трогай это.' },
      { t: 'Совет, успокоение', es: 'No se preocupe, señora.', ru: 'Не волнуйтесь, сеньора.' },
    ],
    form: 'no + presente de subjuntivo во всех лицах: no hables, no hable, no hablemos, no habléis, no hablen.',
    irr: ['Все неправильности — из subjuntivo: no vengas, no digas, no hagas, no vayas, no seas.'],
    markers: ['no — не', 'nunca — никогда', 'tampoco — тоже не'],
    tips: [
      'Частая ошибка: «no habla» вместо «no hables».',
      'Местоимения стоят перед глаголом и пишутся отдельно: No te levantes. No se lo digas.',
    ],
    frames: [
      { es: '¡No ___ ahora! ({S})', why: 'запрет → no + Subjuntivo' },
      { es: 'Por favor, no ___ ({S}).', why: 'просьба не делать → no + Subjuntivo' },
    ],
  },
  {
    id: 'subjperf', es: 'Pretérito perfecto de subjuntivo', ru: 'Сослагательное, завершённое («что уже сделал»)', lvl: 'B1', mood: 'Subjuntivo', model: 'haya hablado',
    what: 'Субхунтив для уже завершённого действия.',
    use: [
      { t: 'Надежда о сделанном', es: 'Espero que hayas dormido bien.', ru: 'Надеюсь, ты хорошо выспался.' },
      { t: 'Сомнение о прошлом', es: 'No creo que haya llegado todavía.', ru: 'Не думаю, что он уже приехал.' },
      { t: 'Эмоция', es: 'Me alegro de que hayáis venido.', ru: 'Я рад, что вы пришли.' },
    ],
    form: 'haya, hayas, haya, hayamos, hayáis, hayan + participio.',
    irr: ['Неправильные причастия: haya hecho, haya dicho, haya visto, haya vuelto…'],
    markers: ['espero que… ya — надеюсь, что уже', 'no creo que — не думаю, что', 'me alegro de que — я рад, что', 'cuando hayas terminado — когда закончишь'],
    tips: ['Те же триггеры, что у presente de subjuntivo, но действие уже завершено — как в pretérito perfecto.'],
    frames: [
      { es: 'Espero que {S} ya ___.', why: 'esperar que + завершённое действие → haya + participio', alt: ['subj'], noP: [0] },
      { es: 'Me alegro de que {S} ___.', why: 'эмоция о свершившемся → haya + participio', alt: ['subj'], noP: [0] },
      { es: 'Es posible que {S} ya ___.', why: 'возможность + ya → haya + participio', alt: ['subj'] },
      { es: 'No creo que {S} ya ___.', why: 'сомнение о прошлом → haya + participio', alt: ['subj'] },
    ],
  },
  {
    id: 'subjimp', es: 'Pretérito imperfecto de subjuntivo', ru: 'Сослагательное прошедшее («если бы», «чтобы»)', lvl: 'B2', mood: 'Subjuntivo', model: 'hablara',
    what: 'Нереальные условия («если бы») и субхунтив в прошлом («хотел, чтобы»).',
    use: [
      { t: 'Нереальное условие', es: 'Si tuviera tiempo, aprendería japonés.', ru: 'Если бы у меня было время, я бы выучил японский.' },
      { t: 'Желание в прошлом', es: 'Quería que vinieras.', ru: 'Я хотел, чтобы ты пришёл.' },
      { t: 'Маловероятное желание', es: 'Ojalá fuera verano.', ru: 'Вот бы сейчас было лето.' },
      { t: 'Como si', es: 'Habla como si lo supiera todo.', ru: 'Он говорит так, будто всё знает.' },
    ],
    form: 'Берём 3-е лицо мн. ч. Indefinido, убираем -ron и добавляем -ra, -ras, -ra, -ramos, -rais, -ran (или -se, -ses…): hablaron → hablara; tuvieron → tuviera; fueron → fuera. В nosotros ударение: habláramos.',
    irr: ['Все неправильности приходят из Indefinido: dijeron → dijera, durmieron → durmiera, pidieron → pidiera, leyeron → leyera.'],
    markers: ['si (нереальное) — если бы', 'quería que — хотел, чтобы', 'me pidió que — попросил, чтобы', 'ojalá — вот бы', 'como si — как будто'],
    tips: ['Формы на -ra и -se равнозначны (hablara = hablase) — приложение принимает обе.'],
    frames: [
      { es: 'Si {S} ___, todo sería más fácil.', why: 'si + нереальное условие → Imperfecto de subjuntivo' },
      { es: 'Mi madre quería que {S} ___.', why: 'quería que → субхунтив в прошлом' },
      { es: 'Ojalá {S} ___ más a menudo.', why: 'ojalá (маловероятно) → Imperfecto de subjuntivo', alt: ['subj'] },
      { es: 'Me pidieron que {S} ___.', why: 'pidieron que → субхунтив в прошлом' },
    ],
  },
  {
    id: 'futperf', es: 'Futuro perfecto', ru: 'Будущее завершённое («уже сделаю к…»)', lvl: 'B2', mood: 'Indicativo', model: 'habré hablado',
    what: 'Действие, которое будет завершено к моменту в будущем; предположение о недавнем прошлом.',
    use: [
      { t: 'Завершится к моменту в будущем', es: 'Para el viernes habré terminado el proyecto.', ru: 'К пятнице я закончу проект.' },
      { t: 'Предположение о прошлом', es: '¿Por qué no viene? — Se habrá dormido.', ru: 'Почему он не идёт? — Наверное, проспал.' },
    ],
    form: 'habré, habrás, habrá, habremos, habréis, habrán + participio.',
    irr: ['Неправильные причастия: habré hecho, habré escrito, habré vuelto…'],
    markers: ['para mañana — к завтрашнему дню', 'para entonces — к тому времени', 'a las diez ya — к десяти уже', 'dentro de un año — через год'],
    tips: ['«Habrá salido» = «Наверное, он вышел» — частый разговорный способ строить догадки.'],
    frames: [
      { es: 'Para mañana {S} ya ___.', why: 'para + момент в будущем → Futuro perfecto', alt: ['fut'] },
      { es: 'Mañana a las diez {S} ya ___.', why: 'к определённому моменту в будущем уже → Futuro perfecto', alt: ['fut'] },
      { es: 'Dentro de un año {S} ya ___.', why: 'к моменту в будущем → Futuro perfecto', alt: ['fut'] },
    ],
  },
  {
    id: 'condperf', es: 'Condicional compuesto', ru: 'Условное прошедшее («сделал бы тогда»)', lvl: 'B2', mood: 'Indicativo', model: 'habría hablado',
    what: 'Нереальное прошлое: что могло бы произойти, но не произошло.',
    use: [
      { t: 'Упущенная возможность', es: 'Con más tiempo, habría visitado el museo.', ru: 'Будь у меня больше времени, я бы сходил в музей.' },
      { t: 'Совет о прошлом', es: 'Yo en tu lugar no lo habría hecho.', ru: 'Я на твоём месте этого бы не сделал.' },
      { t: 'Условие «если бы тогда»', es: 'Si lo hubiera sabido, habría venido.', ru: 'Если бы я знал, я бы пришёл.' },
    ],
    form: 'habría, habrías, habría, habríamos, habríais, habrían + participio.',
    irr: ['Неправильные причастия: habría dicho, habría puesto, habría roto…'],
    markers: ['yo en tu lugar — я на твоём месте', 'con más tiempo — будь больше времени', 'de haberlo sabido — если бы я знал', 'si hubiera… — если бы…'],
    tips: ['Типичная пара: Si + hubiera + participio, habría + participio.'],
    frames: [
      { es: 'De haberlo sabido, {S} ___.', why: 'de haberlo sabido → нереальное прошлое → Condicional compuesto' },
      { es: 'Con más tiempo, {S} ___ entonces.', why: 'гипотеза о прошлом → Condicional compuesto' },
      { es: 'Yo pensaba que {S} ya ___.', why: 'будущее завершённое с точки зрения прошлого → Condicional compuesto', alt: ['plusc'], noP: [0] },
    ],
  },
  {
    id: 'subjplusc', es: 'Pluscuamperfecto de subjuntivo', ru: 'Сослагательное предпрошедшее («если бы тогда»)', lvl: 'B2', mood: 'Subjuntivo', model: 'hubiera hablado',
    what: 'Нереальное прошлое и сожаления: «если бы я тогда сделал».',
    use: [
      { t: 'Нереальное условие в прошлом', es: 'Si hubiera estudiado más, habría aprobado.', ru: 'Если бы я больше занимался, я бы сдал.' },
      { t: 'Сожаление', es: 'Ojalá no hubiera dicho eso.', ru: 'Лучше бы я этого не говорил.' },
      { t: 'Эмоция о более раннем событии', es: 'Me sorprendió que no hubieran llamado.', ru: 'Меня удивило, что они не позвонили.' },
    ],
    form: 'hubiera, hubieras, hubiera, hubiéramos, hubierais, hubieran (или hubiese…) + participio.',
    irr: ['Неправильные причастия: hubiera hecho, hubiera visto, hubiera dicho…'],
    markers: ['si (о прошлом) — если бы тогда', 'ojalá — жаль, что не…', 'como si — как будто', 'me molestó que — меня задело, что'],
    tips: ['hubiera и hubiese равнозначны — приложение принимает обе формы.'],
    frames: [
      { es: 'Si {S} ___, habría sido mejor.', why: 'si + нереальное прошлое → Pluscuamperfecto de subjuntivo' },
      { es: 'Ojalá {S} ___ antes.', why: 'ojalá о прошлом → сожаление → Pluscuamperfecto de subjuntivo', alt: ['subjimp'] },
      { es: 'No creía que {S} ya ___.', why: 'сомнение в прошлом о более раннем → Pluscuamperfecto de subjuntivo', alt: ['subjimp'] },
    ],
  },
];

export const TENSE = Object.fromEntries(TENSES.map((t, i) => [t.id, { ...t, order: i }]));
export const IMPERATIVE = new Set(['imp', 'impneg']);

// Подлежащие для рамок
export const SUBJECTS = [['yo'], ['tú'], ['él', 'ella', 'usted'], ['nosotros', 'nosotras'], ['vosotros', 'vosotras'], ['ellos', 'ellas', 'ustedes']];
export const ADDRESSEE = [null, 'tú', 'usted', 'nosotros', 'vosotros', 'ustedes'];
