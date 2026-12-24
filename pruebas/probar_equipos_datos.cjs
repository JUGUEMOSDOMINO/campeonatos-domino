// Campeonato por equipos (contrato 2.0): lectura de la hoja WEB, comprobaciones, JSON y línea del índice. Sin navegador y con datos inventados.
// Uso: node pruebas/probar_equipos_datos.cjs
'use strict';
const assert = require('assert');
const C = require('../assets/contrato.js');
const E = require('../assets/equipos.js');
const X = require('./equipos_ejemplo.cjs');

let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const copia = (o) => JSON.parse(JSON.stringify(o));
const AHORA = '2027-02-13T11:30:00Z';
const leer = (h, pub) => { const r = E.leer(h), v = E.comprobar(r, pub); return { r, v, j: E.construir(r, AHORA) }; };
const cods = (v, g) => [...new Set(v.filter((x) => !g || x.gravedad === g).map((x) => x.cod))];
const AVISOS = [{ codigo: 'licencia_desconocida', ronda: 1, equipo: 1, mesa: 2, lic: '99999', texto: 'TEXTO DE AVISO QUE NO SE PUBLICA' }];

/* ---------- 1. una hoja buena sale tal cual ---------- */
for (const [nombre, op] of [['8 equipos', { n: 8 }], ['7 equipos, con descanso', { n: 7, jugadas: 3 }], ['4 equipos sin jugar nada, ronda 1 apuntada', { n: 4, jugadas: 0 }],
  ['5 equipos, liga terminada', { n: 5, jugadas: 10, sinJugar: 0 }], ['4 equipos, uno anulado', { n: 4, jugadas: 2, anulado: 4 }]]) {
  const J = X.campeonato(op), { v, j } = leer(X.hoja(J));
  assert.deepStrictEqual(v.filter((x) => x.gravedad !== 'avisa'), [], nombre);
  assert.strictEqual(JSON.stringify(j), JSON.stringify({ ...J, publicado: AHORA }), nombre + ': mismas claves, en el mismo orden, y mismos valores');
}
bien('una hoja buena no bloquea ni pide confirmar, y el JSON sale exacto (8, 7 con descanso, sin jugar, terminada y con un anulado)');
{
  const J = X.campeonato({ n: 7 }), h = X.hoja(J), r = E.leer(h);
  assert(E.es(h) && !E.es({ A1: { t: 's', v: '1.2' } }));
  const sinJugar = E.construir(r, AHORA).encuentros.filter((x) => x.ronda === 2 && x.visitante != null);
  assert(sinJugar.length === 3 && sinJugar.every((x) => x.estado === 'pendiente' && x.mesas.length === 7 && x.mesas.every((m) => !m.ganador && m.local.length === 2 && m.tantos[0] === null)));
  bien('ronda publicada sin jugar: pendiente, sin ganador y con los cuatro de cada mesa');
}
{ // licencias escritas con espacios o como número
  const J = X.campeonato(), h = X.hoja(J);
  h[X.celdaDe('PLANTILLAS', 'lic', 4)] = { t: 's', v: ' 901 01 ' };
  h[X.celdaDe('PLANTILLAS', 'lic', 5)] = { t: 'n', v: 90102 };
  const { v, j } = leer(h);
  assert.deepStrictEqual(cods(v, 'bloquea'), []);
  assert.deepStrictEqual(j.equipos[0].jugadores.slice(0, 2).map((p) => p.lic), ['90101', '90102']);
  bien('la licencia sale como texto y sin espacios');
}
{
  const J = X.campeonato(), { v, j } = leer(X.hoja(J, { avisos: AVISOS }));
  assert.deepStrictEqual(cods(v, 'confirma'), ['E13']);
  assert(!JSON.stringify(j).includes('NO SE PUBLICA') && !('avisos' in j) && !('n_avisos' in j.torneo));
  assert(!JSON.stringify(v).includes('99999'), 'la licencia del aviso no sale en los mensajes');
  assert.deepStrictEqual(E.avisos(E.leer(X.hoja(J, { avisos: AVISOS }))), [{ ronda: 1, equipo: 1, mesa: 2, texto: 'TEXTO DE AVISO QUE NO SE PUBLICA' }], 'para el panel, sin licencia');
  bien('E13: los avisos piden confirmar, se enseñan sin licencia y no entran en el JSON');
}
{
  // Las licencias tampoco pueden salir escritas dentro del texto de un aviso (la de su columna, la de otro jugador o una que no está en ninguna plantilla).
  const texto = 'En la ronda 2 la mesa 7 repite 90101 y 90205; 99999 no está; licencia 7 mal; 46/ 9001 y NO12 tampoco';
  assert.deepStrictEqual(E.avisos(E.leer(X.hoja(X.campeonato(), { avisos: [{ codigo: 'x', texto }] }))).map((a) => a.texto), ['En la ronda 2 la mesa 7 repite … y …; … no está; licencia … mal; … y … tampoco']);
  bien('avisos: ninguna licencia escrita en su texto llega a la mesa');
}

/* ---------- 2. lo que bloquea ---------- */
const BASE = X.campeonato({ n: 8, jugadas: 2 });
const con = (cambios, J = BASE) => { const h = X.hoja(J); for (const [k, v] of Object.entries(cambios)) { if (v === null) delete h[k]; else h[k] = typeof v === 'object' ? v : { t: typeof v === 'number' ? 'n' : 's', v }; } return h; };
const bloquea = (cod, h, que, pub) => {
  const v = E.comprobar(E.leer(h), pub), b = v.filter((x) => x.gravedad === 'bloquea');
  assert(b.some((x) => x.cod === cod), `${que}: esperaba ${cod} y salió ${JSON.stringify(b)}`);
  for (const x of v) assert(!/\b9\d{4}\b/.test(x.msg), `${que}: el mensaje enseña una licencia: ${x.msg}`);
};
const c = X.celdaDe;
bloquea('E01', con({ A1: '3.0' }), 'otra versión mayor');
assert(/versión/.test(E.comprobar(E.leer(con({ A1: '3.0' })))[0].msg));
bloquea('E01', con({ A1: { t: 'n', v: 2 } }), 'A1 que no es texto');
bloquea('E01', con({ B7: 'sp' }), 'otro tipo');
bien('E01: versión y tipo');
bloquea('E02', con({ A4: 'identificador' }), 'clave de META cambiada');
bloquea('E02', con({ D2: 'CLUBES' }), 'título de bloque');
bloquea('E02', con({ [c('MESAS', 'ganador', 3)]: 'quien gana' }), 'cabecera');
bloquea('E02', con({ [c('MESAS', 'estado', 4)]: 'rara' }), 'estado de mesa desconocido');
bloquea('E02', con({ [c('ENCUENTROS', 'ronda', 4)]: 'uno' }), 'un número que no es número');
bloquea('E02', con({ [c('ENCUENTROS', 'ronda', 100)]: 3 }), 'filas fuera del bloque');
bien('E02: formato de la hoja');
bloquea('E03', con({ B4: 'Con Mayúsculas' }), 'id');
bloquea('E03', X.hoja(BASE), 'id usado por otro tipo', { indices: [{ torneos: [{ id: BASE.torneo.id, tipo: 'sp' }] }] });
bloquea('E03', con({ B4: 'equipos-alcor-2027' }), 'id con un apellido');
bloquea('E03', con({ B4: 'equipos-90101' }), 'id con una licencia');
assert.deepStrictEqual(cods(E.comprobar(E.leer(X.hoja(BASE)), { indices: [{ torneos: [{ id: BASE.torneo.id, tipo: 'equipos' }] }] }), 'bloquea'), []);
bien('E03: id válido, de nadie más y sin apellidos ni licencias');
bloquea('E04', con({ [c('MESAS', 'tantos_local', 4)]: { t: 'e', v: 42 } }), 'celda con error');
bloquea('E04', con({ B5: 'x'.repeat(400) }), 'texto desmesurado');
bien('E04: celdas con error');
for (const [que, cambios] of [['nombre con cifras', { [c('PLANTILLAS', 'nombre', 4)]: 'Alba2' }], ['apellido con arroba', { [c('PLANTILLAS', 'apellido1', 4)]: 'a@b' }],
  ['apellido muy largo', { [c('PLANTILLAS', 'apellido2', 4)]: 'a'.repeat(61) }], ['nombre en una mesa', { [c('MESAS', 'local1_nombre', 4)]: 'Alba 600111222' }],
  ['licencia mal', { [c('PLANTILLAS', 'lic', 4)]: '600111222' }], ['licencia con signos', { [c('MESAS', 'local1_lic', 4)]: '90101-A' }], ['licencia en clasificación', { [c('CLASIFICACION_JUGADORES', 'lic', 4)]: '1234567' }],
  ['teléfono en un equipo', { E4: 'Peña 600 111 222' }], ['teléfono en el lugar', { B10: 'Llamar al 612345678' }]]) bloquea('E05', con(cambios), que);
bien('E05: datos personales; el mensaje da la celda y no repite el valor');
bloquea('E06', con({ E5: 'Peña Alerce' }), 'nombre repetido');
bloquea('E06', con({ E5: null }), 'equipo sin nombre');
bloquea('E06', con({ D5: 9 }), 'número saltado');
bloquea('E06', con({ B11: 3 }), 'n_equipos que no cuadra');
bien('E06: equipos 1…n, con nombre y sin repetir');
{
  const J = copia(BASE), [a, b] = [J.encuentros[0], J.encuentros[1]];
  [a.visitante, b.visitante] = [b.visitante, a.visitante]; a.mesas = b.mesas = [];
  bloquea('E07', X.hoja(X.sumar(J)), 'con 8 equipos, el de las reglas');
  const J2 = copia(BASE); J2.encuentros[0].visitante = J2.encuentros[0].local; bloquea('E07', X.hoja(J2), 'un equipo contra sí mismo');
  const J3 = copia(BASE); J3.encuentros[0].fecha = '2027-02-14'; bloquea('E07', X.hoja(J3), 'dos fechas en una ronda');
  bien('E07: calendario a doble vuelta (con 7 y 8, el de las reglas)');
}
{
  const mesa = (fn) => { const J = copia(BASE); fn(J.encuentros[0].mesas[0]); return X.hoja(J); };
  bloquea('E08', mesa((m) => { m.tantos = [200, 200]; }), 'empate');
  bloquea('E08', mesa((m) => { m.tantos = [360, 100]; m.ganador = 'l'; }), 'más de 350');
  bloquea('E08', mesa((m) => { m.ganador = m.ganador === 'l' ? 'v' : 'l'; }), 'ganador al revés');
  bloquea('E08', mesa((m) => { m.visitante = []; m.tantos = [175, 0]; m.ganador = 'l'; }), 'un lado vacío y 175-0 es ausencia, no jugada');
  bloquea('E08', mesa((m) => { m.estado = 'ausencia'; m.tantos = [175, 0]; m.ganador = 'l'; }), 'ausencia con jugadores en los dos lados');
  bloquea('E08', mesa((m) => { m.estado = 'incomparecencia'; m.tantos = [350, 0]; m.ganador = 'l'; }), 'incomparecencia que no es 175-0');
  bloquea('E08', mesa((m) => { m.estado = 'pendiente'; m.ganador = null; }), 'pendiente con tantos');
  bloquea('E08', con({ [c('MESAS', 'mesa', 4)]: 2 }), 'mesa repetida');
  for (const fn of [(m) => { m.local = []; }, (m) => { m.local = []; m.visitante = []; }, (m) => { m.visitante = [m.visitante[0]]; }]) {
    const J = copia(BASE); fn(J.encuentros[0].mesas[0]);
    assert.deepStrictEqual(cods(E.comprobar(E.leer(X.hoja(X.sumar(J)))), 'bloquea'), [], 'los tantos mandan aunque falten jugadores');
  }
  bien('E08: estados y tantos de cada mesa; los tantos mandan aunque falten jugadores');
}
bloquea('E09', con({ [c('ENCUENTROS', 'partidas_local', 4)]: 7 }), 'partidas');
bloquea('E09', con({ [c('ENCUENTROS', 'tantos_visitante', 4)]: 1 }), 'tantos');
bloquea('E09', con({ [c('ENCUENTROS', 'puntos_local', 4)]: 0, [c('ENCUENTROS', 'puntos_visitante', 4)]: 0 }), 'punto sin dar');
bloquea('E09', con({ [c('ENCUENTROS', 'estado', 4)]: 'anulado' }), 'anulado sin equipo anulado');
bien('E09: cada encuentro suma lo de sus mesas');
bloquea('E10', con({ [c('CLASIFICACION_EQUIPOS', 'pg', 4)]: 99 }), 'suma');
bloquea('E10', con({ [c('CLASIFICACION_EQUIPOS', 'equipo', 4)]: BASE.clasificacion_equipos[1].equipo }), 'equipo repetido');
bloquea('E10', con({ [c('CLASIFICACION_EQUIPOS', 'puesto', 5)]: 7 }), 'puestos');
bien('E10: clasificación de equipos');
bloquea('E11', con({ [c('CLASIFICACION_JUGADORES', 'gan', 4)]: 9 }), 'ganadas');
bloquea('E11', con({ [c('CLASIFICACION_JUGADORES', 'lic', 4)]: '90815' }), 'quien no ha jugado');
bien('E11: clasificación de jugadores');
{
  const J = copia(BASE); for (let k = 16; J.equipos[0].jugadores.length < 401 - 105; k++) J.equipos[0].jugadores.push({ lic: String(91000 + k), nombre: 'Alba', apellido1: 'Alcor', apellido2: 'Arce', cedido_de: null, desde_jornada: null });
  bloquea('E12', X.hoja(J), 'más de 400');
  bien('E12: más de 400 jugadores');
}

/* ---------- 3. lo que pide confirmar o solo avisa ---------- */
{
  const J = copia(X.campeonato({ n: 8, jugadas: 6, sinJugar: 0 })), m = J.encuentros[0].mesas[0];
  Object.assign(m, { estado: 'pendiente', ganador: null, tantos: [null, null] }); X.sumar(J);
  assert.strictEqual(J.jornada.numero, 2);
  const { v } = leer(X.hoja(J)); const e14 = v.find((x) => x.cod === 'E14');
  assert(e14 && e14.gravedad === 'confirma' && /\b1 mesa\b/.test(e14.msg), JSON.stringify(v));
  bien('E14: mesas sin resultado en jornadas anteriores');
}
{
  const publicado = X.campeonato({ n: 8, jugadas: 2 }), nuevo = X.campeonato({ n: 8, jugadas: 1 });
  const e15 = leer(X.hoja(nuevo), { actual: publicado }).v.find((x) => x.cod === 'E15');
  assert(e15 && e15.gravedad === 'confirma' && /28 mesas decididas menos/.test(e15.msg), JSON.stringify(e15));
  assert(!leer(X.hoja(publicado), { actual: publicado }).v.some((x) => x.cod === 'E15'), 'volver a publicar lo mismo no pregunta');
  assert(!leer(X.hoja(nuevo), { actual: { ...publicado, torneo: { ...publicado.torneo, id: 'otro' } } }).v.some((x) => x.cod === 'E15'));
  bien('E15: un Excel con menos mesas decididas que lo publicado pide confirmar y dice cuántas');
}
{
  const J = copia(BASE), m = J.encuentros[0].mesas[2];
  m.local[1] = { lic: '99999', nombre: null }; X.sumar(J);
  const { v, j } = leer(X.hoja(J)), a = v.filter((x) => x.cod === 'E16');
  assert.strictEqual(a.length, 1); assert.strictEqual(a[0].gravedad, 'avisa');
  assert(/ronda 1\b/.test(a[0].msg) && a[0].msg.includes('Peña Alerce - Peña Boj') && /mesa 3\b/.test(a[0].msg) && !a[0].msg.includes('99999'), a[0].msg);
  assert.strictEqual(j.encuentros[0].mesas[2].local[1].nombre, null);
  bien('E16: jugador que no está en ninguna plantilla: dice ronda, encuentro y mesa, sin la licencia');
}

/* ---------- 4. el índice ---------- */
const IND = { version: '1.0', publicado: 'x', torneos: [{ id: 'otro', nombre: 'OTRO', tipo: 'sp', estado: 'en_juego', fecha: '2026-01-01' }] };
{
  const J = { ...X.campeonato({ n: 8, jugadas: 3 }), publicado: AHORA }, i = C.indiceNuevo(IND, J);
  assert.deepStrictEqual(i.torneos[0], { id: J.torneo.id, nombre: J.torneo.nombre, tipo: 'equipos', temporada: '2026-27', fecha: '2027-02-13', estado: 'en_juego', jornada_actual: 1, n_jornadas: 3, n_participantes: 8, ganador: null });
  const fin = { ...X.campeonato({ n: 5, jugadas: 10, sinJugar: 0 }), publicado: AHORA }, uno = fin.clasificacion_equipos.filter((f) => f.puesto === 1);
  assert.strictEqual(uno.length, 1);
  assert.deepStrictEqual(C.indiceNuevo(IND, fin).torneos[0].ganador, { id: uno[0].equipo, corto: X.EQUIPOS[uno[0].equipo - 1] });
  fin.clasificacion_equipos[1].puesto = 1;
  assert.strictEqual(C.indiceNuevo(IND, fin).torneos[0].ganador, null);
  bien('índice de equipos: número de equipos, ganador solo al terminar y ninguno si hay empate en el primer puesto');
}
{ // sp, parejas e individual: la línea del índice sale byte a byte como antes de tocar contrato.js (textos sacados del contrato.js anterior)
  const j = (tipo, estado) => ({ publicado: AHORA, torneo: { id: tipo + '-oro', nombre: 'ORO ' + tipo, tipo, temporada: '2026-27', fecha: '2027-02-13', estado, n_jornadas: 3, n_participantes: 2 }, jornada: { numero: 2 },
    participantes: [{ id: 1, corto: 'Uno' }, { id: 2, corto: 'Dos' }], clasificacion: [{ grupo: 'A', puesto: 1, id: 2 }, { grupo: 'A', puesto: 2, id: 1 }] });
  const oro = (tipo, estado, ganador) => `{\n "version": "1.0",\n "publicado": "${AHORA}",\n "torneos": [\n  {\n   "id": "${tipo}-oro",\n   "nombre": "ORO ${tipo}",\n   "tipo": "${tipo}",\n   "temporada": "2026-27",\n   "fecha": "2027-02-13",\n   "estado": "${estado}",\n   "jornada_actual": 2,\n   "n_jornadas": 3,\n   "n_participantes": 2,\n   "ganador": ${ganador}\n  },\n  {\n   "id": "otro",\n   "nombre": "OTRO",\n   "tipo": "sp",\n   "estado": "en_juego",\n   "fecha": "2026-01-01"\n  }\n ]\n}\n`;
  for (const tipo of ['sp', 'parejas', 'individual']) {
    assert.strictEqual(C.aTexto(C.indiceNuevo(IND, j(tipo, 'en_juego'))), oro(tipo, 'en_juego', 'null'));
    assert.strictEqual(C.aTexto(C.indiceNuevo(IND, j(tipo, 'terminado'))), oro(tipo, 'terminado', '{\n    "id": 2,\n    "corto": "Dos"\n   }'));
  }
  bien('sp, parejas e individual: el índice sale idéntico byte a byte');
}
/* ---------- 1, 2 o 3 vueltas ---------- */
{
  for (const n of [7, 8]) for (const vueltas of [1, 2, 3]) {
    const J = X.campeonato({ n, vueltas, jugadas: 1 }), { v, j } = leer(X.hoja(J));
    assert.deepStrictEqual(cods(v, 'bloquea'), [], `${n} equipos, ${vueltas} vueltas: ${JSON.stringify(v)}`);
    assert.strictEqual(j.torneo.n_vueltas, vueltas);
    assert.strictEqual(j.torneo.n_rondas, vueltas * (n % 2 ? n : n - 1));
    assert.deepStrictEqual(j, { ...J, publicado: AHORA });
  }
  bien('1, 2 y 3 vueltas, con 7 y 8 equipos: rondas y calendario');
}
{
  // La hoja más grande: 10 equipos y 3 vueltas llenan ENCUENTROS hasta la fila 138 y MESAS hasta la 948.
  const J = X.campeonato({ n: 10, vueltas: 3, jugadas: 1 }), h = X.hoja(J), { v, j } = leer(h);
  assert(h[X.celdaDe('ENCUENTROS', 'ronda', 138)] && h[X.celdaDe('MESAS', 'ronda', 948)] && !h[X.celdaDe('MESAS', 'ronda', 949)]);
  assert.deepStrictEqual(cods(v, 'bloquea'), [], JSON.stringify(v));
  assert.strictEqual(j.encuentros.length, 135);
  h[X.celdaDe('MESAS', 'ronda', 949)] = { t: 'n', v: 1 };
  assert(cods(leer(h).v, 'bloquea').includes('E02'));
  bien('10 equipos y 3 vueltas caben enteros; una fila de más bloquea');
}
{
  const darVuelta = (J, ronda) => { const x = J.encuentros.find((e) => e.ronda === ronda && e.visitante != null); [x.local, x.visitante] = [x.visitante, x.local]; return J; };
  const tres = (n) => X.campeonato({ n, vueltas: 3, jugadas: 0, sinJugar: 0 });
  const e07 = (J, que, op) => { const { v } = leer(X.hoja(J, op)); const x = v.find((y) => y.cod === 'E07'); assert(x && x.gravedad === 'bloquea', `${que}: ${JSON.stringify(v)}`); return x.msg; };
  for (const n of [7, 8, 10]) {
    const R = n % 2 ? n : n - 1;
    assert(e07(darVuelta(tres(n), 2 * R + 1), 'la 3.ª vuelta no es como la 1.ª').includes(`ronda ${2 * R + 1}`));
    assert(e07(darVuelta(tres(n), R + 1), 'la 2.ª vuelta no es la 1.ª cambiada').includes(`ronda ${R + 1}`));
  }
  assert(e07(tres(8), 'sobran rondas para 2 vueltas', { meta: { n_vueltas: 2 } }).includes('14 rondas'));
  for (const n_vueltas of [0, 4, null]) assert(cods(leer(X.hoja(tres(8), { meta: { n_vueltas } })).v, 'bloquea').includes('E02'), String(n_vueltas));
  bien('con 3 vueltas, un calendario mal puesto o unas vueltas que no son 1, 2 ni 3 bloquean');
}
/* ---------- revisión de seguridad: el identificador y los avisos ---------- */
// Cambia la licencia del jugador 15 (no juega ninguna mesa) o apunta en una mesa a alguien que no está en ninguna plantilla.
const conLic = (J, equipo, lic) => { J.equipos[equipo - 1].jugadores[14].lic = lic; return J; };
const enMesa = (J, lic) => { J.encuentros[0].mesas[0].local[0] = { lic, nombre: null }; return X.sumar(J); };
const delId = (J, meta) => { const { v } = leer(X.hoja(J, { meta })); return v.filter((x) => x.cod === 'E03'); };
const bloqueaId = (id, J, que) => { J.torneo.id = id; const x = delId(J); assert(x.length && x.every((y) => y.gravedad === 'bloquea'), `${que}: «${id}» tiene que bloquear`);
  for (const trozo of id.match(/\d{2,}|no-?\d+|f\d+/g) || []) assert(!x.some((y) => y.msg.includes(trozo)), 'el mensaje no repite lo que bloquea'); };
const valeId = (id, J) => { J.torneo.id = id; assert.deepStrictEqual(delId(J), [], `«${id}» tiene que valer`); };
{
  for (const id of ['equipos-600111222', 'equipos-600-11-12-22', 'equipos-34-600-111-222', 'liga-912-345-678-2027']) bloqueaId(id, X.campeonato(), 'un teléfono');
  for (const id of ['equipos-2027', 'equipos-2027-02-13', 'equipos-2026-27', 'equipos-2027-02-13-2', 'equipos-2029-09-28-8', 'equipos-2026-2027']) valeId(id, X.campeonato());
  bien('E03: un teléfono, junto o partido con guiones, bloquea; las fechas y las temporadas no');
}
{
  bloqueaId('equipos-no1234', conLic(X.campeonato(), 1, 'NO1234'), 'licencia NO');
  bloqueaId('equipos-no-1234', conLic(X.campeonato(), 1, 'NO1234'), 'licencia NO con guion');
  bloqueaId('liga-f12-2027', conLic(X.campeonato(), 1, 'F12'), 'licencia F de dos cifras');
  valeId('equipos-123', conLic(X.campeonato(), 1, '123'));
  valeId('equipos-no12', conLic(X.campeonato(), 1, 'NO1234'));
  bloqueaId('equipos-no1234', enMesa(X.campeonato(), 'NO1234'), 'licencia NO solo en una mesa');
  bloqueaId('equipos-90999', enMesa(X.campeonato(), '90999'), 'licencia solo en una mesa');
  bien('E03: la licencia entera bloquea, también NO y F y las que solo están en las mesas; las de 1 a 3 cifras sin letras, no');
}
{
  const J = enMesa(conLic(conLic(X.campeonato(), 1, '123'), 2, '45'), 'NO1234');
  const avisos = [{ codigo: 'x', texto: 'repite 123 y 45; sale no1234, No 1234 y NO1234. Mesa 145, fila 450 y 12,45.' }, { codigo: 'x', lic: '45', texto: 'tantos 450 y 45' }];
  assert.deepStrictEqual(E.avisos(E.leer(X.hoja(J, { avisos }))).map((a) => a.texto), ['repite … y …; sale …, … y …. Mesa 145, fila 450 y 12,45.', 'tantos 450 y …']);
  bien('avisos: las licencias de plantillas y mesas se tapan enteras, sin distinguir mayúsculas, y ningún otro número');
}
{
  const J = X.campeonato(), ficha = (nombre) => ({ version: '1.0', torneos: [{ id: J.torneo.id, nombre, tipo: 'equipos' }] });
  const e03b = (indices) => E.comprobar(E.leer(X.hoja(J)), { indices }).filter((x) => x.cod === 'E03b');
  assert.deepStrictEqual(e03b([ficha(J.torneo.nombre), null]), []);
  for (const indices of [[ficha('OTRO CAMPEONATO'), null], [null, ficha('OTRO CAMPEONATO')]]) {
    const [x] = e03b(indices); assert(x && x.gravedad === 'confirma' && x.msg.includes('OTRO CAMPEONATO'), JSON.stringify(x));
  }
  bien('E03b: mismo identificador con otro nombre pide confirmar');
}
console.log(`\n${ok} comprobaciones correctas`);
