// assets/revision.js sin navegador: qué hay que hacer con cada mesa de una jornada (leer lo que dicen los envíos, aceptar, descartar, escribir el resultado a mano) y el bloque para pegar en la hoja P.k del Excel.
// Todo inventado: sellos al azar, resultados inventados. No se llama a ninguna red: el intermediario es un doble que apunta lo que le piden.
const assert = require('assert');
const crypto = require('crypto');
const E = require('../assets/envios.js');
const R = require('../assets/revision.js');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

(async () => {
  const T = 'sp-prueba-abcd', J = 3;
  const k = await E.claves(new Uint8Array(crypto.randomBytes(32)));
  const sello = () => crypto.randomBytes(16).toString('base64url');
  const [a1, a2, b1, b2, c1, c2, d1, d2] = Array.from({ length: 8 }, sello);
  const sellosDe = { 1: [a1, a2], 2: [b1, b2], 3: [c1, c2], 4: [d1, d2] };
  const mesas = [{ grupo: 'A', mesa: '1', numero: 1, izq: ['1'], dcha: ['2'], pendiente: true }, { grupo: 'A', mesa: '2', numero: 2, izq: ['3'], dcha: ['4'], pendiente: true }];
  const X = 'J|2-1|640-590', Y = 'J|2-0|600-410', NO = E.NO_JUGADA;
  async function env(s, lado, res, o = {}) {
    const { grupo = 'A', mesa = '1', estado = 'revision', motivo = null, version = 1 } = o;
    return { grupo, mesa, lado, sello: s, version, estado, motivo, hora: 1, sobre: await E.sobre(k, T, J, grupo, mesa, s, res), marca: await E.marca(k, T, J, grupo, mesa, res) };
  }
  const leer = (envios) => R.leer({ k, t: T, j: J, mesas, sellosDe, envios });
  const fila = (filas, g, m) => filas.find((f) => f.mesa.grupo === g && f.mesa.mesa === m);
  const doble = () => { const llamadas = []; return { llamadas, estado: async (j, e) => { llamadas.push({ j, ...e }); return { ok: true }; } }; };

  // ---- leer: el estado de cada mesa ----
  {
    const envios = [await env(a1, 'i', X), await env(b1, 'd', X), await env(c1, 'i', X, { mesa: '2' }), await env(d1, 'd', Y, { mesa: '2' })];
    const { filas } = await leer(envios);
    assert.deepStrictEqual(filas.map((f) => [f.mesa.mesa, f.estado]), [['1', 'coinciden'], ['2', 'incoherente']]);
    assert.strictEqual(fila(filas, 'A', '1').resultado, X); assert.strictEqual(fila(filas, 'A', '2').resultado, null);
    assert.deepStrictEqual(fila(filas, 'A', '2').juicio.casos, ['parejas_no_coinciden']);
    assert(filas.every((f) => f.j === J), 'cada fila lleva la jornada de la que se leyó');
    const vacio = (await leer([])).filas; assert(vacio.every((f) => f.estado === 'sin_envios'));
    const solo = (await leer([await env(a1, 'i', X)])).filas[0]; assert.strictEqual(solo.estado, 'incoherente'); assert.strictEqual(solo.juicio.veredicto, 'solo_una_pareja');
    const ilegible = (await leer([await env(a1, 'i', X, { mesa: '1' }), { ...(await env(b1, 'd', X)), sobre: { v: 1, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } }])).filas[0];
    assert.strictEqual(ilegible.estado, 'incoherente'); assert.strictEqual(ilegible.juicio.veredicto, 'envio_ilegible');
  }
  bien('leer: sin envíos, coinciden, incoherente (parejas que no coinciden, solo una pareja, un envío ilegible) y el resultado solo cuando coinciden o está aceptado');
  {
    // aceptadas: el resultado sale del sobre (nunca del servidor); una mesa con uno aceptado y otro que sigue pendiente está «a medias»
    const ok1 = (await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', X, { estado: 'aceptado' })])).filas[0];
    assert.strictEqual(ok1.estado, 'aceptada'); assert.strictEqual(ok1.resultado, X);
    const solo = (await leer([await env(a1, 'i', X, { estado: 'aceptado' })])).filas[0]; assert.strictEqual(solo.estado, 'aceptada', 'aceptado uno y descartados los demás: está resuelta');
    const medias = (await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', Y)])).filas[0];
    assert.strictEqual(medias.estado, 'a_medias'); assert.strictEqual(medias.resultado, X);
    const mitad = (await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', X, { estado: 'provisional' })])).filas[0]; assert.strictEqual(mitad.estado, 'a_medias');
    const distintos = (await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', Y, { estado: 'aceptado' })])).filas[0]; assert.strictEqual(distintos.estado, 'incoherente'); assert.strictEqual(distintos.resultado, null);
    const mentira = await env(a1, 'i', X, { estado: 'aceptado' }); mentira.marca = await E.marca(k, T, J, 'A', '1', Y);
    assert.strictEqual((await leer([mentira])).filas[0].estado, 'incoherente', 'un «aceptado» cuya marca no es de su sobre no vale como resultado');
  }
  bien('leer: «aceptado» solo cuenta si el sobre abre y la marca cuadra; con uno aceptado y otro sin resolver, la mesa queda «a medias»; dos aceptados distintos son una incoherencia');
  {
    const descartada = (await leer([await env(a1, 'i', X, { estado: 'descartado', motivo: 'Lo ha corregido la mesa de control' })])).filas[0];
    assert.strictEqual(descartada.estado, 'sin_envios', 'lo que descartó la mesa de control no cuenta');
  }
  bien('leer: lo que descartó la mesa de control no cuenta');

  // ---- acciones ----
  {
    const envios = [await env(a1, 'i', X), await env(a2, 'i', X), await env(b1, 'd', X)];
    const f = fila((await leer(envios)).filas, 'A', '1');
    const p = R.planAceptarTodos(f);
    assert.deepStrictEqual(p.pasos.map((x) => [x.sello, x.estado]), [[a1, 'aceptado'], [a2, 'aceptado'], [b1, 'aceptado']]); assert(p.pasos.every((x) => x.motivo === undefined));
    const inco = fila((await leer([await env(a1, 'i', X), await env(b1, 'd', Y), await env(b2, 'd', Y)])).filas, 'A', '1');
    assert.throws(() => R.planAceptarTodos(inco), /coinciden/, 'solo se aceptan en bloque las mesas que coinciden');
    const uno = R.planAceptarUno(inco, b1);
    assert.deepStrictEqual(uno.pasos.map((x) => [x.sello, x.estado]), [[b1, 'aceptado'], [a1, 'descartado'], [b2, 'descartado']], 'primero se acepta el elegido y después se descartan los demás');
    assert(uno.pasos.slice(1).every((x) => typeof x.motivo === 'string' && x.motivo.length > 0 && x.motivo.length <= 120));
    assert.throws(() => R.planAceptarUno(inco, 'sello_que_no_esta'), /envío/);
    const ilegible = fila((await leer([await env(a1, 'i', X), { ...(await env(b1, 'd', X)), sobre: { v: 1, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } }])).filas, 'A', '1');
    assert.throws(() => R.planAceptarUno(ilegible, b1), /no se puede leer/, 'un envío que no se lee no se acepta');
    const d = R.planDescartar(inco, b2); assert.deepStrictEqual(d.pasos.map((x) => [x.sello, x.estado]), [[b2, 'descartado']]); assert(d.pasos[0].motivo.length <= 120);
    assert.strictEqual(d.pasos[0].motivo, 'Descartado por la mesa de control'); const sup = R.planDescartar(inco, b2, true); assert.deepStrictEqual(sup.pasos.map((x) => [x.sello, x.estado, x.motivo]), [[b2, 'descartado', 'suplantado']], 'suplantado: el motivo exacto que deja reenviar'); assert(/suplantado/.test(sup.titulo));
    const mio = R.planEscribirMio(inco, 'J|2-0|600-410'); assert.deepStrictEqual(mio.pasos.map((x) => [x.sello, x.estado]), [[a1, 'descartado'], [b1, 'descartado'], [b2, 'descartado']]);
    assert(mio.pasos.every((x) => x.motivo === 'Lo ha corregido la mesa de control')); assert.strictEqual(mio.resultado, 'J|2-0|600-410');
    assert.throws(() => R.planEscribirMio(inco, 'J|2-0|9000-410'), /resultado/, 'el resultado a mano se valida como el del jugador');
    const medias = fila((await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', X), await env(b2, 'd', Y)])).filas, 'A', '1');
    const t = R.planTerminar(medias); assert.deepStrictEqual(t.pasos.map((x) => [x.sello, x.estado]), [[b1, 'aceptado'], [b2, 'descartado']], 'terminar: acepta lo que coincide con lo aceptado y descarta lo que no');
  }
  {
    // M1 y M2: cada plan lleva la jornada de la que se leyó y el resultado que vio la mesa de control
    const inco = fila((await leer([await env(a1, 'i', X), await env(b1, 'd', Y), await env(b2, 'd', Y)])).filas, 'A', '1');
    const juntas = fila((await leer([await env(a1, 'i', X), await env(b1, 'd', X)])).filas, 'A', '1');
    const medias = fila((await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', X), await env(b2, 'd', Y)])).filas, 'A', '1');
    for (const p of [R.planAceptarTodos(juntas), R.planAceptarUno(inco, b1), R.planDescartar(inco, b1), R.planEscribirMio(inco, Y), R.planTerminar(medias)]) assert.strictEqual(p.j, J, 'el plan guarda su jornada: ' + p.titulo);
    assert.deepStrictEqual(R.planAceptarTodos(juntas).visto, { grupo: 'A', mesa: '1', resultado: X });
    assert.deepStrictEqual(R.planAceptarUno(inco, a1).visto, { grupo: 'A', mesa: '1', resultado: X }, 'aceptar uno: el resultado de ESE envío');
    assert.deepStrictEqual(R.planAceptarUno(inco, b1).visto, { grupo: 'A', mesa: '1', resultado: Y });
    assert.deepStrictEqual(R.planTerminar(medias).visto, { grupo: 'A', mesa: '1', resultado: X });
    assert.strictEqual(R.planDescartar(inco, b1).visto, null); assert.strictEqual(R.planEscribirMio(inco, Y).visto, null);
  }
  bien('planes: cada uno guarda la jornada de la que se leyó y el resultado que vio la mesa de control (los que aceptan algo)');
  bien('acciones: aceptar en bloque (solo si coinciden), aceptar uno (primero ese, luego descartar los demás con su motivo), descartar uno, escribir el mío (descarta todos con «Lo ha corregido la mesa de control») y terminar una mesa a medias');

  // ---- ejecutar: cada paso, una vez; si se corta se ve y se puede repetir ----
  {
    const f = fila((await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(a2, 'i', X), await env(b1, 'd', X), await env(b2, 'd', Y)])).filas, 'A', '1');
    const p = R.planAceptarUno(f, b1);
    assert.deepStrictEqual(p.pasos.map((x) => [x.sello, x.estado, !!x.hecho]), [[b1, 'aceptado', false], [a1, 'descartado', false], [a2, 'descartado', false], [b2, 'descartado', false]]);
    const c = doble(); let n = 0; const roto = { estado: async (j, e) => { if (++n === 3) throw Object.assign(new Error('503'), { estado: 503 }); return c.estado(j, e); } };
    const r1 = await R.ejecutar(roto, p);
    assert.strictEqual(r1.error.estado, 503); assert.strictEqual(r1.hechos, 2); assert.strictEqual(c.llamadas.length, 2);
    const r2 = await R.ejecutar(c, p);
    assert.strictEqual(r2.error, null); assert.strictEqual(r2.hechos, 4); assert.strictEqual(c.llamadas.length, 4, 'al repetir no se vuelve a hacer lo que ya estaba hecho');
    assert.deepStrictEqual(c.llamadas.map((x) => [x.sello, x.estado]), [[b1, 'aceptado'], [a1, 'descartado'], [a2, 'descartado'], [b2, 'descartado']]);
    assert(c.llamadas.every((x) => x.j === J && x.grupo === 'A' && x.mesa === '1'));
    const c2 = doble(); const ya = R.planAceptarUno(fila((await leer([await env(a1, 'i', X, { estado: 'aceptado' })])).filas, 'A', '1'), a1);
    assert.deepStrictEqual(ya.pasos.map((x) => [x.estado, x.ya]), [['aceptado', true]]);
    assert.deepStrictEqual((await R.ejecutar(c2, ya)), { hechos: 1, error: null, cambiado: false, paso: null }); assert.strictEqual(c2.llamadas.length, 0, 'lo que ya está aceptado no se manda otra vez');
  }
  {
    const otra = { ...(await leer([await env(a1, 'i', X), await env(b1, 'd', X)])).filas[0], j: 7 };
    const c = doble(); await R.ejecutar(c, R.planAceptarTodos(otra));
    assert(c.llamadas.length === 2 && c.llamadas.every((x) => x.j === 7), 'ejecutar manda a la jornada del plan, no a otra');
  }
  // ---- lo visto: cada paso lleva la versión del envío leído, y si el intermediario dice «cambiado» se para ahí ----
  {
    const envios = [await env(a1, 'i', X, { version: 4 }), await env(a2, 'i', X, { version: 7 }), await env(b1, 'd', X, { version: 2 }), await env(b1, 'd', Y, { version: 1 }), await env(c1, 'i', X, { mesa: '2', version: 9 })];
    // el mismo jugador con dos versiones en la lista: vale la más alta, como en juicio.js (b1: X en la v2 y Y en la v1)
    const { filas } = await leer(envios);
    const f = fila(filas, 'A', '1');
    assert.deepStrictEqual(f.juicio.envios.map((x) => [x.sello, x.version]), [[a1, 4], [a2, 7], [b1, 2]], 'cada envío leído lleva su versión');
    assert.strictEqual(fila(filas, 'A', '2').juicio.envios[0].version, 9, 'y no se mezcla con la de otra mesa');
    const p = R.planAceptarTodos(f);
    assert.deepStrictEqual(p.pasos.map((x) => [x.sello, x.estado, x.visto]), [[a1, 'aceptado', 4], [a2, 'aceptado', 7], [b1, 'aceptado', 2]], 'aceptar: cada paso con lo que se vio');
    const inco = fila((await leer([await env(a1, 'i', X, { version: 4 }), await env(b1, 'd', Y, { version: 5 }), await env(b2, 'd', Y, { version: 6 })])).filas, 'A', '1');
    const uno = R.planAceptarUno(inco, b1);
    assert.deepStrictEqual(uno.pasos.map((x) => [x.sello, x.estado, x.visto]), [[b1, 'aceptado', 5], [a1, 'descartado', 4], [b2, 'descartado', 6]], 'los descartes también llevan lo que se vio de cada uno');
    assert.deepStrictEqual(R.planDescartar(inco, a1).pasos.map((x) => x.visto), [4]); assert.deepStrictEqual(R.planEscribirMio(inco, Y).pasos.map((x) => x.visto), [undefined, undefined, undefined], 'H3: «Escribir el mío» descarta SIN visto: lo escrito a mano manda sobre cualquier envío');
    assert(R.planEscribirMio(inco, Y).pasos.every((x) => !('visto' in x)), 'H3: ni la clave «visto» viaja en esos pasos');
    const medias = fila((await leer([await env(a1, 'i', X, { estado: 'aceptado', version: 3 }), await env(b1, 'd', X, { version: 8 }), await env(b2, 'd', Y, { version: 2 })])).filas, 'A', '1');
    assert.deepStrictEqual(R.planTerminar(medias).pasos.map((x) => [x.sello, x.estado, x.visto]), [[b1, 'aceptado', 8], [b2, 'descartado', 2]]);
    const c = doble(); await R.ejecutar(c, p);
    assert.deepStrictEqual(c.llamadas.map((x) => [x.sello, x.visto]), [[a1, 4], [a2, 7], [b1, 2]], 'ejecutar manda lo visto en cada llamada');
    const cm = doble(); await R.ejecutar(cm, R.planEscribirMio(inco, Y));
    assert.strictEqual(cm.llamadas.length, 3); assert(cm.llamadas.every((x) => x.estado === 'descartado' && !('visto' in x)), 'H3: ejecutar no manda «visto» al escribir el mío: ' + JSON.stringify(cm.llamadas));
    for (const [nombre, plan] of [['descartar', R.planDescartar(inco, a1)], ['aceptar uno', uno], ['aceptar todos', p], ['terminar', R.planTerminar(medias)]]) assert(plan.pasos.every((x) => Number.isInteger(x.visto)), 'H3: el resto de planes sigue mandando «visto» en cada paso: ' + nombre);
    const sin = fila((await leer([{ ...(await env(a1, 'i', X)), version: undefined }, await env(b1, 'd', X)])).filas, 'A', '1');
    assert.strictEqual(sin.juicio.envios[0].version, null); assert.strictEqual(R.planAceptarTodos(sin).pasos[0].visto, undefined, 'sin versión no se inventa una: el cliente se negará a aceptar');
  }
  {
    // 409 «cambiado» en el primer paso de «aceptar uno»: no se manda nada más (ningún descarte) y lo dice
    const inco = fila((await leer([await env(a1, 'i', X, { version: 4 }), await env(b1, 'd', Y, { version: 5 })])).filas, 'A', '1');
    const uno = R.planAceptarUno(inco, b1), c = doble(), cambiado = Object.assign(new Error('cambió'), { estado: 409, error: 'cambiado' });
    const rechaza = { estado: async (j, e) => { c.llamadas.push({ j, ...e }); throw cambiado; } };
    const r = await R.ejecutar(rechaza, uno);
    assert.deepStrictEqual([r.hechos, r.cambiado, r.error === cambiado, r.paso.sello, r.paso.estado], [0, true, true, b1, 'aceptado']);
    assert.strictEqual(c.llamadas.length, 1, 'tras el 409 no se manda ningún descarte'); assert.strictEqual(uno.pasos[0].hecho, false);
    // un 409 de otra clase, o un 503, no es «cambiado»
    for (const e of [Object.assign(new Error('x'), { estado: 409, error: 'jornada_cerrada' }), Object.assign(new Error('x'), { estado: 503, error: 'error_interno' }), new Error('sin red')]) {
      const r2 = await R.ejecutar({ estado: async () => { throw e; } }, R.planAceptarUno(inco, b1)); assert.strictEqual(r2.cambiado, false); assert.strictEqual(r2.paso, null);
    }
    // el 409 llega en el segundo paso (el descarte): el primero ya estaba hecho y se dice cuántos
    let n = 0; const r3 = await R.ejecutar({ estado: async () => { if (++n === 2) throw cambiado; } }, R.planAceptarUno(inco, b1));
    assert.deepStrictEqual([r3.hechos, r3.cambiado, r3.paso.estado], [1, true, 'descartado']);
    assert.deepStrictEqual(await R.ejecutar(doble(), R.planAceptarUno(inco, b1)), { hechos: 2, error: null, cambiado: false, paso: null });
  }
  bien('lo visto: cada envío leído lleva su versión (la más alta por jugador); cada paso la manda al intermediario; con 409 «cambiado» se para en ese paso sin mandar los siguientes y lo dice (y un 409 de otra clase o un 503 no cuentan como «cambiado»)');
  bien('ejecutar: cada paso una sola vez, en orden; si se corta a medias dice cuántos se hicieron y repetirlo termina solo lo que falta; lo que ya está como se pide no se manda');

  // ---- reclamaciones: solo se leen; no cambian la mesa, su resultado ni el bloque ----
  {
    const recl = async (s, res, o = {}) => ({ grupo: 'A', mesa: '1', sello: s, estado: 'revision', motivo: 'reclamacion', hora: 5, sobre: await E.sobre(k, T, J, o.grupo || 'A', o.mesa || '1', s, res), marca: await E.marca(k, T, J, o.grupo || 'A', o.mesa || '1', res), ...o });
    const envios = [await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', X, { estado: 'aceptado' })];
    const sinR = fila((await leer(envios)).filas, 'A', '1'); assert.deepStrictEqual(sinR.reclamaciones, [], 'sin reclamaciones: lista vacía');
    const lista = [await recl(b1, Y, { hora: 9 }), await recl(a1, 'J|2-0|500-300', { hora: 4 }), await recl(a2, Y, { estado: 'descartado', motivo: 'No procede' }), await recl(b2, Y, { mesa: '2' }),
      { ...(await recl(a2, Y)), sobre: { v: 1, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } }, null, 'raro', { grupo: 'A', mesa: '1', estado: 'revision' }, { ...(await recl(b2, Y)), sobre: null }];
    const { filas } = await R.leer({ k, t: T, j: J, mesas, sellosDe, envios, reclamaciones: lista });
    const f = fila(filas, 'A', '1');
    assert.deepStrictEqual(f.reclamaciones.map((x) => [x.sello, x.hora, x.resultado]), [[a1, 4, 'J|2-0|500-300'], [a2, 5, null], [b1, 9, Y]], 'solo las pendientes de esa mesa, por hora; la ilegible sin resultado; lo raro y lo descartado no entran');
    assert.strictEqual(f.estado, 'aceptada'); assert.strictEqual(f.resultado, X, 'la mesa sigue con lo aceptado');
    assert.deepStrictEqual(R.bloque(filas.filter((x) => x.mesa.mesa === '1'), {}).lineas, R.bloque((await leer(envios)).filas.filter((x) => x.mesa.mesa === '1'), {}).lineas, 'el bloque P.k es el mismo con o sin reclamaciones');
    assert.deepStrictEqual(fila(filas, 'A', '2').reclamaciones.map((x) => [x.sello, x.resultado]), [[b2, Y]], 'cada reclamación va a su mesa (grupo y número): la de la mesa 2 no sale en la 1');
    const mala = await recl(a1, Y); mala.marca = await E.marca(k, T, J, 'A', '1', X);
    const m = fila((await R.leer({ k, t: T, j: J, mesas, sellosDe, envios, reclamaciones: [mala] })).filas, 'A', '1');
    assert.strictEqual(m.reclamaciones[0].resultado, null, 'una marca que no cuadra con su sobre no vale como resultado');
    assert.strictEqual(fila((await R.leer({ k, t: T, j: J, mesas, sellosDe, envios })).filas, 'A', '1').reclamaciones.length, 0, 'sin el dato (un Worker que no lo manda) tampoco falla');
    assert.strictEqual(fila((await leer([])).filas.filter(() => true), 'A', '2').reclamaciones.length, 0);
  }
  bien('reclamaciones: se leen por mesa (solo las pendientes, por hora, con el resultado del sobre si abre); no cambian el estado de la mesa, su resultado ni el bloque P.k');

  // ---- el bloque para la hoja P.k ----
  {
    const ms = [{ grupo: 'A', mesa: '1', numero: 1, izq: ['7'], dcha: ['12'], pendiente: true }, { grupo: 'A', mesa: '2', numero: 2, izq: ['3'], dcha: ['4'], pendiente: true }, { grupo: 'B', mesa: '1', numero: 9, izq: ['21'], dcha: ['22'], pendiente: true }, { grupo: 'B', mesa: '2', numero: 10, izq: ['23'], dcha: ['24'], pendiente: true }];
    const filas = [{ mesa: ms[0], estado: 'aceptada', resultado: 'J|2-1|640-590' }, { mesa: ms[1], estado: 'aceptada', resultado: NO }, { mesa: ms[2], estado: 'incoherente', resultado: null }, { mesa: ms[3], estado: 'sin_envios', resultado: null }];
    const b = R.bloque(filas, { 'B|1': 'J|0-2|300-640' });
    assert.deepStrictEqual(b.lineas, [['7', 2, 1, 640, 590, 1], ['21', 0, 2, 300, 640, 9]]);
    assert.strictEqual(b.texto, '7\t2\t1\t640\t590\t1\n21\t0\t2\t300\t640\t9\n'); assert(!b.texto.includes('NO DISPUTADO'), 'no se inventa el texto de la columna H');
    assert.deepStrictEqual(b.noDisputados, [{ grupo: 'A', mesa: '2', numero: 2 }]); assert.strictEqual(b.sinResultado, 1);
    assert.strictEqual(R.bloque([], {}).texto, ''); assert.strictEqual(R.bloque([{ mesa: ms[2], estado: 'aceptada', resultado: 'J|2-1|9000-1' }], {}).lineas.length, 0, 'un resultado que no vale no sale');
    assert.strictEqual(R.bloque([{ mesa: ms[0], estado: 'coinciden', resultado: 'J|2-1|640-590' }, { mesa: ms[1], estado: 'a_medias', resultado: 'J|2-1|640-590' }], {}).lineas.length, 0, 'lo que solo coincide, o está a medias, todavía no es un resultado aceptado');
    const man = R.bloque([{ mesa: ms[2], estado: 'incoherente', resultado: null }], { 'B|1': NO }); assert.deepStrictEqual(man.noDisputados, [{ grupo: 'B', mesa: '1', numero: 9 }]);
  }
  bien('bloque P.k: una línea por mesa jugada (pareja de la izquierda, sus partidas, las del rival, sus tantos, los del rival, número de mesa) separada por tabuladores; «no se ha jugado» no lleva línea y se lista aparte; lo manual pisa lo aceptado');
  // ---- M1: lo aceptado ya no es lo que vio la mesa de control ----
  {
    const vistos = { 'A|1': X };
    const igual = fila((await leer([await env(a1, 'i', X, { estado: 'aceptado' }), await env(b1, 'd', X, { estado: 'aceptado' })])).filas, 'A', '1');
    assert.strictEqual(R.cambiada(igual, vistos), false, 'lo aceptado es lo visto');
    const otro = fila((await leer([await env(a1, 'i', Y, { estado: 'aceptado' }), await env(b1, 'd', X, { estado: 'descartado', motivo: 'x' })])).filas, 'A', '1');
    assert.strictEqual(otro.estado, 'aceptada'); assert.strictEqual(otro.resultado, Y);
    assert.strictEqual(R.cambiada(otro, vistos), true, 'aceptada, pero con otro resultado que el visto');
    const roto = fila((await leer([await env(a1, 'i', Y, { estado: 'aceptado' }), await env(b1, 'd', X, { estado: 'aceptado' })])).filas, 'A', '1');
    assert.strictEqual(roto.estado, 'incoherente'); assert.strictEqual(R.cambiada(roto, vistos), true, 'dos aceptados distintos: ya no tiene el resultado visto');
    assert.strictEqual(R.cambiada(otro, {}), false, 'sin nada visto no hay nada que comparar'); assert.strictEqual(R.cambiada(otro, undefined), false);
    const ms = [{ grupo: 'A', mesa: '1', numero: 1, izq: ['7'], dcha: ['12'], pendiente: true }, { grupo: 'A', mesa: '2', numero: 2, izq: ['3'], dcha: ['4'], pendiente: true }];
    const filas = [{ mesa: ms[0], estado: 'aceptada', resultado: Y }, { mesa: ms[1], estado: 'aceptada', resultado: X }];
    const b = R.bloque(filas, {}, { 'A|1': X, 'A|2': X });
    assert.deepStrictEqual(b.lineas, [['3', 2, 1, 640, 590, 2]], 'la mesa cuyo resultado cambió no entra en el bloque'); assert.strictEqual(b.sinResultado, 1, 'y cuenta como mesa sin resultado');
    assert.strictEqual(R.bloque(filas, { 'A|1': X }, { 'A|1': X }).lineas.length, 2, 'si la mesa de control lo escribe a mano, vale lo suyo');
    assert.strictEqual(R.bloque(filas, {}).lineas.length, 2, 'sin vistos, como siempre');
  }
  bien('M1: «cambiada» si lo aceptado no es lo visto (otro resultado o dos aceptados distintos); esa mesa no entra en el bloque P.k y cuenta como sin resultado; lo escrito a mano vale');
  // ---- B4: el número de pareja que se pega en el Excel tiene que ser un número de 1 a 4 cifras ----
  {
    const mal = (id) => ({ grupo: 'A', mesa: '1', numero: 1, izq: [id], dcha: ['2'], pendiente: true });
    for (const id of ['7\t9', '=1+1', '12345', '', 'a', '7\n8', undefined]) {
      const b = R.bloque([{ mesa: mal(id), estado: 'aceptada', resultado: X }], {});
      assert.deepStrictEqual([b.lineas.length, b.sinResultado, b.noDisputados.length], [0, 1, 0], 'pareja ' + JSON.stringify(id));
    }
    assert.strictEqual(R.bloque([{ mesa: mal('1234'), estado: 'aceptada', resultado: X }], {}).lineas.length, 1);
    assert.strictEqual(R.bloque([{ mesa: mal(7), estado: 'aceptada', resultado: X }], {}).lineas.length, 1, 'un número también vale');
    const nd = R.bloque([{ mesa: mal('x\ty'), estado: 'aceptada', resultado: NO }], {}); assert.deepStrictEqual([nd.noDisputados.length, nd.sinResultado], [0, 1]);
  }
  bien('B4: si el número de pareja publicado no son de 1 a 4 cifras, la mesa se salta del bloque P.k y cuenta como sin resultado');
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
