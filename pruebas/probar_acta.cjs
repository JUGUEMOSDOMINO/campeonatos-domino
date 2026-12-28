// assets/acta.js sin navegador: resultado de una mesa, sobres, plantillas con cedidos, alineaciones, cruce de las dos actas y lo que se pega en el Excel. Todo inventado.
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const E = require('../assets/envios.js'), A = require('../assets/acta.js'), X = require('./equipos_ejemplo.cjs');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const T = 'equipos-inventado-2027', igual = assert.deepStrictEqual;

(async () => {
  const k = await E.claves(new Uint8Array(crypto.randomBytes(32))), otra = await E.claves(new Uint8Array(crypto.randomBytes(32)));

  // ---- una mesa ----
  igual(A.mesaDe({ ganador: 0, pierde: '210' }), { tantos: [350, 210] });
  igual(A.mesaDe({ ganador: 1, pierde: '0' }), { tantos: [0, 350] });
  igual(A.mesaDe({ ganador: 1, pierde: '180', tiempo: true, gana: '240' }), { tantos: [180, 240] });
  igual([A.mesaDe({ falta: 1 }), A.mesaDe({ falta: 0 })], [{ tantos: [175, 0] }, { tantos: [0, 175] }]);
  for (const [x, re] of [[{}, /quién ha ganado/], [{ ganador: 0, pierde: '' }, /que pierde/], [{ ganador: 0, pierde: '350' }, /empate/], [{ ganador: 0, pierde: '351' }, /350/], [{ ganador: 0, pierde: '12a' }, /que pierde/],
    [{ ganador: 0, pierde: '-5' }, /que pierde/], [{ ganador: 0, pierde: '200', tiempo: true, gana: '' }, /que gana/], [{ ganador: 0, pierde: '200', tiempo: true, gana: '190' }, /más tantos/], [{ ganador: 0, pierde: '1', tiempo: true, gana: '400' }, /350/]]) assert.match(A.mesaDe(x).error || '', re, JSON.stringify(x));
  igual(['E|350-210', 'E|0-175', 'E|350-350', 'E|351-2', 'E|0350-1', 'P|350-1', '', null].map(A.leerResultado), [[350, 210], [0, 175], null, null, null, null, null, null]);
  igual([[350, 1], [175, 0], [240, 180]].map((t) => [A.porTiempo(t), A.esAusencia(t)]), [[false, false], [false, true], [true, false]]);
  bien('una mesa: 350 al que gana, «por tiempo» con menos, sin empates, 175-0 cuando falta una pareja');

  const siete = [[350, 100], [100, 350], [350, 200], [350, 0], [350, 349], [175, 0], [0, 175]];
  igual(A.resumen(siete), { partidas: [5, 2], tantos: [1675, 1174], mesas: 7, completa: true, ganador: 0 });
  igual(A.resumen([[350, 100], ...Array(6).fill(null)]).ganador, null);
  bien('el encuentro: partidas, tantos y ganador solo con las 7 mesas');

  // ---- sobres ----
  const s = await A.selloAsiento(k, T, 3, 7);
  assert.match(s, /^[A-Za-z0-9_-]{22}$/);
  const base = { t: T, ronda: 2, grupo: 'E1', mesa: 7, sello: s };
  const f = await A.fila(k, { ...base, version: 0, tantos: [350, 210], texto: 'Se levantó antes de acabar.\nÑandú' }), vacia = await A.fila(k, { ...base, version: 0, tantos: [350, 210] });
  igual(await A.abrirMesa(k, { ...base, ...f, mesa: 7 }), { tantos: [350, 210], incidencias: 'Se levantó antes de acabar. Ñandú' });
  assert.strictEqual(f.marca, vacia.marca); assert.strictEqual(f.sobre.ct.length, vacia.sobre.ct.length);
  bien('las incidencias no cambian la marca ni el tamaño del sobre');
  for (const mal of [{ mesa: 6 }, { ronda: 3 }, { grupo: 'E2' }, { sello: await A.selloAsiento(k, T, 4, 7) }, { marca: await E.marca(k, T, 2, 'E1', 7, 'E|350-211') }]) igual(await A.abrirMesa(k, { ...base, ...f, mesa: 7, ...mal }), null);
  igual(await A.abrirMesa(otra, { ...base, ...f, mesa: 7 }), null);
  bien('un sobre no vale en otra mesa, ronda, encuentro o equipo, ni con otra clave, ni con otra marca');
  const peor = await Promise.all(Array.from({ length: 7 }, (_, i) => A.fila(k, { ...base, mesa: i + 1, sello: s, version: 9, tantos: [350, 349], texto: '😀ñ'.repeat(300) })));
  assert(peor.every((x) => JSON.stringify(x.sobre).length <= 1024), 'un sobre pasa de 1.024 bytes');
  assert(JSON.stringify({ clave: s, sello: s, grupo: 'E1', filas: peor }).length <= 4096, 'el acta pasa de 4.096 bytes');
  bien('el acta más larga posible cabe en los topes del intermediario (1.024 por sobre, 4.096 por petición)');

  // ---- plantillas, cedidos y entradas ----
  const J = X.campeonato({ n: 4 });
  const cedido = { ...J.equipos[0].jugadores[4], cedido_de: 1, desde_jornada: 2 };
  const de = (a, j) => { const p = A.plantillas(a, j); return [1, 2, 3, 4].filter((e) => p.get(e).some((x) => x.lic === cedido.lic)); };
  const uno = structuredClone(J); uno.equipos[0].jugadores.splice(4, 1); uno.equipos[1].jugadores.push(cedido);   // como lo escribe la hoja: solo en el equipo nuevo
  const dos = structuredClone(J); dos.equipos[1].jugadores.push(cedido);                                          // en las dos plantillas
  const alReves = structuredClone(dos); alReves.equipos.reverse();
  for (const a of [uno, dos, alReves]) igual([1, 2, 3].map((j) => de(a, j)), [[1], [2], [2]]);
  const en = await A.entradas(k, T, dos, 2, (e, x) => e === 2 && x === undefined);
  igual([en.length, new Set(en.map((x) => x.sello)).size, en.filter((x) => x.puesto === 1).length], [60, 60, 0]);
  const suyo = await A.selloPersona(k, T, ' ' + cedido.lic + ' ');
  igual([en.find((x) => x.sello === suyo).pareja, (await A.entradas(k, T, dos, 1, () => true)).find((x) => x.sello === suyo)], [2, { sello: suyo, clave: await E.clave4(k, T, cedido.lic.slice(-4)), pareja: 1, puesto: 1 }]);
  bien('un cedido va con su equipo hasta la jornada de la cesión y con el nuevo desde ella, esté en una plantilla o en las dos; nunca dos veces');
  const conAnulado = X.campeonato({ n: 4, anulado: 3 });
  igual(A.plantillas(conAnulado, 1).get(3), []);
  igual(A.encuentrosDe(X.campeonato({ n: 5 }), 1).map((x) => [x.grupo, x.local, x.visitante]), [['E1', 2, 5], ['E2', 4, 3]]);
  bien('los encuentros de la ronda salen en el orden de la hoja, sin el que descansa');

  // ---- alineaciones ----
  const js = J.equipos[0].jugadores.map((p) => p.lic), buena = [[js[0], js[1]], [js[2], js[3]], null, [js[4], js[5]], [js[6], js[7]], null, null];
  igual(A.fallosAlineacion(buena, J.equipos[0].jugadores), []);
  const con = (i, p) => A.fallosAlineacion(buena.map((x, n) => (n === i ? p : x)), J.equipos[0].jugadores).join(' ');
  assert.match(con(2, [js[0], js[9]]), /mesa 1 y en la 3/); assert.match(con(2, [js[9], js[9]]), /dos veces en la mesa 3/); assert.match(con(2, [js[9], null]), /mesa 3 falta un jugador/);
  assert.match(con(2, [J.equipos[1].jugadores[0].lic, js[9]]), /no está en la plantilla/); assert.match(A.fallosAlineacion(Array(7).fill(null), J.equipos[0].jugadores).join(), /al menos una/);
  assert(![0, 1, 2].some((i) => /9\d{4}/.test(con(i, [js[0], J.equipos[1].jugadores[0].lic]))), 'un mensaje lleva una licencia');
  const so = await A.sobreAlineacion(k, { t: T, ronda: 1, equipo: 1 }, buena);
  igual(await A.abrirAlineacion(k, { t: T, ronda: 1, equipo: 1 }, so), buena);
  igual([await A.abrirAlineacion(k, { t: T, ronda: 1, equipo: 2 }, so), await A.abrirAlineacion(k, { t: T, ronda: 2, equipo: 1 }, so)], [null, null]);
  assert.strictEqual(so.ct.length, (await A.sobreAlineacion(k, { t: T, ronda: 1, equipo: 1 }, Array(7).fill(['NO123456', 'NO123457']))).ct.length);
  bien('alineación: de la plantilla, dos por mesa y nadie repetido; mesas sin pareja, sí; ningún mensaje lleva una licencia; el tamaño no dice cuántas parejas hay');

  // ---- el cruce ----
  const fl = (mesa, lado, tantos, estado = 'revision', asiento = true) => ({ mesa: String(mesa), lado, tantos, estado, asiento });
  igual(A.cruzar([fl(1, 'i', [350, 1]), fl(1, 'd', [350, 1]), fl(2, 'i', [350, 1]), fl(2, 'd', [350, 2]), fl(3, 'd', [350, 1]), fl(4, 'i', [350, 1], 'aceptado'), fl(4, 'd', [350, 9]),
    fl(5, 'i', [350, 1]), fl(5, 'd', [350, 1]), fl(5, 'i', [1, 350], 'aceptado', false), fl(6, 'i', null), fl(6, 'd', [350, 1]), fl(7, 'i', [350, 1], 'descartado')]).map((m) => [m.como, m.tantos]),
  [['coincide', [350, 1]], ['distinta', null], ['falta', null], ['aceptada', [350, 1]], ['escrita', [1, 350]], ['ilegible', null], ['nada', null]]);
  bien('el cruce: coincide, distinta, falta una, aceptada, escrita por la Mesa (manda), ilegible y nada');

  // ---- pegar ----
  igual(A.pegarTantos('E1', siete), [{ celda: 'E8', desde: 1, hasta: 7, texto: siete.map((t) => t.join('\t')).join('\r\n') }]);
  igual(A.pegarTantos('E4', siete.map((t, i) => (i === 2 ? null : t))).map((x) => [x.celda, x.desde, x.hasta]), [['E44', 1, 2], ['E47', 4, 7]]);
  igual(A.pegarTantos('E2', Array(7).fill(null)), []);
  // La hoja A.n: 14 filas siempre, licencia ⇥ mesa, por mesas; el local y el visitante de cada encuentro, en su página de 39 filas.
  const celdas = [1, 2, 3, 4, 5].flatMap((e) => ['local', 'visitante'].map((l) => A.pegarAlineacion('E' + e, l, buena).celda));
  igual(celdas, ['J9', 'J48', 'J87', 'J126', 'J165', 'J204', 'J243', 'J282', 'J321', 'J360']);
  const par = (m) => [`L${m}a`, `L${m}b`], filasDe = (parejas) => A.pegarAlineacion('E1', 'local', parejas).texto.split('\r\n');
  igual(filasDe([1, 2, 3, 4, 5, 6, 7].map(par)), [1, 2, 3, 4, 5, 6, 7].flatMap((m) => [`L${m}a\t${m}`, `L${m}b\t${m}`]));
  igual(filasDe([par(1), null, par(3), par(4), null, par(6), par(7)]), ['L1a\t1', 'L1b\t1', 'L3a\t3', 'L3b\t3', 'L4a\t4', 'L4b\t4', 'L6a\t6', 'L6b\t6', 'L7a\t7', 'L7b\t7', '\t', '\t', '\t', '\t']);
  igual(filasDe(Array(7).fill(null)), Array(14).fill('\t'));
  bien('pegar: los tantos en E8/E20/E32/E44 (una mesa sin decidir parte el bloque y nunca va en blanco) y cada alineación en J9, J48… J360, 14 filas con 7, 5 o ninguna pareja');
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 14).join('\n'), (e.stack || '').split('\n').find((l) => /probar_acta/.test(l))); process.exit(1); });
