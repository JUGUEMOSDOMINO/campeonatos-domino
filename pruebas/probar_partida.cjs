// Campeonatos de PAREJAS de los sábados: cada encuentro es UNA sola partida. El resultado canónico «P|<tantos izq>-<tantos dcha>», sus reglas, el juicio de una mesa,
// el bloque para pegar en la hoja P.n del Excel y la numeración de mesas con grupos A y B (la B sigue la numeración global de la A).
// Todo inventado: sellos al azar, parejas y resultados inventados. No se llama a ninguna red.
const assert = require('assert');
const crypto = require('crypto');
const E = require('../assets/envios.js');
const J = require('../assets/juicio.js');
const R = require('../assets/revision.js');
const Jo = require('../assets/jornada.js');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

(async () => {
  const P = 'parejas';

  // --- el resultado: de 0 a 300, sin empate, la que gana llega a 300 salvo que acabe por tiempo ---
  assert.strictEqual(E.resultadoPartida(300, 287), 'P|300-287');
  assert.strictEqual(E.resultadoPartida(260, 278), 'P|260-278', 'gana la de la derecha: se orienta por lados, no por quién envía');
  assert.strictEqual(E.resultadoPartida(0, 300), 'P|0-300');
  assert.strictEqual(E.resultadoPartida(299, 0), 'P|299-0', 'por tiempo: la ganadora por debajo de 300 vale');
  for (const [a, b] of [[301, 0], [0, 301], [300, 300], [250, 250], [0, 0], [-1, 5], [1.5, 2], [NaN, 3], ['300', 2], [null, 1], [undefined, 1], [9999, 1]]) assert.strictEqual(E.resultadoPartida(a, b), null, `${a}-${b}`);
  bien('resultadoPartida: de 0 a 300 cada pareja; más de 300, un empate (también 300-300) o algo que no es un entero no valen');

  assert.deepStrictEqual(E.leerResultado('P|300-287', P), { tantos: [300, 287], gana: 0, porTiempo: false });
  assert.deepStrictEqual(E.leerResultado('P|260-278', P), { tantos: [260, 278], gana: 1, porTiempo: true });
  assert.deepStrictEqual(E.leerResultado('P|0-300', P), { tantos: [0, 300], gana: 1, porTiempo: false });
  assert.deepStrictEqual(E.leerResultado(E.NO_JUGADA, P), { noJugada: true });
  for (const malo of ['P|301-0', 'P|300-300', 'P|250-250', 'P|030-5', 'P|-1-5', 'P|1-', 'P|1000-1', 'p|1-2', 'P|1.5-2', 'P| 1-2', 'P|1-2 ', 'J|2-1|640-590', 'J|2-0|300-0', '', null, undefined, 5, 'P|1-2|3']) assert.strictEqual(E.leerResultado(malo, P), null, String(malo));
  assert.strictEqual(E.leerResultado('P|300-287'), null, 'sin decir que es de parejas, un resultado de una partida no se lee: el SP sigue leyendo solo lo suyo');
  assert.strictEqual(E.leerResultado('P|300-287', 'sp'), null);
  assert.deepStrictEqual(E.leerResultado('J|2-1|640-590'), { partidas: [2, 1], tantos: [640, 590] }, 'el SP no cambia');
  bien('leerResultado(texto, "parejas"): solo P|… (sin ceros delante), con quién gana y si es por tiempo; el de una partida no se lee como SP ni el del SP como parejas');

  assert(typeof E.TEXTO_TANTOS_PARTIDA === 'string' && /300/.test(E.TEXTO_TANTOS_PARTIDA) && /empate/i.test(E.TEXTO_TANTOS_PARTIDA) && !/899/.test(E.TEXTO_TANTOS_PARTIDA), 'un solo texto de error, para la pantalla y el panel');
  assert(!/ronda/i.test(E.TEXTO_TANTOS_PARTIDA), 'se dice «partida»');
  assert.strictEqual(E.AVISO_TIEMPO_BAJO, 250, 'el aviso suave por tiempo bajo vive en un solo sitio');
  bien('hay un solo texto de error de los tantos de una partida (sin «ronda»)');

  // --- el sobre y la marca con el resultado de una partida; abrir() solo lo da por bueno si se le dice que es de parejas ---
  const T = 'parejas-prueba-abcd', JORNADA = 5;
  const k = await E.claves(new Uint8Array(crypto.randomBytes(32)));
  const sello = () => crypto.randomBytes(16).toString('base64url');
  {
    const s = sello(), res = 'P|300-287';
    const sobre = await E.sobre(k, T, JORNADA, 'B', '27', s, res), marca = await E.marca(k, T, JORNADA, 'B', '27', res);
    assert.strictEqual(await E.abrir(k, sobre, marca, T, JORNADA, 'B', '27', s, P), res);
    assert.strictEqual(await E.abrir(k, sobre, marca, T, JORNADA, 'B', '27', s), null, 'sin tipo, un resultado de una partida no cuenta');
    assert.strictEqual(await E.abrir(k, sobre, marca, T, JORNADA, 'B', '28', s, P), null, 'otra mesa: no abre');
    assert.strictEqual(await E.abrir(k, sobre, await E.marca(k, T, JORNADA, 'B', '27', 'P|300-286'), T, JORNADA, 'B', '27', s, P), null, 'la marca de otro resultado: no vale');
    const so = await E.sobre(k, T, JORNADA, 'A', '3', s, E.NO_JUGADA), mo = await E.marca(k, T, JORNADA, 'A', '3', E.NO_JUGADA);
    assert.strictEqual(await E.abrir(k, so, mo, T, JORNADA, 'A', '3', s, P), E.NO_JUGADA);
  }
  bien('sobre y marca: igual que en el SP; abrir(…, "parejas") da por bueno un P| y un «no se ha jugado», nada más');

  // --- el juicio de una mesa del grupo B (mesa global 27) ---
  const [a1, a2, b1, b2] = [sello(), sello(), sello(), sello()];
  const mesa = { grupo: 'B', mesa: '27', i: [a1, a2], d: [b1, b2] };
  const otras = [{ grupo: 'A', mesa: '3' }, { grupo: 'B', mesa: '27' }, { grupo: 'B', mesa: '28' }];
  async function env(s, lado, res, o = {}) {
    const { grupo = 'B', mesaN = '27', marcaDe = res, estado = 'revision' } = o;
    return { grupo, mesa: mesaN, lado, sello: s, version: 1, estado, motivo: null, hora: 1700000000000, sobre: await E.sobre(k, T, JORNADA, grupo, mesaN, s, res), marca: await E.marca(k, T, JORNADA, grupo, mesaN, marcaDe) };
  }
  const juzgar = (envios) => J.juzgar({ k, t: T, j: JORNADA, mesa, envios, mesas: otras, tipo: P });
  const X = 'P|300-287', ESP = 'P|287-300';
  {
    const v = await juzgar([await env(a1, 'i', X), await env(b1, 'd', X)]);
    assert.strictEqual(v.veredicto, 'coinciden'); assert.deepStrictEqual(v.envios[0].lectura, { tantos: [300, 287], gana: 0, porTiempo: false });
    const t = await juzgar([await env(a1, 'i', 'P|278-260'), await env(b1, 'd', 'P|278-260')]);
    assert.strictEqual(t.veredicto, 'coinciden'); assert.strictEqual(t.envios[0].lectura.porTiempo, true);
    const inv = await juzgar([await env(a1, 'i', X), await env(b1, 'd', ESP)]);
    assert.strictEqual(inv.veredicto, 'orientacion_invertida', 'la otra pareja escribió el resultado al revés (izquierda y derecha cambiadas)');
    const dis = await juzgar([await env(a1, 'i', X), await env(b1, 'd', 'P|300-280')]);
    assert.strictEqual(dis.veredicto, 'parejas_no_coinciden');
    const mis = await juzgar([await env(a1, 'i', X), await env(a2, 'i', 'P|300-280')]);
    assert.strictEqual(mis.veredicto, 'misma_pareja_no_coincide');
    const una = await juzgar([await env(a1, 'i', X)]); assert.strictEqual(una.veredicto, 'solo_una_pareja');
    const no = await juzgar([await env(a1, 'i', E.NO_JUGADA), await env(b1, 'd', X)]); assert.strictEqual(no.veredicto, 'no_jugada_contra_resultado');
  }
  bien('juicio con tipo "parejas": coinciden (también por tiempo, con la marca), orientación invertida, parejas que no coinciden, misma pareja, solo una pareja, «no se ha jugado» contra un resultado; todo en la mesa 27 del grupo B');
  {
    for (const [res, caso] of [['P|301-0', 'tantos_fuera_de_cota'], ['P|300-300', 'tantos_fuera_de_cota'], ['P|250-250', 'tantos_fuera_de_cota'], ['J|2-1|640-590', 'envio_ilegible'], ['hola', 'envio_ilegible']]) {
      const v = await juzgar([await env(a1, 'i', res), await env(b1, 'd', X)]);
      assert.strictEqual(v.veredicto, caso, res); assert(!v.casos.includes('coinciden'), 'con un envío que no vale nunca se dice «coinciden»');
    }
    const v = await juzgar([await env(a1, 'i', X, { marcaDe: 'P|300-286' })]); assert.strictEqual(v.veredicto, 'marca_de_otro_resultado');
    const o = await juzgar([await env(a1, 'i', X, { grupo: 'A', mesaN: '3' })]);
    assert(o.casos.includes('sobre_de_otra_mesa') || o.veredicto === 'sin_envios', 'un sobre de otra mesa no cuenta');
  }
  bien('juicio con tipo "parejas": más de 300, un empate, dos a 300 o un resultado del SP son «tantos fuera de cota» o ilegibles y nunca coinciden; marca de otro resultado y sobre de otra mesa, igual que siempre');
  {
    const v = await J.juzgar({ k, t: T, j: JORNADA, mesa, envios: [await env(a1, 'i', 'J|2-1|640-590'), await env(b1, 'd', 'J|2-1|640-590')], mesas: otras });
    assert.strictEqual(v.veredicto, 'coinciden', 'sin tipo, el juicio es el del SP de siempre');
  }
  bien('sin tipo, el juicio sigue siendo el del SP');

  // --- la numeración de mesas: el Worker y el Excel usan el número de mesa global; la B sigue a la A ---
  const emp = [
    { grupo: 'A', mesa: 1, mesa_grupo: 1, izq: [7], dcha: [12], estado: 'pendiente' },
    { grupo: 'A', mesa: 2, mesa_grupo: 2, izq: [3], dcha: [4], estado: 'pendiente' },
    { grupo: 'B', mesa: 26, mesa_grupo: 1, izq: [21], dcha: [22], estado: 'pendiente' },
    { grupo: 'B', mesa: 27, mesa_grupo: 2, izq: [23], dcha: [24], estado: 'pendiente' },
    { grupo: 'B', mesa: 28, mesa_grupo: 3, izq: [25], dcha: [], estado: 'descanso' },
  ];
  {
    const ms = Jo.mesasDeJornada(emp, P);
    assert.deepStrictEqual(ms.map((m) => `${m.grupo}|${m.mesa}|${m.numero}`), ['A|1|1', 'A|2|2', 'B|26|26', 'B|27|27'], 'parejas: el número del Worker es la mesa global, no la del grupo; el descanso no entra');
    assert.deepStrictEqual(Jo.mesasPendientes(emp, P).map((m) => `${m.grupo}|${m.mesa}`), ['A|1', 'A|2', 'B|26', 'B|27']);
    assert.deepStrictEqual(Jo.mesasDeJornada(emp).map((m) => `${m.grupo}|${m.mesa}|${m.numero}`), ['A|1|1', 'A|2|2', 'B|1|26', 'B|2|27'], 'SP (sin tipo): como siempre, el número del grupo');
    assert.strictEqual(Jo.mesaDe(emp[2], P), 26); assert.strictEqual(Jo.mesaDe(emp[2]), 1);
    const sellosDe = { 7: ['s7'], 12: ['s12'], 3: ['s3'], 4: ['s4'], 21: ['s21'], 22: ['s22'], 23: ['s23'], 24: ['s24'] };
    const l = Jo.listaParaWorker(ms, sellosDe);
    assert.deepStrictEqual(Object.keys(l.grupos), ['A', 'B']); assert.deepStrictEqual(Object.keys(l.grupos.B), ['26', '27']); assert.strictEqual(l.n, 4);
  }
  bien('mesas: con tipo "parejas" el número es el global (la B sigue a la A: 26 y 27, no 1 y 2); sin tipo, el del grupo como siempre; la lista del Worker lleva A y B');

  // --- el bloque para la hoja P.n: Mesa | Tantos izq | Tantos dcha, por tabuladores y por mesa ---
  {
    const ms = Jo.mesasDeJornada(emp, P);
    const filas = [
      { mesa: ms[3], estado: 'aceptada', resultado: 'P|260-278' },
      { mesa: ms[0], estado: 'aceptada', resultado: 'P|300-287' },
      { mesa: ms[1], estado: 'aceptada', resultado: E.NO_JUGADA },
      { mesa: ms[2], estado: 'coinciden', resultado: 'P|300-1' },
    ];
    const b = R.bloque(filas, {}, undefined, P);
    assert.deepStrictEqual(b.lineas, [[1, 300, 287], [27, 260, 278]], 'ordenadas por mesa, sin la T de por tiempo ni el número de pareja');
    assert.strictEqual(b.texto, '1\t300\t287\n27\t260\t278\n');
    assert.deepStrictEqual(b.noDisputados, [{ grupo: 'A', mesa: '2', numero: 2 }]); assert.strictEqual(b.sinResultado, 1);
    assert.deepStrictEqual(b.sinAceptar, [{ grupo: 'B', mesa: '26', numero: 26 }], 'las mesas sin aceptar se listan aparte para completarlas desde las actas');
    const man = R.bloque(filas, { 'B|26': 'P|10-300' }, undefined, P);
    assert.deepStrictEqual(man.lineas.map((l) => l.join('/')), ['1/300/287', '26/10/300', '27/260/278'], 'lo escrito a mano por la mesa entra y pisa');
    assert.strictEqual(R.bloque([{ mesa: ms[0], estado: 'aceptada', resultado: 'P|301-0' }], {}, undefined, P).lineas.length, 0, 'un resultado que no vale no sale');
    assert.strictEqual(R.bloque([{ mesa: ms[0], estado: 'aceptada', resultado: 'J|2-1|640-590' }], {}, undefined, P).lineas.length, 0, 'uno del SP tampoco');
    assert.strictEqual(R.bloque([], {}, undefined, P).texto, '');
    assert.strictEqual(R.CELDA_PEGAR_PARTIDA, 'B7', 'la celda donde se pega vive junto al formato del bloque');
    assert.strictEqual(R.instruccionPartida(5), 'Pega este bloque en la celda B7 de la hoja P.5 (Pegar valores).');
  }
  bien('bloque de la hoja P.n: una línea por mesa aceptada (mesa, tantos izq, tantos dcha) separada por tabuladores y ordenada por mesa, sin «T»; «no se ha jugado» aparte; las sin aceptar se listan; lo manual pisa');

  // --- punta a punta con el lector: envíos de A y de B, aceptados por la mesa ---
  {
    const ms = Jo.mesasDeJornada(emp, P);
    const sellosDe = { 7: [a1], 12: [b1], 3: [sello()], 4: [sello()], 21: [sello()], 22: [sello()], 23: [a2], 24: [b2] };
    const ac = [await env(a1, 'i', X, { grupo: 'A', mesaN: '1', estado: 'aceptado' }), await env(b1, 'd', X, { grupo: 'A', mesaN: '1', estado: 'aceptado' }),
      await env(a2, 'i', 'P|280-266', { grupo: 'B', mesaN: '27', estado: 'aceptado' }), await env(b2, 'd', 'P|280-266', { grupo: 'B', mesaN: '27', estado: 'aceptado' })];
    const { filas } = await R.leer({ k, t: T, j: JORNADA, mesas: ms, sellosDe, envios: ac, tipo: P });
    assert.strictEqual(filas.find((f) => f.mesa.numero === 27).estado, 'aceptada');
    assert.strictEqual(R.bloque(filas, {}, undefined, P).texto, '1\t300\t287\n27\t280\t266\n');
  }
  bien('de punta a punta: la mesa 27 del grupo B y la 1 del A, aceptadas, salen en el bloque con su número global');

  // --- publicar los emparejamientos de una partida que aún no se ha jugado (con la plantilla, en memoria): mesas «pendiente», sin tantos ---
  {
    const XLSX = require('../assets/xlsx.mini.min.js'), RS = require('../assets/resumen.js'), L = require('../assets/libro.js'), T = require('./tabla_ejemplo.cjs');
    const d = L.leer(L.analizar(T.plantilla({ aMedias: 0 }), XLSX), { archivo: 'torneo_ejemplo.xlsx' });
    const ult = d.partidas[d.partidas.length - 1], j = RS.construir(ult.rs, '2027-01-01T00:00:00Z');
    assert.strictEqual(!d.lista.bloqueos.length && !/^No /.test(d.lista.publica), true, 'se puede publicar');
    assert.strictEqual(ult.rs.final, false, 'sin tantos en toda la última, no es la final');
    assert.strictEqual(j.jornada.numero, 3);
    assert.strictEqual(j.jornada.completa, false, 'con todas las mesas por jugar la partida NO está completa (la web la daría por terminada, con su podio)');
    assert.strictEqual(j.jornada.mesas_pendientes, 6, 'y dice cuántas mesas faltan');
    assert.strictEqual(j.emparejamientos.length, 6); assert(j.emparejamientos.every((m) => m.estado === 'pendiente'), 'todas las mesas por jugar');
    assert(j.emparejamientos.every((m) => Array.isArray(m.izq) && Array.isArray(m.dcha) && Number.isInteger(m.mesa)), 'con su mesa y sus dos parejas');
    assert(j.emparejamientos.every((m) => m.t_izq == null && m.t_dcha == null), 'sin tantos');
    assert.strictEqual(Jo.mesasPendientes(j.emparejamientos, P).length, 6, 'las seis mesas se pueden abrir a los envíos');
    // a medias (dos mesas sin jugar) y entera jugada: «completa» solo cuando no queda ninguna mesa pendiente
    const med = RS.construir(L.leer(L.analizar(T.plantilla({ aMedias: true }), XLSX), { archivo: 'torneo_ejemplo.xlsx' }).partidas.slice(-1)[0].rs, '2027-01-01T00:00:00Z');
    assert.strictEqual(med.emparejamientos.filter((m) => m.estado === 'pendiente').length, 2);
    assert.strictEqual(med.jornada.completa, false); assert.strictEqual(med.jornada.mesas_pendientes, 2, 'a medias: en juego, faltan dos');
    const ent = RS.construir(L.leer(L.analizar(T.plantilla({}), XLSX), { archivo: 'torneo_ejemplo.xlsx' }).partidas.slice(-1)[0].rs, '2027-01-01T00:00:00Z');
    assert(ent.emparejamientos.every((m) => m.estado !== 'pendiente'));
    assert.strictEqual(ent.jornada.completa, true); assert.strictEqual(ent.jornada.mesas_pendientes, 0, 'jugada entera: completa, como siempre');
  }
  bien('una partida entera sin jugar (solo emparejamientos) se publica con la plantilla: mesas «pendiente» con sus dos parejas, sin tantos, partida en juego, y el panel puede abrirla');

  console.log(`\n${ok} comprobaciones de la partida de parejas, todas bien.`);
})().catch((e) => { console.error(e); process.exit(1); });
