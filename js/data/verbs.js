// База глаголов: порядок строк = порядок изучения (частотность + полезность).
// Формат: инфинитив | уровень | теги. Значения глаголов на языке ученика — js/data/i18n/verbs.<язык>.js.
// Теги: ie ue i uue iie — изменение корня; zc — yo на -zco; yo=… — особая форма yo (субхунтив от неё);
// pret=… — сильная основа претерита; fut=… — основа будущего; pp=… — причастие; ger=… — герундий;
// tu=… — императив tú; acc=í|ú — ударение в корне; base=… — производный глагол; p3 — только 3-е лицо (gustar);
// noimp — нет императива; aux — только простые времена (haber: вспомогательный и безличный hay);
// noprog — не употребляется в estar + gerundio (глаголы состояния);
// noctx — не подставлять в общие контекстные фразы («Normalmente yo ___ por la mañana» для него бессмысленна);
// tu+=… — дополнительная допустимая форма императива tú.

const RAW = `
ser|A1|noctx
estar|A1|noctx noprog
tener|A1|ie yo=tengo pret=tuv fut=tendr tu=ten noctx
hacer|A1|yo=hago pret=hic fut=har pp=hecho tu=haz
ir|A1|
poder|A1|ue pret=pud fut=podr ger=pudiendo noimp noprog noctx
decir|A1|i yo=digo pret=dij fut=dir pp=dicho tu=di
querer|A1|ie pret=quis fut=querr noprog noctx
saber|A1|noprog noctx
ver|A1|
dar|A1|
hablar|A1|
vivir|A1|
comer|A1|
llamarse|A1|noctx noprog noimp
gustar|A1|p3
trabajar|A1|
estudiar|A1|
beber|A1|
haber|A1|aux noctx
venir|A1|ie yo=vengo pret=vin fut=vendr tu=ven
salir|A1|yo=salgo fut=saldr tu=sal
poner|A1|yo=pongo pret=pus fut=pondr pp=puesto tu=pon
pensar|A1|ie
conocer|A1|zc noctx
llegar|A1|
pasar|A1|
creer|A1|noctx noprog
llamar|A1|
dejar|A1|
llevar|A1|
tomar|A1|
volver|A1|ue pp=vuelto
empezar|A1|ie
esperar|A1|
buscar|A1|
entrar|A1|
escribir|A1|pp=escrito
leer|A1|
entender|A1|ie
pedir|A1|i
necesitar|A1|noctx noprog noimp
comprar|A1|
abrir|A1|pp=abierto
cerrar|A1|ie
dormir|A1|ue
jugar|A1|uue
escuchar|A1|
mirar|A1|
ayudar|A1|
aprender|A1|
viajar|A1|
levantarse|A1|
cocinar|A1|
encontrar|A1|ue
seguir|A1|i
sentir|A1|ie
contar|A1|ue
preferir|A1|ie noctx noprog noimp
recordar|A1|ue
terminar|A1|
vender|A1|
pagar|A1|
usar|A1|
cantar|A1|
bailar|A1|
caminar|A1|
nadar|A1|
correr|A1|
descansar|A1|
cenar|A1|
desayunar|A1|
almorzar|A1|ue
limpiar|A1|
lavar|A1|
ducharse|A1|
acostarse|A1|ue
despertarse|A1|ie
vestirse|A1|i
enseñar|A1|
preguntar|A1|
responder|A1|
tocar|A1|
visitar|A1|
costar|A1|ue noctx p3
explicar|A1|
recibir|A1|
subir|A1|
bajar|A1|
olvidar|A1|
traer|A1|yo=traigo pret=traj
oír|A1|
cambiar|A1|
comprender|A1|
deber|A1|noprog noctx noimp
parecer|A1|zc noctx noprog
quedar|A1|
quedarse|A1|
irse|A1|
sentarse|A1|ie
ganar|A1|
perder|A1|ie
encantar|A1|p3
doler|A1|ue p3
dibujar|A1|
mandar|A1|
morir|A2|ue pp=muerto noctx
nacer|A2|zc noctx noimp
crecer|A2|zc
ofrecer|A2|zc
mostrar|A2|ue
mover|A2|ue
decidir|A2|
intentar|A2|
tratar|A2|
acabar|A2|
presentar|A2|
conseguir|A2|base=seguir
servir|A2|i
repetir|A2|i
elegir|A2|i
recoger|A2|
escoger|A2|
sacar|A2|
practicar|A2|
utilizar|A2|
realizar|A2|
comenzar|A2|ie
cruzar|A2|
organizar|A2|
entregar|A2|
apagar|A2|
encender|A2|ie
despedirse|A2|base=pedir
casarse|A2|
preocuparse|A2|
enamorarse|A2|
equivocarse|A2|
acordarse|A2|ue
quejarse|A2|
reírse|A2|
sonreír|A2|base=reír
probar|A2|ue
volar|A2|ue
soñar|A2|ue
devolver|A2|base=volver
construir|A2|
incluir|A2|
conducir|A2|zc pret=conduj
traducir|A2|zc pret=traduj
reconocer|A2|base=conocer
obtener|A2|base=tener
mantener|A2|base=tener
proponer|A2|base=poner
suponer|A2|base=poner
descubrir|A2|base=cubrir
describir|A2|base=escribir
enviar|A2|acc=í
continuar|A2|acc=ú
andar|A2|pret=anduv
caer|A2|yo=caigo
romper|A2|pp=roto
ponerse|A2|
quitarse|A2|
lavarse|A2|
afeitarse|A2|
bañarse|A2|
mudarse|A2|
cumplir|A2|
compartir|A2|
celebrar|A2|
invitar|A2|
regalar|A2|
llorar|A2|
gritar|A2|
saludar|A2|
alquilar|A2|
reservar|A2|
aprobar|A2|ue
enfadarse|A2|
alegrarse|A2|
sentirse|A2|
arreglar|A2|
preparar|A2|
pintar|A2|
aparecer|A2|zc
importar|A2|noctx
interesar|A2|noctx noimp
molestar|A2|noctx
recomendar|A2|ie
despertar|A2|ie
encontrarse|A2|
esquiar|A2|acc=í
secar|A2|
pescar|A2|
abrazar|A2|
coger|A2|
crear|A2|
aceptar|A2|
permitir|A2|
significar|A2|noprog noctx noimp
imaginar|A2|
acompañar|A2|
desear|A2|
mejorar|A2|
callarse|A2|
dormirse|A2|
relajarse|A2|
cansarse|A2|
aburrirse|A2|
cuidar|A2|
gastar|A2|
contestar|A2|
llenar|A2|
cortar|A2|
tirar|A2|
girar|A2|
parar|A2|
saltar|A2|
odiar|A2|noctx
amar|A2|noctx noprog
besar|A2|
sonar|A2|ue noimp
perdonar|A2|
charlar|A2|
pronunciar|A2|
copiar|A2|
funcionar|A2|
pasear|A2|
añadir|A2|
tardar|A2|
corregir|B1|i
dirigir|B1|
proteger|B1|
convertir|B1|ie
divertirse|B1|ie
alcanzar|B1|
resolver|B1|ue pp=resuelto
destruir|B1|
producir|B1|zc pret=produj
contener|B1|base=tener
detener|B1|base=tener
sostener|B1|base=tener
cubrir|B1|pp=cubierto
valer|B1|yo=valgo fut=valdr tu=val/vale noprog noctx noimp
maquillarse|B1|
suspender|B1|
hacerse|B1|
pertenecer|B1|zc noprog noctx noimp
desaparecer|B1|zc
agradecer|B1|zc
merecer|B1|zc noprog noctx noimp
obedecer|B1|zc
establecer|B1|zc
faltar|B1|noctx
mentir|B1|ie
advertir|B1|ie
sugerir|B1|ie
hervir|B1|ie
medir|B1|i
competir|B1|i
impedir|B1|base=pedir
distinguir|B1|
vencer|B1|
convencer|B1|
morder|B1|ue
oler|B1|ue
colgar|B1|ue
negar|B1|ie
fregar|B1|ie
regar|B1|ie
calentar|B1|ie
defender|B1|ie
atravesar|B1|ie
confesar|B1|ie
demostrar|B1|ue
comprobar|B1|ue
renovar|B1|ue
contribuir|B1|
influir|B1|
atraer|B1|base=traer
componer|B1|base=poner
oponerse|B1|base=poner
prevenir|B1|base=venir
deshacer|B1|base=hacer
envolver|B1|base=volver
reducir|B1|zc pret=reduj
introducir|B1|zc pret=introduj
caber|B1|noprog noctx noimp
reunirse|B1|acc=ú
prohibir|B1|acc=í
confiar|B1|acc=í
fotografiar|B1|acc=í
actuar|B1|acc=ú
graduarse|B1|acc=ú
averiguar|B1|
atacar|B1|
indicar|B1|
comunicar|B1|
aplicar|B1|
dedicar|B1|
publicar|B1|
marcar|B1|
colocar|B1|
provocar|B1|
criticar|B1|
acercarse|B1|
obligar|B1|
investigar|B1|
juzgar|B1|
navegar|B1|
pegar|B1|
cargar|B1|
analizar|B1|
avanzar|B1|
lanzar|B1|
rezar|B1|
rechazar|B1|
exigir|B1|
considerar|B1|
lograr|B1|
formar|B1|
partir|B1|
existir|B1|noprog noctx noimp
ocurrir|B1|noctx p3
suceder|B1|noctx p3
resultar|B1|noimp
ocupar|B1|
representar|B1|
desarrollar|B1|
señalar|B1|
observar|B1|
evitar|B1|
echar|B1|
sufrir|B1|
depender|B1|noctx
asegurar|B1|
apoyar|B1|
matar|B1|
aumentar|B1|
atreverse|B1|
convertirse|B1|
volverse|B1|
parecerse|B1|noctx
ahorrar|B1|
prestar|B1|
quemar|B1|
empujar|B1|
doblar|B1|
salvar|B1|
robar|B1|
discutir|B1|
avisar|B1|
anunciar|B1|
aprovechar|B1|
alojarse|B1|
mezclar|B1|
herir|B2|ie
requerir|B2|ie noimp
adquirir|B2|iie
perseguir|B2|base=seguir
ejercer|B2|
torcer|B2|ue
rogar|B2|ue
distribuir|B2|
sustituir|B2|
concluir|B2|
disminuir|B2|
distraer|B2|base=traer
disponer|B2|base=poner
exponer|B2|base=poner
imponer|B2|base=poner
convenir|B2|base=venir noprog
intervenir|B2|base=venir
entretener|B2|base=tener
satisfacer|B2|base=hacer tu+=satisface
deducir|B2|zc pret=deduj noprog
permanecer|B2|zc noprog
enfriar|B2|acc=í
vaciar|B2|acc=í
evaluar|B2|acc=ú
situar|B2|acc=ú
identificar|B2|
gozar|B2|
garantizar|B2|
tropezar|B2|ie
fingir|B2|
arrepentirse|B2|ie
castigar|B2|
apreciar|B2|
aterrizar|B2|
despegar|B2|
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
  const [inf, lvl, tags = ''] = line.split('|');
  const refl = inf.endsWith('se');
  return { inf, lvl, rank: i + 1, refl, core: refl ? inf.slice(0, -2) : inf, tags: parseTags(tags) };
});

export const BY_INF = Object.fromEntries(VERBS.map((v) => [v.inf, v]));
