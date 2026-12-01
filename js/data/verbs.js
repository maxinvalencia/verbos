// База глаголов: порядок строк = порядок изучения (частотность + полезность).
// Формат: инфинитив | перевод | уровень | теги
// Теги: ie ue i uue iie — изменение корня; zc — yo на -zco; yo=… — особая форма yo (субхунтив от неё);
// pret=… — сильная основа претерита; fut=… — основа будущего; pp=… — причастие; ger=… — герундий;
// tu=… — императив tú; acc=í|ú — ударение в корне; base=… — производный глагол; p3 — только 3-е лицо (gustar);
// noimp — нет императива; aux — только простые времена (haber: вспомогательный и безличный hay);
// noprog — не употребляется в estar + gerundio (глаголы состояния);
// noctx — не подставлять в общие контекстные фразы («Normalmente yo ___ por la mañana» для него бессмысленна);
// tu+=… — дополнительная допустимая форма императива tú.

const RAW = `
ser|быть (суть, характеристика)|A1|noctx
estar|быть, находиться (состояние, место)|A1|noctx noprog
tener|иметь|A1|ie yo=tengo pret=tuv fut=tendr tu=ten noctx
hacer|делать|A1|yo=hago pret=hic fut=har pp=hecho tu=haz
ir|идти, ехать|A1|
poder|мочь|A1|ue pret=pud fut=podr ger=pudiendo noimp noprog noctx
decir|говорить, сказать|A1|i yo=digo pret=dij fut=dir pp=dicho tu=di
querer|хотеть; любить|A1|ie pret=quis fut=querr noprog noctx
saber|знать; уметь|A1|noprog noctx
ver|видеть|A1|
dar|давать|A1|
hablar|говорить, разговаривать|A1|
vivir|жить|A1|
comer|есть, кушать|A1|
llamarse|зваться, называться|A1|noctx noprog noimp
gustar|нравиться|A1|p3
trabajar|работать|A1|
estudiar|учиться, изучать|A1|
beber|пить|A1|
haber|вспомогательный (he hablado); hay — есть, имеется|A1|aux noctx
venir|приходить, приезжать|A1|ie yo=vengo pret=vin fut=vendr tu=ven
salir|выходить, уходить|A1|yo=salgo fut=saldr tu=sal
poner|класть, ставить|A1|yo=pongo pret=pus fut=pondr pp=puesto tu=pon
pensar|думать|A1|ie
conocer|знать (быть знакомым), знакомиться|A1|zc noctx
llegar|прибывать, приходить|A1|
pasar|проходить; проводить (время); случаться|A1|
creer|верить; полагать|A1|noctx noprog
llamar|звать; звонить|A1|
dejar|оставлять; позволять|A1|
llevar|носить, нести; отвозить|A1|
tomar|брать; пить; принимать|A1|
volver|возвращаться|A1|ue pp=vuelto
empezar|начинать|A1|ie
esperar|ждать; надеяться|A1|
buscar|искать|A1|
entrar|входить|A1|
escribir|писать|A1|pp=escrito
leer|читать|A1|
entender|понимать|A1|ie
pedir|просить; заказывать|A1|i
necesitar|нуждаться (мне нужно)|A1|noctx noprog noimp
comprar|покупать|A1|
abrir|открывать|A1|pp=abierto
cerrar|закрывать|A1|ie
dormir|спать|A1|ue
jugar|играть|A1|uue
escuchar|слушать|A1|
mirar|смотреть|A1|
ayudar|помогать|A1|
aprender|учить, узнавать|A1|
viajar|путешествовать|A1|
levantarse|вставать|A1|
cocinar|готовить (еду)|A1|
encontrar|находить|A1|ue
seguir|следовать; продолжать|A1|i
sentir|чувствовать; сожалеть|A1|ie
contar|считать; рассказывать|A1|ue
preferir|предпочитать|A1|ie noctx noprog noimp
recordar|помнить, вспоминать|A1|ue
terminar|заканчивать|A1|
vender|продавать|A1|
pagar|платить|A1|
usar|использовать|A1|
cantar|петь|A1|
bailar|танцевать|A1|
caminar|ходить пешком, гулять|A1|
nadar|плавать|A1|
correr|бегать|A1|
descansar|отдыхать|A1|
cenar|ужинать|A1|
desayunar|завтракать|A1|
almorzar|обедать|A1|ue
limpiar|убирать, чистить|A1|
lavar|мыть, стирать|A1|
ducharse|принимать душ|A1|
acostarse|ложиться спать|A1|ue
despertarse|просыпаться|A1|ie
vestirse|одеваться|A1|i
enseñar|учить (кого-то); показывать|A1|
preguntar|спрашивать|A1|
responder|отвечать|A1|
tocar|трогать; играть (на инструменте)|A1|
visitar|навещать, посещать|A1|
costar|стоить|A1|ue noctx p3
explicar|объяснять|A1|
recibir|получать|A1|
subir|подниматься|A1|
bajar|спускаться; опускать|A1|
olvidar|забывать|A1|
traer|приносить|A1|yo=traigo pret=traj
oír|слышать|A1|
cambiar|менять|A1|
comprender|понимать|A1|
deber|быть должным|A1|noprog noctx noimp
parecer|казаться|A1|zc noctx noprog
quedar|оставаться; договариваться о встрече|A1|
quedarse|оставаться (где-то)|A1|
irse|уходить, уезжать|A1|
sentarse|садиться|A1|ie
ganar|выигрывать; зарабатывать|A1|
perder|терять; проигрывать|A1|ie
encantar|очень нравиться|A1|p3
doler|болеть (о части тела)|A1|ue p3
dibujar|рисовать|A1|
mandar|посылать; приказывать|A1|
morir|умирать|A2|ue pp=muerto noctx
nacer|рождаться|A2|zc noctx noimp
crecer|расти|A2|zc
ofrecer|предлагать|A2|zc
mostrar|показывать|A2|ue
mover|двигать|A2|ue
decidir|решать|A2|
intentar|пытаться|A2|
tratar|обращаться; пытаться (tratar de)|A2|
acabar|заканчивать; только что (acabar de)|A2|
presentar|представлять|A2|
conseguir|добиваться; доставать|A2|base=seguir
servir|служить; подавать|A2|i
repetir|повторять|A2|i
elegir|выбирать|A2|i
recoger|собирать; забирать|A2|
escoger|выбирать|A2|
sacar|вынимать, доставать|A2|
practicar|практиковать|A2|
utilizar|использовать|A2|
realizar|осуществлять|A2|
comenzar|начинать|A2|ie
cruzar|пересекать|A2|
organizar|организовывать|A2|
entregar|вручать, сдавать|A2|
apagar|выключать, гасить|A2|
encender|включать, зажигать|A2|ie
despedirse|прощаться|A2|base=pedir
casarse|жениться, выходить замуж|A2|
preocuparse|беспокоиться|A2|
enamorarse|влюбляться|A2|
equivocarse|ошибаться|A2|
acordarse|помнить, вспоминать (acordarse de)|A2|ue
quejarse|жаловаться|A2|
reírse|смеяться|A2|
sonreír|улыбаться|A2|base=reír
probar|пробовать; примерять|A2|ue
volar|летать|A2|ue
soñar|мечтать; видеть сны|A2|ue
devolver|возвращать (вещь)|A2|base=volver
construir|строить|A2|
incluir|включать (в состав)|A2|
conducir|водить (машину)|A2|zc pret=conduj
traducir|переводить|A2|zc pret=traduj
reconocer|узнавать; признавать|A2|base=conocer
obtener|получать|A2|base=tener
mantener|поддерживать; содержать|A2|base=tener
proponer|предлагать|A2|base=poner
suponer|предполагать|A2|base=poner
descubrir|открывать, обнаруживать|A2|base=cubrir
describir|описывать|A2|base=escribir
enviar|отправлять|A2|acc=í
continuar|продолжать|A2|acc=ú
andar|ходить|A2|pret=anduv
caer|падать|A2|yo=caigo
romper|ломать, разбивать|A2|pp=roto
ponerse|надевать; становиться (каким-то)|A2|
quitarse|снимать (с себя)|A2|
lavarse|умываться, мыться|A2|
afeitarse|бриться|A2|
bañarse|купаться|A2|
mudarse|переезжать|A2|
cumplir|выполнять; исполняться (о годах)|A2|
compartir|делиться|A2|
celebrar|праздновать|A2|
invitar|приглашать|A2|
regalar|дарить|A2|
llorar|плакать|A2|
gritar|кричать|A2|
fumar|курить|A2|
alquilar|снимать, арендовать|A2|
reservar|бронировать|A2|
aprobar|сдавать (экзамен); одобрять|A2|ue
enfadarse|сердиться|A2|
alegrarse|радоваться|A2|
sentirse|чувствовать себя|A2|
arreglar|чинить; приводить в порядок|A2|
preparar|готовить|A2|
pintar|рисовать (красками); красить|A2|
aparecer|появляться|A2|zc
importar|иметь значение; импортировать|A2|noctx
interesar|интересовать|A2|noctx noimp
molestar|мешать, беспокоить|A2|noctx
recomendar|рекомендовать|A2|ie
despertar|будить|A2|ie
encontrarse|встречаться; чувствовать себя|A2|
esquiar|кататься на лыжах|A2|acc=í
secar|сушить|A2|
pescar|ловить рыбу|A2|
abrazar|обнимать|A2|
coger|брать, хватать|A2|
crear|создавать|A2|
aceptar|принимать; соглашаться|A2|
permitir|разрешать|A2|
significar|значить|A2|noprog noctx noimp
imaginar|представлять (себе)|A2|
acompañar|сопровождать|A2|
desear|желать|A2|
mejorar|улучшать|A2|
callarse|замолчать|A2|
dormirse|засыпать|A2|
relajarse|расслабляться|A2|
cansarse|уставать|A2|
aburrirse|скучать|A2|
cuidar|заботиться|A2|
gastar|тратить|A2|
contestar|отвечать|A2|
llenar|наполнять; заполнять|A2|
cortar|резать|A2|
tirar|бросать; выбрасывать|A2|
girar|поворачивать|A2|
parar|останавливать(ся)|A2|
saltar|прыгать|A2|
odiar|ненавидеть|A2|noctx
amar|любить|A2|noctx noprog
besar|целовать|A2|
sonar|звучать, звенеть|A2|ue noimp
perdonar|прощать|A2|
charlar|болтать|A2|
pronunciar|произносить|A2|
copiar|копировать|A2|
funcionar|работать (о технике)|A2|
pasear|гулять|A2|
añadir|добавлять|A2|
tardar|задерживаться; занимать (время)|A2|
corregir|исправлять|B1|i
dirigir|руководить; направлять|B1|
proteger|защищать|B1|
convertir|превращать|B1|ie
divertirse|веселиться|B1|ie
alcanzar|достигать|B1|
resolver|решать (проблему)|B1|ue pp=resuelto
destruir|разрушать|B1|
producir|производить|B1|zc pret=produj
contener|содержать|B1|base=tener
detener|задерживать, останавливать|B1|base=tener
sostener|поддерживать; держать|B1|base=tener
cubrir|покрывать|B1|pp=cubierto
valer|стоить|B1|yo=valgo fut=valdr tu=val/vale noprog noctx noimp
maquillarse|краситься|B1|
suspender|проваливать (экзамен); приостанавливать|B1|
hacerse|становиться|B1|
pertenecer|принадлежать|B1|zc noprog noctx noimp
desaparecer|исчезать|B1|zc
agradecer|благодарить|B1|zc
merecer|заслуживать|B1|zc noprog noctx noimp
obedecer|слушаться|B1|zc
establecer|устанавливать|B1|zc
faltar|не хватать|B1|noctx
mentir|лгать|B1|ie
advertir|предупреждать|B1|ie
sugerir|советовать, предлагать|B1|ie
hervir|кипеть; кипятить|B1|ie
medir|измерять|B1|i
competir|соревноваться|B1|i
impedir|мешать, препятствовать|B1|base=pedir
distinguir|различать|B1|
vencer|побеждать|B1|
convencer|убеждать|B1|
morder|кусать|B1|ue
oler|пахнуть; нюхать|B1|ue
colgar|вешать|B1|ue
negar|отрицать|B1|ie
fregar|мыть (посуду)|B1|ie
regar|поливать|B1|ie
calentar|нагревать|B1|ie
defender|защищать|B1|ie
atravesar|пересекать|B1|ie
confesar|признаваться|B1|ie
demostrar|доказывать|B1|ue
comprobar|проверять|B1|ue
renovar|обновлять|B1|ue
contribuir|способствовать|B1|
influir|влиять|B1|
atraer|привлекать|B1|base=traer
componer|сочинять, составлять|B1|base=poner
oponerse|возражать, противиться|B1|base=poner
prevenir|предотвращать|B1|base=venir
deshacer|распаковывать; разбирать|B1|base=hacer
envolver|заворачивать|B1|base=volver
reducir|уменьшать|B1|zc pret=reduj
introducir|вводить|B1|zc pret=introduj
caber|вмещаться|B1|noprog noctx noimp
reunirse|собираться, встречаться|B1|acc=ú
prohibir|запрещать|B1|acc=í
confiar|доверять|B1|acc=í
fotografiar|фотографировать|B1|acc=í
actuar|действовать; играть (роль)|B1|acc=ú
graduarse|оканчивать (учёбу)|B1|acc=ú
averiguar|выяснять|B1|
atacar|атаковать|B1|
indicar|указывать|B1|
comunicar|сообщать|B1|
aplicar|применять|B1|
dedicar|посвящать|B1|
publicar|публиковать|B1|
marcar|отмечать; набирать (номер)|B1|
colocar|размещать, ставить|B1|
provocar|вызывать, провоцировать|B1|
criticar|критиковать|B1|
acercarse|приближаться|B1|
obligar|обязывать|B1|
investigar|исследовать|B1|
juzgar|судить|B1|
navegar|плавать (на судне); сидеть в интернете|B1|
pegar|клеить; бить|B1|
cargar|грузить; заряжать|B1|
analizar|анализировать|B1|
avanzar|продвигаться|B1|
lanzar|бросать; запускать|B1|
rezar|молиться|B1|
rechazar|отвергать|B1|
exigir|требовать|B1|
considerar|считать, рассматривать|B1|
lograr|добиваться|B1|
formar|формировать|B1|
partir|отправляться; делить|B1|
existir|существовать|B1|noprog noctx noimp
ocurrir|случаться|B1|noctx p3
suceder|случаться, происходить|B1|noctx p3
resultar|оказываться|B1|noimp
ocupar|занимать|B1|
representar|представлять|B1|
desarrollar|развивать|B1|
señalar|указывать|B1|
observar|наблюдать|B1|
evitar|избегать|B1|
echar|бросать; выливать|B1|
sufrir|страдать|B1|
depender|зависеть|B1|noctx
asegurar|обеспечивать; уверять|B1|
apoyar|поддерживать|B1|
matar|убивать|B1|
aumentar|увеличивать|B1|
atreverse|осмеливаться|B1|
convertirse|превращаться, становиться|B1|
volverse|становиться; оборачиваться|B1|
parecerse|быть похожим|B1|noctx
ahorrar|копить, экономить|B1|
prestar|одалживать|B1|
quemar|жечь|B1|
empujar|толкать|B1|
doblar|сгибать; поворачивать|B1|
salvar|спасать|B1|
robar|красть|B1|
discutir|спорить; обсуждать|B1|
avisar|предупреждать, сообщать|B1|
anunciar|объявлять|B1|
aprovechar|пользоваться (возможностью)|B1|
alojarse|останавливаться (в гостинице)|B1|
mezclar|смешивать|B1|
herir|ранить|B2|ie
requerir|требовать|B2|ie noimp
adquirir|приобретать|B2|iie
perseguir|преследовать|B2|base=seguir
ejercer|осуществлять (профессию)|B2|
torcer|поворачивать; скручивать|B2|ue
rogar|умолять, просить|B2|ue
distribuir|распределять|B2|
sustituir|заменять|B2|
concluir|заключать, завершать|B2|
disminuir|уменьшать(ся)|B2|
distraer|отвлекать|B2|base=traer
disponer|располагать|B2|base=poner
exponer|выставлять; излагать|B2|base=poner
imponer|навязывать|B2|base=poner
convenir|подходить, быть выгодным|B2|base=venir noprog
intervenir|вмешиваться|B2|base=venir
entretener|развлекать|B2|base=tener
satisfacer|удовлетворять|B2|base=hacer tu+=satisface
deducir|выводить (заключение)|B2|zc pret=deduj noprog
permanecer|оставаться, пребывать|B2|zc noprog
enfriar|охлаждать|B2|acc=í
vaciar|опустошать|B2|acc=í
evaluar|оценивать|B2|acc=ú
situar|размещать|B2|acc=ú
identificar|определять, идентифицировать|B2|
gozar|наслаждаться|B2|
garantizar|гарантировать|B2|
tropezar|спотыкаться|B2|ie
fingir|притворяться|B2|
arrepentirse|раскаиваться|B2|ie
castigar|наказывать|B2|
apreciar|ценить|B2|
aterrizar|приземляться|B2|
despegar|взлетать|B2|
`;

const CH = new Set(['ie', 'ue', 'i', 'uue', 'iie']);

function parseTags(s) {
  const t = {};
  for (const tok of s.trim().split(/\s+/).filter(Boolean)) {
    if (CH.has(tok)) t.ch = tok;
    else if (tok === 'zc') t.zc = true;
    else if (tok === 'p3') t.p3 = true;
    else if (tok === 'noimp' || tok === 'aux' || tok === 'noprog' || tok === 'noctx') t[tok] = true;
    else if (tok.includes('=')) {
      const [k, v] = tok.split('=');
      t[k] = v;
    } else throw new Error('bad tag ' + tok);
  }
  return t;
}

export const VERBS = RAW.trim().split('\n').map((line, i) => {
  const [inf, ru, lvl, tags = ''] = line.split('|');
  const refl = inf.endsWith('se');
  return { inf, ru, lvl, rank: i + 1, refl, core: refl ? inf.slice(0, -2) : inf, tags: parseTags(tags) };
});

export const BY_INF = Object.fromEntries(VERBS.map((v) => [v.inf, v]));
