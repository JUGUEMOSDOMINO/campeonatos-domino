// assets/ranking-cambios.js: la lógica del apartado «Ranking» del panel. Datos inventados (licencias 9001 a 9999; nombre y apellidos con la misma inicial).
// Uso: node pruebas/probar_ranking_cambios.cjs
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const XLSX = require('../assets/xlsx.mini.min.js');
const C = require('../assets/ranking-cambios.js'), M = require('../assets/motor_ranking.js'), D = require('../assets/datos_ranking.js'), RK = require('../assets/ranking.js'), X = require('../assets/excel_ranking.js');

let fallos = 0, hechos = 0;
const casos = [];
const ok = (nombre, fn) => casos.push([nombre, fn]);

const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// La licencia de quien se da de alta: 9001 a 9999, porque la validación del ranking solo admite 4 cifras
const NUEVA = 9001 + 599;
const persona = (i) => { const c = L[i % 26], s = i >= 26 ? 'o' : ''; return { nombre: `${c}da${s}`, apellido1: `${c}rco${s}`, apellido2: `${c}lto${s}` }; };
const completo = (i) => { const p = persona(i); return `${p.nombre} ${p.apellido1} ${p.apellido2}`; };
const cod = (i) => 'J' + String(i + 1).padStart(4, '0');
const N = 44;
const fila = (puesto, i, j, extra) => ({ fila: puesto, grupo: 'A', puesto, lic1: 9001 + i, nombre1: completo(i), lic2: 9001 + j, nombre2: completo(j), retirada: null, lic_sust: null, nombre_sust: null, sustituye_a: null, partidas_sust: null, caso: null, ...extra });
const torneo = (col, nombre, fecha, tipo, extra) => ({ col, nombre, fecha, tipo, fecha_licencias: null, partidas: 7, categoria_forzada: null, web_id: null, resultados: Array.from({ length: 20 }, (_, k) => fila(k + 1, 2 * k, 2 * k + 1)), ...extra });
const base = (extra) => ({ formato: 'ranking-fvd-datos', version: 1, temporada: '2026-27', cerrada: false, plazas_manual: { sp: [], open: [] },
  ajustes: { antes_alta: true, n_mejores: 7, plazas_ce: 6, web_id: 'ranking-de-prueba', normativa_url: null, contacto: 'openpyxl' },
  jugadores: Array.from({ length: N }, (_, i) => ({ fila: 3 + i, codigo: cod(i), ...persona(i), renuncia_ce: false, plaza_suelta: null, notas: null })),
  licencias: Array.from({ length: N }, (_, i) => ({ fila: 3 + i, licencia: 9001 + i, codigo: cod(i), asociacion: 'Asociación de ejemplo', desde: 2026, hasta: null, alta: null })),
  torneos: [torneo(1, '1º Torneo de prueba', '2026-09-12', 'sp'), torneo(2, '2º Open de prueba', '2026-10-10', 'federacion')], ...extra });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rkc-'));
// Un Excel del ranking de prueba con la hoja WEB `web` (por defecto, la que sale de esos datos) y sus hojas de entrada.
function excel(datos, web) {
  const j = path.join(tmp, 'web.json'), d = path.join(tmp, 'datos.json'), f = path.join(tmp, 'rk.xlsx');
  fs.writeFileSync(j, JSON.stringify(web || M.calcular(datos).doc)); fs.writeFileSync(d, JSON.stringify(datos));
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), j, f, '--datos', d]);
  return fs.readFileSync(f);
}
const leer = (bytes) => { const libro = XLSX.read(bytes, { type: 'buffer' }); return { datos: D.importar(libro), web: RK.leer(libro.Sheets.WEB).doc }; };

/* ---------- comprobar: el cálculo contra la hoja WEB ---------- */
ok('un Excel cuyo cálculo coincide: ninguna diferencia', () => {
  const x = leer(excel(base()));
  assert.deepStrictEqual(C.comprobar(x.web, x.datos), []);
});
ok('si el Excel dice otro total, otra licencia u otra asociación, se dice quién y en qué', () => {
  const datos = base(), web = M.calcular(datos).doc;
  web.ranking[0].total += 10; web.ranking[1].asociacion = 'Otra asociación'; web.ranking[2].licencia = '46/ 9999';
  const x = leer(excel(datos, web)), dif = C.comprobar(x.web, x.datos);
  assert.strictEqual(dif.length, 3);
  assert(/total/.test(dif.find((d) => d.puesto === web.ranking[0].puesto).texto));
  assert(dif.some((d) => /asociación: Otra asociación \/ Asociación de ejemplo/.test(d.texto)));
  assert(dif.some((d) => /licencia: 46\/ 9999/.test(d.texto)));
});
ok('si no coincide un torneo o los datos generales, también se dice', () => {
  const datos = base(), web = M.calcular(datos).doc;
  web.torneos[1].parejas = 19; web.torneo.n_mejores = 6;
  const x = leer(excel(datos, web)), t = C.comprobar(x.web, x.datos).map((d) => d.nombre + ': ' + d.texto).join(' | ');
  assert(/2º Open de prueba: parejas: 19 \/ 20/.test(t), t); assert(/mejores/.test(t), t);
});

/* ---------- jugadores y licencias ---------- */
const licsDe = (d, c) => d.licencias.filter((l) => l.codigo === c).map((l) => [l.licencia, l.desde, l.hasta]);
const filaDoc = (d, i) => M.calcular(d).doc.ranking.find((f) => f.nombre === persona(i).nombre);

ok('una licencia nueva cierra la anterior, conserva la asociación y no cambia el código ni los puntos', () => {
  const antes = base(), d = C.nuevaLicencia(antes, cod(0), { licencia: 9500, desde: 2027 });
  assert.deepStrictEqual(licsDe(d, cod(0)), [[9001, 2026, 2026], [9500, 2027, null]]);
  assert.strictEqual(d.licencias.find((l) => l.licencia === 9500).asociacion, 'Asociación de ejemplo');
  assert.strictEqual(filaDoc(d, 0).total, filaDoc(antes, 0).total);
  assert.deepStrictEqual([filaDoc(d, 0).licencia, filaDoc(d, 0).licencia_ant], ['46/ 9500', '46/ 9001']);
  assert.deepStrictEqual(antes, base(), 'no cambia lo que recibe');
});
ok('una licencia de más de 4 cifras no se guarda y dice por qué; tampoco una que ya es de otro o un año que no vale', () => {
  assert.throws(() => C.nuevaLicencia(base(), cod(0), { licencia: 99999, desde: 2027 }), /hasta 4 cifras/);
  assert.throws(() => C.nuevaLicencia(base(), cod(0), { licencia: 9002, desde: 2027 }), /ya es de otro jugador/);
  assert.throws(() => C.nuevaLicencia(base(), cod(0), { licencia: 9500, desde: 27 }), /año/);
  assert.throws(() => C.nuevaLicencia(base(), cod(0), { licencia: 9001, desde: 2027 }), /Ya tiene la licencia/);
});
ok('un jugador nuevo recibe el código siguiente y nunca reutiliza uno', () => {
  const datos = base(); datos.historial = [{ fecha: '2026-12-01T10:00:00Z', que: 'x', cambios: [['J0090', 1, 10, null, null]] }];
  const r = C.nuevoJugador(datos, { nombre: 'Zoe', apellido1: 'Zarco', apellido2: 'Zalto', licencia: NUEVA, desde: 2027, asociacion: 'Otra' });
  assert.strictEqual(r.codigo, 'J0091');
  assert.deepStrictEqual(licsDe(r.datos, 'J0091'), [[9600, 2027, null]]);
  const j = r.datos.jugadores[r.datos.jugadores.length - 1];
  assert.deepStrictEqual([j.codigo, j.nombre, j.apellido1, j.renuncia_ce, j.fila], ['J0091', 'Zoe', 'Zarco', false, 3 + N]);
  assert.throws(() => C.nuevoJugador(base(), { nombre: 'Zoe', apellido1: '' }), /apellido/);
  assert.throws(() => C.nuevoJugador(base(), { nombre: 'Zoe 2', apellido1: 'Zarco' }), /cifras/);
  assert.deepStrictEqual(C.repetidos(base(), { nombre: 'ada', apellido1: 'Árco' }), [cod(0)]);
});
ok('corregir nombre y asociación: cambia el nombre y la asociación vigente, no el código', () => {
  const d = C.corregirJugador(base(), cod(3), { nombre: 'Dada', apellido1: 'Darcos', apellido2: '', asociacion: 'Club nuevo' });
  const j = d.jugadores.find((x) => x.codigo === cod(3));
  assert.deepStrictEqual([j.nombre, j.apellido1, j.apellido2], ['Dada', 'Darcos', null]);
  assert.strictEqual(d.licencias.find((l) => l.codigo === cod(3)).asociacion, 'Club nuevo');
});

ok('lista de enero: se cambia, ya estaba, no se encuentra y dudoso, y solo se guarda lo primero', () => {
  const texto = ['Licencia anterior\tLicencia nueva\tNombre',
    `46/ 9001\t46/ 9101\t${completo(0)}`,                       // se cambia
    `9002;9102;${persona(1).apellido1} ${persona(1).apellido2}, ${persona(1).nombre}`,   // se cambia, con «apellidos, nombre»
    `8888, 9103, Nadie Nunca`,                                   // no se encuentra
    `9003, 9104, Persona Distinta`,                              // el nombre no cuadra
    `9004, 9005, ${completo(3)}`,                                // la nueva ya es de otro
    `9005, 91050, ${completo(4)}`,                               // más de 4 cifras
    `9007, 9107, ${completo(6)}`, `9007, 9108, ${completo(6)}`,  // la misma dos veces con distinta nueva
    `9009, 9109, ${completo(8)}`, `9009, 9109, ${completo(8)}`,  // línea repetida: una vale
  ].join('\n');
  const lineas = C.leerLista(texto);
  assert.strictEqual(lineas.length, 10);
  const p = C.planEnero(base(), lineas, 2027);
  assert.deepStrictEqual(p.cambia.map((x) => [x.codigo, x.anterior, x.nueva]), [[cod(0), 9001, 9101], [cod(1), 9002, 9102], [cod(8), 9009, 9109]]);
  assert.deepStrictEqual(p.noEncontrado.map((x) => x.anterior), [8888]);
  assert.deepStrictEqual(p.dudoso.map((x) => x.anterior), [9003, 9004, 9005, 9007, 9007, 9009]);
  assert(/nombre/.test(p.dudoso[0].motivo) && /de otro/.test(p.dudoso[1].motivo) && /4 cifras/.test(p.dudoso[2].motivo) && /repetid/i.test(p.dudoso[5].motivo), JSON.stringify(p.dudoso.map((x) => x.motivo)));
  const d = C.aplicarEnero(base(), p);
  assert.deepStrictEqual(licsDe(d, cod(0)), [[9001, 2026, 2026], [9101, 2027, null]]);
  assert.strictEqual(d.licencias.length, N + 3);
  // pegar la misma lista otra vez no cambia nada
  const otra = C.planEnero(d, lineas, 2027);
  assert.deepStrictEqual([otra.cambia, otra.yaEstaba.map((x) => x.nueva)], [[], [9101, 9102, 9109]]);
  assert.deepStrictEqual(C.aplicarEnero(d, otra), d);
});

/* ---------- corregir un torneo ---------- */
const puntosDe = (d, i, col) => { const doc = M.calcular(d).doc, k = doc.torneos.findIndex((t) => t.col === col), f = doc.ranking.find((x) => x.nombre === persona(i).nombre); return f ? f.puntos[k] : 0; };

ok('cambiar quién es un jugador de una fila: los puntos pasan al otro', () => {
  const antes = base(), d = C.corregirFila(antes, 1, 1, { lic1: 9041, nombre1: 'Otro nombre' });   // el 9041 no jugó ese torneo
  assert.strictEqual(puntosDe(d, 0, 1), 0); assert.strictEqual(puntosDe(d, 40, 1), puntosDe(antes, 0, 1));
  assert.strictEqual(puntosDe(d, 1, 1), puntosDe(antes, 1, 1));
});
ok('la licencia que se escribe en la fila por un jugador es la suya en la fecha del torneo', () => {
  const d = C.nuevaLicencia(base(), cod(0), { licencia: 9500, desde: 2027 });
  assert.deepStrictEqual(C.paraFila(d, cod(0), '2026-09-12'), { lic: 9001, nombre: 'Ada Arco' });
  assert.deepStrictEqual(C.paraFila(d, cod(0), '2027-02-01'), { lic: 9500, nombre: 'Ada Arco' });
  const r = C.nuevoJugador(d, { nombre: 'Zoe', apellido1: 'Zarco' });
  assert.deepStrictEqual(C.paraFila(r.datos, r.codigo, '2026-09-12'), { lic: 'NO', nombre: 'Zoe Zarco' });
});
ok('retirada con su caso, datos del torneo y quitar una casilla', () => {
  let d = C.corregirFila(base(), 1, 1, { retirada: 4, caso: '9' });
  assert.strictEqual(puntosDe(d, 0, 1), 0);
  d = C.corregirFila(d, 1, 1, { retirada: null, caso: null });
  assert.strictEqual(puntosDe(d, 0, 1), puntosDe(base(), 0, 1));
  d = C.corregirTorneo(d, 1, { nombre: 'Otro nombre', partidas: 6, categoria_forzada: 600 });
  assert.deepStrictEqual([d.torneos[0].nombre, d.torneos[0].partidas, d.torneos[0].categoria_forzada, d.torneos[0].tipo], ['Otro nombre', 6, 600, 'sp']);
});
ok('un torneo que no puntúa se aparta, los de detrás se corren y siguen en la web; al recuperarlo vuelve a su sitio', () => {
  const antes = base(), d = C.apartar(antes, 1, '2027-01-02T10:00:00Z');
  assert.deepStrictEqual([d.torneos.map((t) => [t.col, t.nombre]), d.apartados.map((t) => [t.col, t.nombre, t.apartado])], [[[1, '2º Open de prueba']], [[1, '1º Torneo de prueba', '2027-01-02T10:00:00Z']]]);
  assert.strictEqual(M.calcular(d).doc.torneos.length, 1);
  const r = C.recuperar(d, 0);
  assert.deepStrictEqual(r.torneos, antes.torneos); assert.strictEqual(r.apartados, undefined);
});
ok('quitar un torneo lo borra; los demás se quedan', () => {
  const q = C.quitar(base(), 1);
  assert.deepStrictEqual([q.torneos.map((t) => [t.col, t.nombre]), q.apartados], [[[1, '2º Open de prueba']], undefined]);
});

/* ---------- avisos en claro, quién sale distinto y el historial ---------- */
ok('cada ✖ se dice con su torneo y su puesto, o con el jugador; arreglar uno de dos no cuenta como uno nuevo', () => {
  let d = C.corregirFila(base(), 1, 1, { retirada: 9 });                     // fuera de 1…7
  d = C.corregirFila(d, 1, 2, { lic1: 9001 });                              // el 9001 sale dos veces
  const errores = C.avisos(d).filter((a) => a.nivel === '✖').map((a) => a.texto);
  assert(errores.some((t) => /«1º Torneo de prueba», grupo A, puesto 1: Retirada/.test(t)), errores.join(' | '));
  assert(errores.every((t) => !/[✖⚠]/.test(t)), errores.join(' | '));
  assert(C.avisos(d).some((a) => a.col === 1 && a.fila === 1));
  assert(C.nuevosErrores(base(), d).length >= 2);
  assert.deepStrictEqual(C.nuevosErrores(d, C.corregirFila(d, 1, 1, { retirada: null })), []);
});
ok('quién sale distinto, y el historial lo apunta con códigos, sin nombres, como mucho 50 veces', () => {
  const antes = base(), d = C.corregirFila(antes, 1, 1, { lic1: 9041 });
  const c = C.cambiosEntre(antes, d), de = (k) => c.find((x) => x.codigo === cod(k));
  assert(de(0) && de(40), JSON.stringify(c)); assert.strictEqual(de(40).antes, null); assert(de(0).antes.total > (de(0).despues ? de(0).despues.total : 0));
  let h = C.anotar(antes, d, 'Torneo corregido', '2027-01-02T10:00:00Z');
  assert.strictEqual(h.historial[0].que, 'Torneo corregido');
  assert(h.historial[0].cambios.some((x) => x[0] === cod(0) && x.length === 5));
  assert(!/ada|arco/i.test(JSON.stringify(h.historial)));
  for (let i = 0; i < 60; i++) h = C.anotar(h, h, 'otra ' + i, '2027-01-02T10:00:00Z');
  assert.strictEqual(h.historial.length, C.MAX_HISTORIAL); assert.strictEqual(C.MAX_HISTORIAL, 50); assert.strictEqual(h.historial[0].que, 'otra 59');
});

/* ---------- comparar dos versiones: un Excel o una anterior ---------- */
ok('un Excel antiguo: dice lo que SE PIERDE (torneo, jugador y licencia), lo que se añade y lo que cambia', () => {
  let actual = C.nuevaLicencia(base(), cod(0), { licencia: 9500, desde: 2027 });
  actual = C.nuevoJugador(actual, { nombre: 'Zoe', apellido1: 'Zarco', licencia: NUEVA, desde: 2027 }).datos;
  actual.torneos.push(torneo(3, '3º Torneo de prueba', '2026-11-14', 'sp', { web_id: 'tres-2026-11-14' }));
  actual.torneos[0].web_id = 'uno-2026-09-12';
  const viejo = base(); viejo.jugadores[1].apellido1 = 'Otro'; viejo.torneos[1].resultados[0].puesto = 2;
  viejo.torneos.push(torneo(3, '4º Torneo de prueba', '2026-12-12', 'asociacion'));
  const dif = C.diferencias(actual, viejo);
  assert.deepStrictEqual(dif.pierde, { torneos: ['«3º Torneo de prueba» (14/11/2026)'], jugadores: ['Zoe Zarco (J0045)'], licencias: ['46/ 9500 de Ada Arco (J0001)', '46/ 9600 de Zoe Zarco (J0045)'] });
  assert.deepStrictEqual(dif.anade.torneos, ['«4º Torneo de prueba» (12/12/2026)']);
  assert(dif.cambia.torneos.some((x) => /2º Open.*: cambia 1 fila/.test(x)), JSON.stringify(dif.cambia));
  assert(dif.cambia.jugadores.some((x) => /Otro/.test(x)) && dif.cambia.licencias.some((x) => /9001.*hasta/.test(x)), JSON.stringify(dif.cambia));
  assert.strictEqual(dif.nada, false);
  assert.strictEqual(C.diferencias(actual, C.copia(actual)).nada, true);
});
ok('al sustituir los datos por un Excel se conservan el historial, los apartados y el identificador de cada campeonato', () => {
  let actual = C.anotar(base(), base(), 'algo', '2027-01-02T10:00:00Z');
  actual.torneos[0].web_id = 'uno-2026-09-12'; actual.algo_nuevo = 1;
  actual = C.apartar(actual, 2, '2027-01-02T10:00:00Z');
  const delExcel = base(); delExcel.torneos.pop();
  const d = C.importarSobre(actual, delExcel);
  assert.deepStrictEqual([d.torneos[0].web_id, d.historial.length, d.apartados.length, d.algo_nuevo], ['uno-2026-09-12', 1, 1, 1]);
  assert.strictEqual(C.importarSobre(actual, base()).apartados, undefined, 'si el Excel lo trae otra vez, deja de estar apartado');
});

/* ---------- ida y vuelta con el Excel: nada se pierde (renuncias, «¿Va?», plazas a mano, temporada cerrada) ---------- */
const deEntrada = (d) => ({ temporada: d.temporada, cerrada: d.cerrada, plazas_manual: d.plazas_manual, normativa_url: d.ajustes.normativa_url, antes_alta: d.ajustes.antes_alta,
  jugadores: d.jugadores.map((j) => [j.codigo, j.nombre, j.apellido1, j.apellido2, j.renuncia_ce, j.plaza_suelta, j.notas]),
  licencias: d.licencias.map((l) => [l.licencia, l.codigo, l.asociacion, l.desde, l.hasta, l.alta]),
  torneos: d.torneos.map((t) => [t.col, t.nombre, t.fecha, t.tipo, t.partidas, t.categoria_forzada, t.resultados.map((f) => M.CAMPOS_FILA.map((k) => f[k]))]) });
ok('del Excel a los datos: renuncias, «¿Va?», plazas a mano y temporada cerrada entran', () => {
  const datos = base({ cerrada: true, plazas_manual: { sp: [9001, 9002], open: [9003] } });
  datos.jugadores[0].renuncia_ce = true; datos.jugadores[1].plaza_suelta = 'va'; datos.jugadores[2].plaza_suelta = 'no_va';
  const x = leer(excel(datos)).datos;
  assert.deepStrictEqual([x.cerrada, x.plazas_manual, x.jugadores.slice(0, 3).map((j) => [j.renuncia_ce, j.plaza_suelta])], [true, { sp: [9001, 9002], open: [9003] }, [[true, null], [false, 'va'], [false, 'no_va']]]);
});
ok('de los datos al Excel y vuelta: sale todo como estaba, también lo añadido en el panel', async () => {
  const bytes = excel(base());
  let d = C.nuevaLicencia(base(), cod(0), { licencia: 9500, desde: 2027, alta: '2027-01-15' });
  d = C.nuevoJugador(d, { nombre: 'Zoe', apellido1: 'Zarco', apellido2: 'Zalto', licencia: NUEVA, desde: 2027, asociacion: 'Otra' }).datos;
  d.cerrada = true; d.plazas_manual = { sp: [9001, 9002, 9003, 9004], open: [9005, 9006] }; d.ajustes.normativa_url = 'https://ejemplo.invalid/normas';
  d.jugadores[0].renuncia_ce = true; d.jugadores[1].plaza_suelta = 'va'; d.jugadores[2].plaza_suelta = 'no_va'; d.jugadores[3].notas = 'Nota inventada';
  d = C.anotar(base(), C.apartar(d, 2, '2027-01-02T10:00:00Z'), 'x', '2027-01-02T10:00:00Z');
  const relleno = await X.rellenar(bytes, d);
  const x = leer(Buffer.from(relleno)).datos;
  assert.deepStrictEqual(deEntrada(x), deEntrada(d));
  assert.deepStrictEqual(C.diferencias(d, C.importarSobre(d, x)).nada, true);
  // y al quitarlos, las casillas quedan vacías
  const sin = C.copia(d); sin.cerrada = false; sin.plazas_manual = { sp: [9002], open: [] }; sin.jugadores[0].renuncia_ce = false; sin.jugadores[1].plaza_suelta = null; sin.jugadores[3].notas = null;
  assert.deepStrictEqual(deEntrada(leer(Buffer.from(await X.rellenar(relleno, sin))).datos), deEntrada(sin));
});

ok('las correcciones de licencia o de nombre del apartado 6 no pisan los datos, y se cuentan', () => {
  const NM = require('../assets/nombres.js'), R = require('../assets/ranking-panel.js');
  let nombres = NM.aplicar(NM.vacio(), [{ op: 'persona', j: cod(0) }]);
  const persona0 = Object.keys(nombres.personas)[0];
  nombres = NM.aplicar(nombres, [{ op: 'lic', cod: persona0, actual: 9999 }, { op: 'nombre', cod: persona0, en: 'rk', de: { n: 'Ada', a: 'Arco', a2: '' }, a: { n: 'Otra', a: 'Arco', a2: '' } }]);
  assert.strictEqual(C.correccionesDelApartado6(nombres), 1);
  const f = R.documento(base(), NM, nombres).ranking.find((x) => x.licencia === '46/ 9001');
  assert.deepStrictEqual([f.nombre, f.codigo], ['Ada', persona0]);
  assert.strictEqual(nombres.personas[persona0].lic.actual, 9999, 'no cambia el archivo de nombres');
});

ok('un torneo apartado no cuenta como perdido; uno quitado, sí', () => {
  const d = base(), a = C.diferencias(d, C.apartar(d, 1, '2027-01-02'));
  assert.deepStrictEqual(a.pierde.torneos, []);
  assert(/1º Torneo.*deja de puntuar/.test(a.cambia.torneos[0]), a.cambia.torneos.join());
  assert.deepStrictEqual(C.diferencias(d, C.quitar(d, 1)).pierde.torneos.length, 1);
});

ok('para enseñarlos, el resumen del torneo no se repite si ya sale su fila', () => {
  const d = base(); d.torneos[0].resultados[2].retirada = 9;
  assert.deepStrictEqual(C.visibles(d).filter((x) => x.nivel === '✖').map((x) => x.fila), [3]);
  assert.strictEqual(C.avisos(d).filter((x) => x.nivel === '✖').length, 2);
  d.torneos[0].fecha = null;
  assert(C.visibles(d).some((x) => /Falta la fecha/.test(x.texto)));
});

(async () => {
  for (const [nombre, fn] of casos) {
    try { await fn(); hechos++; console.log('  ok  ' + nombre); }
    catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 10).join('\n       ')); }
  }
  console.log(`\n${hechos} bien, ${fallos} mal`);
  process.exit(fallos ? 1 : 0);
})();
