// assets/reparto.js sin red ni navegador: de lo publicado (actual.json, personas.json, K_env) saca quién necesita código, genera los códigos, los manda al intermediario de 200 en 200 y los puede volver a mandar iguales.
// Todo inventado: ningún nombre, licencia ni código reales. Uso: node pruebas/probar_reparto.cjs
const assert = require('assert');
const crypto = require('crypto');
const E = require('../assets/envios.js'), C = require('../assets/codigos.js'), P = require('../assets/persona.js');
globalThis.Envios = E; globalThis.Codigos = C; globalThis.Persona = P;
const R = require('../assets/reparto.js');
let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 7).join('\n       ')); } };

const T = 'sp-de-ejemplo-2026-27', kEnv = crypto.randomBytes(32);
const sellosA = async () => { const k = await C.claveSellos(new Uint8Array(kEnv)); return (p) => C.sello(k, T, p); };
const personas = Array.from({ length: 12 }, () => P.nuevo());
const part = (id, a, b) => ({ id, corto: `Pareja-${id}`, j1_nombre: a, j1_apellido1: 'Inventado', ...(b ? { j2_nombre: b, j2_apellido1: 'Imaginario', j2_apellido2: 'Segundo' } : {}), grupo: 'A' });
const actual = { torneo: { id: T, nombre: 'SÚPER PRESTIGIO DE EJEMPLO', tipo: 'sp' }, participantes: [part(1, 'Ana', 'Berta'), part(2, 'Carla', 'Dora'), part(3, 'Eva', 'Fina'), part(4, 'Gema', 'Hilda'), part(5, 'Irene', null)] };
const NUEVO = P.nuevo(), VIEJO = P.nuevo();
const datosPersonas = (extra = {}) => P.conAlias(P.conTorneo(P.vacio(), T, { 1: [personas[0], personas[1]], 2: [personas[2], null], 3: [VIEJO, personas[4]], 4: [null, null], 5: [personas[5]] }), { [VIEJO]: NUEVO });
const falso = (opciones = {}) => {
  const x = { llamadas: [], registro: new Map(), fallarEn: null, repetido: 0, ...opciones };
  x.subirCodigos = async (items) => {
    x.llamadas.push(JSON.parse(JSON.stringify(items)));
    if (x.fallarEn === x.llamadas.length) { const e = new Error('sin conexión'); e.estado = 0; e.error = 'sin_conexion'; throw e; }
    if (x.repetido > 0) { x.repetido--; const e = new Error('repetido'); e.estado = 409; e.error = 'codigo_repetido'; throw e; }
    if (x.sello409) { const e = new Error('sello'); e.estado = 409; e.error = 'sello_con_codigo'; throw e; }
    let nuevos = 0, ya = 0;
    for (const it of items) { if (x.registro.get(it.codigo) === it.sello) ya++; else { x.registro.set(it.codigo, it.sello); nuevos++; } }
    return { registrados: nuevos, ya_estaban: ya };
  };
  return x;
};

(async () => {
  console.log('Quién necesita código');
  const selloDe = await sellosA();
  await ok('los sellos salen del código de persona YA RESUELTO (un alias no cambia a quién se le da qué) y de K_env; sin código de persona, «sin identificar»', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] });
    assert.strictEqual(m.nombre, 'SÚPER PRESTIGIO DE EJEMPLO');
    const p3 = m.parejas.find((p) => p.id === '3');
    assert.strictEqual(p3.jugadores[0].persona, NUEVO, 'el código viejo se resuelve por su alias'); assert.strictEqual(p3.jugadores[0].sello, await selloDe(NUEVO)); assert.notStrictEqual(p3.jugadores[0].sello, await selloDe(VIEJO));
    assert.strictEqual(m.parejas[0].jugadores[0].sello, await selloDe(personas[0]));
    assert.deepStrictEqual(m.sinIdentificar.map((x) => [x.pareja, x.puesto]).sort(), [['2', 2], ['4', 1], ['4', 2]], 'Dora y los dos de la pareja 4 no tienen código de persona');
    assert.strictEqual(m.parejas.find((p) => p.id === '5').jugadores.length, 1, 'un jugador solo');
    assert.strictEqual(m.parejas.find((p) => p.id === '1').jugadores[1].nombre, 'Berta Imaginario Segundo');
    assert(m.parejas.every((p) => p.id && p.corto) && m.jugadores.length === 9);
  });
  await ok('B9: dos jugadores con el mismo sello van a «sin identificar» con su aviso y no se les genera código (ni a uno ni a otro)', async () => {
    const pers = P.conTorneo(P.vacio(), T, { 1: [personas[0], personas[1]], 2: [personas[0], personas[2]], 3: [personas[3], personas[3]], 4: [null, null], 5: [personas[5]] });
    const m = await R.preparar({ t: T, actual, personas: pers, kEnv, activos: [] });
    const j = (p, k) => m.parejas.find((x) => x.id === p).jugadores[k - 1];
    for (const x of [j('1', 1), j('2', 1), j('3', 1), j('3', 2)]) assert.deepStrictEqual([x.sello, x.persona, x.repetido, x.activo], [null, null, true, false], `pareja ${x.pareja}, jugador ${x.puesto}`);
    for (const x of [j('1', 2), j('2', 2), j('5', 1)]) assert(x.sello && !x.repetido, 'los demás siguen igual');
    assert.deepStrictEqual(m.repetidos.map((g) => g.map((x) => `${x.pareja}.${x.puesto}`)), [['1.1', '2.1'], ['3.1', '3.2']], 'cada grupo de jugadores que comparten código');
    assert.deepStrictEqual(m.faltan.map((x) => `${x.pareja}.${x.puesto}`).sort(), ['1.2', '2.2', '5.1']);
    const sin = m.sinIdentificar.map((x) => `${x.pareja}.${x.puesto}`).sort(); for (const k of ['1.1', '2.1', '3.1', '3.2', '4.1', '4.2']) assert(sin.includes(k), k + ' en sinIdentificar: ' + sin);
    assert.strictEqual(R.crear(m.faltan).length, 3, 'solo se genera código a quien tiene sello propio'); assert.strictEqual(R.crear(m.jugadores).length, 3, 'ni aunque se pidan todos');
    assert.deepStrictEqual(m.alcances.parejas['3'], [], 'esa pareja no tiene a nadie que pueda enviar');
    const sano = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] }); assert.deepStrictEqual(sano.repetidos, []); assert(sano.jugadores.every((x) => !x.repetido));
  });
  await ok('cada jugador sale «con código» o «sin código» según los sellos activos del intermediario; los activos que ya no son de nadie se cuentan aparte y no se tocan', async () => {
    const huerfano = 'H'.repeat(22);
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [{ sello: await selloDe(personas[0]), creado: 1 }, { sello: await selloDe(NUEVO), creado: 2 }, { sello: huerfano, creado: 3 }] });
    assert.deepStrictEqual(m.jugadores.filter((j) => j.activo).map((j) => j.persona).sort(), [personas[0], NUEVO].sort());
    assert.deepStrictEqual(m.faltan.map((j) => j.persona).sort(), [personas[1], personas[2], personas[4], personas[5]].sort());
    assert.deepStrictEqual(m.huerfanos, [huerfano]);
  });
  await ok('sin personas.json (o sin la entrada del campeonato) nadie se puede identificar y nada se genera', async () => {
    const m = await R.preparar({ t: T, actual, personas: P.vacio(), kEnv, activos: [] });
    assert.strictEqual(m.faltan.length, 0); assert.strictEqual(m.sinIdentificar.length, 9);
  });
  await ok('el alcance de una mesa, una pareja, un jugador y todo el campeonato sale de la lista de mesas de la jornada', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [], mesas: [{ grupo: 'A', mesa: '1', izq: [1], dcha: [2] }, { grupo: 'A', mesa: '2', izq: [3], dcha: [5] }] });
    assert.strictEqual(m.alcances.campeonato.length, 6);
    assert.deepStrictEqual(m.alcances.mesas['A|1'].length, 3); assert.deepStrictEqual(m.alcances.parejas['1'].length, 2); assert.strictEqual(m.alcances.jugadores[personas[0]], await selloDe(personas[0]));
  });

  console.log('Los códigos');
  await ok('un código por jugador, distintos entre sí, válidos para el intermediario y con el indicador de regenerar solo cuando toca', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] });
    const a = R.crear(m.jugadores.filter((j) => j.sello), { regenerar: false }), b = R.crear(m.jugadores.filter((j) => j.sello), { regenerar: true });
    assert.strictEqual(a.length, 6); assert.strictEqual(new Set(a.map((x) => x.codigo)).size, 6);
    for (const x of a) { assert(C.esCodigo(x.codigo) && /^[A-Za-z0-9_-]{22}$/.test(x.sello) && !('regenerar' in x && x.regenerar), 'sin regenerar'); assert(x.jugador && x.jugador.nombre && x.jugador.pareja); }
    for (const x of b) assert.strictEqual(x.regenerar, true);
    assert.notDeepStrictEqual(a.map((x) => x.codigo), b.map((x) => x.codigo));
  });
  await ok('se manda de 200 en 200, con los mismos códigos, y al final todos quedan registrados', async () => {
    const x = falso(), lote450 = C.lote(450), items = Array.from({ length: 450 }, (_, i) => ({ codigo: lote450[i], sello: crypto.randomBytes(16).toString('base64url') }));
    const r = await R.enviar(x, items);
    assert.deepStrictEqual(x.llamadas.map((l) => l.length), [200, 200, 50]); assert.strictEqual(r.error, null); assert.strictEqual(r.enviados, 450); assert(items.every((i) => i.registrado === true));
    assert.deepStrictEqual(x.llamadas.flat().map((i) => i.codigo), items.map((i) => i.codigo));
    assert(x.llamadas.flat().every((i) => Object.keys(i).sort().join() === 'codigo,sello' || Object.keys(i).sort().join() === 'codigo,regenerar,sello'), 'al intermediario solo van codigo, sello y regenerar');
  });
  await ok('si se corta a la mitad, dice cuántos entraron y se puede repetir con los MISMOS códigos: nada se duplica', async () => {
    const x = falso({ fallarEn: 2 }), lote450 = C.lote(450), items = Array.from({ length: 450 }, (_, i) => ({ codigo: lote450[i], sello: crypto.randomBytes(16).toString('base64url') }));
    const antes = items.map((i) => i.codigo);
    let r = await R.enviar(x, items);
    assert.strictEqual(r.enviados, 200); assert(r.error && r.error.estado === 0); assert.strictEqual(items.filter((i) => i.registrado).length, 200);
    x.fallarEn = null; r = await R.enviar(x, items);
    assert.strictEqual(r.error, null); assert.strictEqual(r.enviados, 250, 'solo faltaban 250'); assert.deepStrictEqual(items.map((i) => i.codigo), antes, 'los códigos no cambian');
    assert.strictEqual(x.registro.size, 450);
    // repetir todo otra vez: el intermediario dice «ya estaban» y no cambia nada
    for (const i of items) i.registrado = false; r = await R.enviar(x, items); assert.strictEqual(r.error, null); assert.strictEqual(x.registro.size, 450);
  });
  await ok('«código repetido» (uno ya usado por otra persona): se sacan otros para ese trozo y se reintenta; el resto no cambia', async () => {
    const x = falso({ repetido: 2 }), lote5 = C.lote(5), items = Array.from({ length: 5 }, (_, i) => ({ codigo: lote5[i], sello: crypto.randomBytes(16).toString('base64url') }));
    const antes = items.map((i) => i.codigo);
    const r = await R.enviar(x, items);
    assert.strictEqual(r.error, null); assert.strictEqual(x.llamadas.length, 3); assert.notDeepStrictEqual(items.map((i) => i.codigo), antes);
    assert.strictEqual(new Set(items.map((i) => i.codigo)).size, 5); assert(items.every((i) => C.esCodigo(i.codigo) && x.registro.get(i.codigo) === i.sello));
    const y = falso({ repetido: 99 }), otros = items.map((i) => ({ ...i, registrado: false }));
    const s = await R.enviar(y, otros); assert(s.error && s.error.error === 'codigo_repetido'); assert(y.llamadas.length <= 6, 'no insiste sin fin');
  });
  await ok('«ese sello ya tiene código» para el envío y lo dice (alguien se adelantó): nada queda marcado como registrado', async () => {
    const x = falso({ sello409: true }), items = [{ codigo: C.lote(1)[0], sello: 'a'.repeat(22) }];
    const r = await R.enviar(x, items); assert(r.error && r.error.error === 'sello_con_codigo'); assert.strictEqual(items[0].registrado, undefined);
  });
  await ok('vaciar deja la lista sin ningún código (ni en la memoria del propio objeto)', async () => {
    const items = [{ codigo: 'AB1231', sello: 'a'.repeat(22), jugador: { nombre: 'Ana' }, registrado: true }, { codigo: 'CD4561', sello: 'b'.repeat(22) }];
    const ref = items.slice();
    R.vaciar(items);
    assert.strictEqual(items.length, 0); for (const i of ref) assert(!JSON.stringify(i).match(/[A-Z]{2}\d{4}/) && i.codigo === undefined);
  });
  await ok('el texto para copiar: campeonato en la cabecera, una línea por jugador con su pareja, su nombre y su código', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] });
    const items = R.crear(m.jugadores.filter((j) => j.sello), { regenerar: false });
    const txt = R.textoParaCopiar(m, items);
    assert(txt.startsWith('SÚPER PRESTIGIO DE EJEMPLO\n'), txt.slice(0, 40)); assert(/Pareja 1 · Pareja-1/.test(txt) && /Ana Inventado: [A-Z]{2}\d{4}/.test(txt));
    for (const i of items) assert(txt.includes(i.codigo));
    assert.strictEqual(txt.split('\n').filter((l) => /[A-Z]{2}\d{4}$/.test(l)).length, 6);
  });

  console.log(`\n${hechos} bien, ${fallos} mal.`);
  process.exit(fallos ? 1 : 0);
})();
