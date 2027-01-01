// assets/ranking-panel.js: un torneo en el ranking sin pasar por el Excel. Datos inventados (licencias 90001 a 99999; nombre y apellidos con la misma inicial).
// «Igual que en el Excel»: las filas se meten también en un Excel del ranking de prueba (pruebas/hacer_xlsx_ranking.py), se importan como hace el Excel real y las cuentas tienen que dar lo mismo.
// Uso: node pruebas/probar_ranking_panel.cjs
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const XLSX = require('../assets/xlsx.mini.min.js');
const R = require('../assets/ranking-panel.js'), M = require('../assets/motor_ranking.js'), D = require('../assets/datos_ranking.js'), NM = require('../assets/nombres.js'), RS = require('../assets/resumen.js');

let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 10).join('\n       ')); } };

const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const persona = (i) => { const c = L[i % 26], s = i >= 26 ? 'o' : ''; return { nombre: `${c}da${s}`, apellido1: `${c}rco${s}`, apellido2: `${c}lto${s}` }; };
const completo = (i) => { const p = persona(i); return `${p.nombre} ${p.apellido1}`; };
const N = 52;
const base = () => ({ formato: 'ranking-fvd-datos', version: 1, temporada: '2026-27', cerrada: false, plazas_manual: { sp: [], open: [] },
  ajustes: { antes_alta: true, n_mejores: 7, plazas_ce: 6, web_id: 'ranking-de-prueba', normativa_url: null, contacto: 'Mesa inventada' },
  jugadores: Array.from({ length: N }, (_, i) => ({ codigo: 'J' + String(i + 1).padStart(4, '0'), ...persona(i), renuncia_ce: false, plaza_suelta: null, notas: null })),
  licencias: Array.from({ length: N }, (_, i) => ({ licencia: 90001 + i, codigo: 'J' + String(i + 1).padStart(4, '0'), asociacion: 'Asociación de ejemplo', desde: 2026, hasta: null, alta: null })), torneos: [] });

// Un campeonato publicado por nuestros programas: `n` parejas (jugadores 0-1, 2-3…), clasificadas en ese orden.
function publicado(n, { tipo = 'parejas', conLic = true, id = 'torneo-de-prueba-2026-11-14', nombre = 'Torneo de prueba', fecha = '2026-11-14', partidas = 7, ret = {}, subs = [] } = {}) {
  const solo = tipo === 'individual';
  const participantes = Array.from({ length: n }, (_, k) => {
    const js = solo ? [k] : [2 * k, 2 * k + 1], p = { id: k + 1, corto: '', grupo: 'A', ret: ret[k + 1] != null, ret_desde: ret[k + 1] != null ? ret[k + 1] : null };
    js.forEach((i, q) => { const x = persona(i); Object.assign(p, { [`j${q + 1}_nombre`]: x.nombre, [`j${q + 1}_apellido1`]: x.apellido1 }, conLic ? { [`j${q + 1}_licencia`]: 90001 + i } : {}); });
    return p;
  });
  return { version: '1.2', torneo: { id, nombre, tipo, fecha, estado: 'terminado', n_jornadas: partidas }, participantes, sustituciones: subs,
    clasificacion: participantes.map((p) => ({ grupo: 'A', puesto: p.id, id: p.id })) };
}
const torneoDe = (json, filas, extra) => ({ web_id: json.torneo.id, ...R.porDefecto(json), categoria_forzada: null, filas, ...extra });
const pasar = (datos, json, dec, resp) => {
  const b = R.filasDeJson(json, R.jugadoresDe(datos), dec);
  assert.deepStrictEqual([b.errores, b.pendientes], [[], []]);
  return R.meter(datos, torneoDe(json, R.conRespuestas(b.filas, resp)));
};
const puntosDe = (datos, col) => { const doc = M.calcular(datos).doc, k = doc.torneos.findIndex((t) => t.col === col); return new Map(doc.ranking.map((f) => [f.licencia, f.puntos[k]])); };
const lic = (i) => '46/ ' + (90001 + i);

// El mismo torneo metido en el Excel del ranking y leído de vuelta como en el Excel real.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-'));
function porElExcel(datos) {
  const j = path.join(tmp, 'web.json'), d = path.join(tmp, 'datos.json'), f = path.join(tmp, 'rk.xlsx');
  fs.writeFileSync(j, JSON.stringify(M.calcular(datos).doc)); fs.writeFileSync(d, JSON.stringify(datos));
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), j, f, '--datos', d]);
  return M.calcular(D.importar(XLSX.read(fs.readFileSync(f), { type: 'buffer' }))).doc.ranking;
}
const comparable = (ranking) => ranking.map((f) => [f.licencia, f.puesto, f.total, f.puntos.join(), f.abandonos.join()]);

ok('un campeonato de 20 parejas con licencias: entra en la primera columna, puntúa como categoría 400 y da lo mismo que por el Excel', () => {
  const json = publicado(20), r = pasar(base(), json);
  assert.strictEqual(r.col, 1); assert.strictEqual(r.antes, null);
  const p = puntosDe(r.datos, 1), campeon = p.get(lic(0));
  assert(campeon > p.get(lic(2)), 'el primero puntúa más que el segundo'); assert.strictEqual(p.get(lic(1)), campeon);
  assert.strictEqual(M.calcular(r.datos).doc.torneos[0].categoria, 400);
  assert.deepStrictEqual(comparable(M.calcular(r.datos).doc.ranking), comparable(porElExcel(r.datos)));
});
ok('las filas son las 12 columnas que salen hoy de la Hoja de resumen para el mismo torneo', () => {
  const json = publicado(20, { ret: { 20: 3 } });
  const filas = R.filasDeJson(json, R.jugadoresDe(base())).filas;
  const rs = { grupos: { A: json.participantes.map((p) => ({ puesto: p.id, num: p.id, pareja: `${completo(2 * p.id - 2)} - ${completo(2 * p.id - 1)}`, lic1: p.j1_licencia, lic2: p.j2_licencia, ret: p.ret ? p.ret_desde : null, caso: p.ret ? 10 : null })), B: [] }, sust: [] };
  const hoy = RS.bloque(rs).filas;
  const mio = R.conRespuestas(filas, { 19: { caso: '10' } });
  const como = (f) => [0, 1, 2, 4, 6, 11].map((i) => (f[i] == null ? '' : String(f[i])));
  assert.deepStrictEqual(mio.map(como), hoy.map(como));
});
ok('sin licencias en el JSON se busca a cada uno por su nombre; quien no está queda pendiente y «NO» no puntúa', () => {
  const datos = base(), json = publicado(20, { conLic: false });
  assert.deepStrictEqual(R.filasDeJson(json, R.jugadoresDe(datos)).filas.map((f) => [f[2], f[4]]).slice(0, 2), [[90001, 90002], [90003, 90004]]);
  json.participantes[0].j1_nombre = 'Zzz';
  const b = R.filasDeJson(json, R.jugadoresDe(datos));
  assert.deepStrictEqual([b.filas.length, b.pendientes.map((p) => p.clave)], [0, ['A:1:1']]);
  const r = pasar(datos, json, { 'A:1:1': 'NO' });
  assert.strictEqual(puntosDe(r.datos, 1).get(lic(0)) || 0, 0);
});
ok('retirada: se pregunta el caso; según el que se elija puntúan como en el Excel', () => {
  const json = publicado(20, { ret: { 1: 4 } }), filas = R.filasDeJson(json, R.jugadoresDe(base())).filas;
  const inc = R.incidencias(filas);
  assert.deepStrictEqual(inc.map((x) => [x.i, x.tipo, x.opciones.map((o) => o[0])]), [[0, 'ret', ['10', '9', '9J1', '9J2']]]);
  assert(!R.completa(inc[0], undefined, 7) && !R.completa(inc[0], { caso: 'E' }, 7) && R.completa(inc[0], { caso: '9J1' }, 7));
  const puntos = {};
  for (const caso of ['10', '9', '9J1']) {
    const r = pasar(base(), json, {}, { 0: { caso } });
    puntos[caso] = [puntosDe(r.datos, 1).get(lic(0)) || 0, puntosDe(r.datos, 1).get(lic(1)) || 0];
    assert.deepStrictEqual(comparable(M.calcular(r.datos).doc.ranking), comparable(porElExcel(r.datos)), caso);
  }
  assert(puntos['10'][0] > 0 && puntos['10'][0] === puntos['10'][1]); assert.deepStrictEqual(puntos['9'], [0, 0]); assert(puntos['9J1'][0] === 0 && puntos['9J1'][1] > puntos['10'][1]);
});
ok('sustitución: sabe a quién sustituye y las partidas, se pregunta el caso y el sustituto cobra su parte', () => {
  const quien = persona(45);
  const json = publicado(20, { subs: [{ id: 1, desde: 4, sale_nombre: persona(1).nombre, sale_apellido1: persona(1).apellido1, entra_nombre: quien.nombre, entra_apellido1: quien.apellido1 }] });
  const filas = R.filasDeJson(json, R.jugadoresDe(base())).filas, inc = R.incidencias(filas);
  assert.deepStrictEqual(inc.map((x) => [x.i, x.tipo, x.quien, x.partidas]), [[0, 'sust', 2, 4]]);
  assert(R.completa(inc[0], { caso: '10' }, 7));
  const r = pasar(base(), json, {}, { 0: { caso: '10' } }), p = puntosDe(r.datos, 1);
  assert(p.get(lic(45)) > 0 && p.get(lic(1)) > 0 && p.get(lic(45)) > p.get(lic(1)), 'jugó 4 de 7');
  assert.deepStrictEqual(comparable(M.calcular(r.datos).doc.ranking), comparable(porElExcel(r.datos)));
});
ok('retirada y sustitución en la misma pareja: la sustitución va en una fila aparte y se preguntan las dos', () => {
  const quien = persona(45);
  const json = publicado(20, { ret: { 1: 6 }, subs: [{ id: 1, desde: 3, sale_nombre: 'Otro', sale_apellido1: 'Nombre', entra_nombre: quien.nombre, entra_apellido1: quien.apellido1 }] });
  const filas = R.filasDeJson(json, R.jugadoresDe(base())).filas, inc = R.incidencias(filas);
  assert.deepStrictEqual(inc.map((x) => [x.i, x.tipo]), [[0, 'ret'], [1, 'sust']]);
  assert(!R.completa(inc[1], { caso: '10' }, 7), 'no se sabe a quién sustituye'); assert(R.completa(inc[1], { caso: '10', quien: 1 }, 7));
});
ok('un sustituto que no está en la lista queda pendiente', () => {
  const json = publicado(20, { subs: [{ id: 2, desde: 4, sale_nombre: persona(2).nombre, sale_apellido1: persona(2).apellido1, entra_nombre: 'Zzz', entra_apellido1: 'Zzz' }] });
  const b = R.filasDeJson(json, R.jugadoresDe(base()));
  assert.deepStrictEqual([b.filas.length, b.pendientes.map((p) => [p.clave, p.quien])], [0, [['s:0', 'sustituto']]]);
  assert.strictEqual(R.filasDeJson(json, R.jugadoresDe(base()), { 's:0': 'NO' }).filas[1][7], 'NO');
});
ok('un torneo apartado que se vuelve a sumar deja de estar apartado: no puede contar dos veces', () => {
  const C = require('../assets/ranking-cambios.js');
  const dentro = pasar(base(), publicado(20), {}, {}).datos;
  dentro.torneos[0].fecha_licencias = '2026-11-01';
  const aparte = C.apartar(dentro, 1, '2027-01-01');
  const otra = pasar(aparte, publicado(20), {}, {}).datos;
  assert.deepStrictEqual([otra.torneos.length, otra.apartados, otra.torneos[0].fecha_licencias], [1, undefined, '2026-11-01']);
  assert.strictEqual(aparte.apartados.length, 1, 'no cambia lo que recibe');
});
ok('un campeonato individual: una licencia por fila', () => {
  const b = R.filasDeJson(publicado(20, { tipo: 'individual' }), R.jugadoresDe(base()));
  assert.deepStrictEqual(b.filas[1], ['A', 2, 90002, completo(1), null, null, null, null, null, null, null, null]);
  assert(!b.avisos.some((a) => /sin licencia/.test(a)));
});
ok('qué se propone: parejas y Súper Prestigio puntúan, individual no, «Open» es de Federación', () => {
  assert.deepStrictEqual([R.porDefecto(publicado(2)).puntua, R.porDefecto(publicado(2, { tipo: 'sp' })).puntua, R.porDefecto(publicado(2, { tipo: 'individual' })).puntua], [true, true, false]);
  assert.deepStrictEqual([R.porDefecto(publicado(2)).tipo, R.porDefecto(publicado(2, { tipo: 'sp' })).tipo, R.porDefecto(publicado(2, { nombre: 'Open de ejemplo' })).tipo], ['asociacion', 'sp', 'federacion']);
});
ok('el mismo torneo otra vez lo sustituye (por identificador y, si no lo tenía, por nombre y fecha) y no lo duplica', () => {
  const uno = pasar(base(), publicado(20)).datos;
  const otra = pasar(uno, publicado(22));
  assert.strictEqual(otra.antes.col, 1); assert.deepStrictEqual(otra.datos.torneos.map((t) => [t.col, t.resultados.length]), [[1, 22]]);
  const delExcel = { ...uno, torneos: [{ ...uno.torneos[0], web_id: null, nombre: 'PRUEBA', fecha_licencias: '2026-11-01' }] };
  const r = pasar(delExcel, publicado(20));
  assert.strictEqual(r.antes.nombre, 'PRUEBA'); assert.deepStrictEqual([r.datos.torneos.length, r.datos.torneos[0].fecha_licencias, r.datos.torneos[0].web_id], [1, '2026-11-01', 'torneo-de-prueba-2026-11-14']);
  const distinto = pasar(uno, publicado(20, { id: 'otro-torneo-2026-11-14' }));
  assert.deepStrictEqual(distinto.datos.torneos.map((t) => t.col), [1, 2], 'otro identificador es otro torneo, aunque coincidan nombre y fecha');
});
ok('por nombre y fecha, dos ediciones distintas («8º» y «9º») no son el mismo torneo', () => {
  const datos = pasar(base(), publicado(20, { nombre: '8º Torneo de prueba' })).datos;
  datos.torneos[0].web_id = null;
  assert.strictEqual(R.buscarTorneo(datos, { web_id: 'x', nombre: '9º Torneo de prueba', fecha: '2026-11-14' }), null);
  assert.strictEqual(R.buscarTorneo(datos, { web_id: 'x', nombre: '8º Campeonato de prueba ciudad', fecha: '2026-11-14' }).col, 1);
  assert.strictEqual(R.buscarTorneo(datos, { web_id: 'x', nombre: 'Torneo de prueba', fecha: '2026-11-14' }).col, 1);
});
ok('lo que impide sumarlo sale en frases; un torneo de menos de 20 parejas no puntúa', () => {
  const datos = base(), r = pasar(datos, publicado(10));
  assert(R.avisos(datos, r.datos, r.col).errores.some((t) => /20 parejas/.test(t)));
  const bien = pasar(datos, publicado(20));
  assert.deepStrictEqual(R.avisos(datos, bien.datos, bien.col).errores, []);
  const vieja = { ...datos, licencias: datos.licencias.map((l, i) => (i === 2 ? { ...l, desde: 2020, hasta: 2021 } : l)) };
  const m = pasar(vieja, publicado(20));
  assert.deepStrictEqual(R.avisos(vieja, m.datos, m.col).errores.filter((t) => /Puesto/.test(t)), ['Puesto 2, grupo A: Licencia que no está en vigor en la fecha del torneo']);
  assert(R.avisos(datos, { ...bien.datos, ajustes: { ...bien.datos.ajustes, web_id: null } }, bien.col).errores.some((t) => /identificador/.test(t)));
});
ok('qué cambia: los puntos que da, quién entra y quién baja', () => {
  const uno = pasar(base(), publicado(20)).datos;
  const giro = publicado(20, { id: 'segundo-torneo-2026-12-14', nombre: 'Segundo', fecha: '2026-12-14' });
  giro.clasificacion.forEach((c) => { c.puesto = 21 - c.puesto; });
  const r = pasar(uno, giro);
  const c = R.cambios(R.documento(uno, NM), R.documento(r.datos, NM), r.col);
  assert.strictEqual(c.categoria, 400);
  assert.strictEqual(c.puntos[0].nombre, completo(38));
  assert(c.puestos.some((x) => x.antes !== null && x.despues > x.antes) && c.puestos.some((x) => x.antes !== null && x.despues < x.antes));
  const n = R.cambios(R.documento(base(), NM), R.documento(uno, NM), 1);
  assert(n.puestos.every((x) => x.antes === null)); assert.deepStrictEqual(n.salen, []);
});
ok('el ranking publicado lleva los códigos y las otras formas del archivo de nombres, como el del Excel', () => {
  const uno = pasar(base(), publicado(20)).datos;
  const nombres = NM.aplicar(NM.vacio(), [{ op: 'forma', cod: 'J0001', t: 'Adita Arco', n: 'Adita', a: 'Arco', c: 'Otro torneo', f: '2026-10-01' }, ...NM.opsRanking(M.calcular(uno).doc, R.jugadoresDe(uno))]);
  const doc = R.documento(uno, NM, nombres), f = doc.ranking.find((x) => x.licencia === lic(0));
  assert.strictEqual(doc.version, '1.6'); assert(f.codigo); assert.strictEqual(f.apellido2, 'Alto'); assert(JSON.stringify(f.otros_nombres).includes('Adita Arco'));
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${hechos} bien, ${fallos} mal`);
process.exit(fallos ? 1 : 0);
