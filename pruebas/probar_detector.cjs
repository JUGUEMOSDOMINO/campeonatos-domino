// Prueba del DETECTOR de tablas (assets/detector.js): entiende un Excel con columnas de otros nombres, desordenadas, de una fila por mesa, por pareja y partida o por pareja,
// dice qué tiene y qué falta, y lo deja en el modelo común (assets/modelo.js). Todo INVENTADO y en memoria (pruebas/tabla_ejemplo.cjs). Los casos de la plantilla real
// (a a e) están guardados en pruebas/oro/tabla-*.json (se regeneran con --escribir). Uso: node pruebas/probar_detector.cjs [--escribir]
const assert = require('assert');
const fs = require('fs'), path = require('path');
const XLSX = require('../assets/xlsx.mini.min.js');
const R = require('../assets/resumen.js');
const DT = require('../assets/detector.js');
const MO = require('../assets/modelo.js');
const T = require('./tabla_ejemplo.cjs');

const ESCRIBIR = process.argv.includes('--escribir'), ORO = path.join(__dirname, 'oro');
let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };
const ordenado = (x) => (Array.isArray(x) ? x.map(ordenado) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordenado(x[k])])) : x);
const contra = (nombre, obtenido) => {
  const f = path.join(ORO, nombre + '.json'), t = JSON.stringify(ordenado(obtenido), null, 1) + '\n';
  if (ESCRIBIR) { fs.mkdirSync(ORO, { recursive: true }); fs.writeFileSync(f, t); return; }
  assert.ok(fs.existsSync(f), `falta pruebas/oro/${nombre}.json (se crea con --escribir)`);
  const a = fs.readFileSync(f, 'utf8').split('\n'), b = t.split('\n'); let i = 0; while (a[i] === b[i] && i < a.length) i++;
  assert.ok(i >= a.length, `${nombre}: distinto desde la línea ${i + 1}\n  guardado: ${a[i]}\n  ahora:    ${b[i]}`);
};
const PUBLICADO = '2027-01-01T00:00:00Z';
const DATOS = { datos: { nombre: 'Torneo de Ejemplo', fecha: '2026-10-12' } };      // las tablas por mesa no traen el nombre ni la fecha: los escribe la mesa

const tabla = (cab, filas) => DT.tablas(T.libro(cab, filas), XLSX)[0];
const detectar = (cab, filas) => DT.detectar(tabla(cab, filas));
const leer = (cab, filas, opc) => { const t = tabla(cab, filas); return DT.leer(t, DT.asignacion(DT.detectar(t)), { archivo: 'torneo_ejemplo.xlsx', ...opc }); };
const cods = (v) => v.map((x) => x.cod + ':' + x.gravedad);
const todos = (d) => [...d.vals, ...d.partidas.flatMap((p) => p.vals)];
const ultima = (d) => d.partidas[d.partidas.length - 1];
const oro = (n) => JSON.parse(fs.readFileSync(path.join(ORO, n + '.json'), 'utf8'));
// la clasificación tras la ronda 3 que publica el Excel de Access con las mismas rondas (pruebas/oro): id → puesto, ganadas, a favor, en contra, diferencia
const CLAS3 = oro('detalle-sin-nombres').partidas[2].json.clasificacion.map((c) => ({ puesto: c.puesto, id: c.id, gan: c.gan, tf: c.tf, tc: c.tc, dt: c.dt }));
const sinPuesto = (c) => c.map(({ id, gan, tf, tc, dt }) => ({ id, gan, tf, tc, dt })).sort((a, b) => a.id - b.id);
const clasDe = (d) => R.construir(ultima(d).rs, PUBLICADO).clasificacion.map((c) => ({ puesto: c.puesto, id: c.id, gan: c.gan, tf: c.tf, tc: c.tc, dt: c.dt }));
const salida = (d) => { const rs = ultima(d).rs; return { forma: d.forma, hay: d.lista.hay, faltan: d.lista.faltan, avisos: d.lista.avisos.map((x) => [x.cod, x.msg]), bloqueos: d.lista.bloqueos.map((x) => [x.cod, x.msg]),
  publica: d.lista.publica, vals: R.validar(rs, {}).map((x) => [x.cod, x.gravedad, x.msg]), json: R.construir(rs, PUBLICADO) }; };

console.log('Detectar: forma de las filas y qué es cada columna');
ok('una fila por mesa con las dos parejas (la hoja RESULTADOS sola): se entiende sin preguntar', () => {
  const d = detectar(T.CAB_MESA, T.MESAS);
  assert.strictEqual(d.forma, 'mesa'); assert.strictEqual(d.seguro, true); assert.deepStrictEqual(d.pendientes, []);
  assert.deepStrictEqual(Object.fromEntries(Object.entries(DT.asignacion(d)).filter(([, c]) => c >= 0)), { partida: 0, mesa: 1, pareja: 2, tantos: 3, rival: 4, tantosRival: 5 });
});
ok('la misma tabla con otros títulos y en otro orden', () => {
  const cab = ['Contrincante', 'Puntos del contrincante', 'Turno', 'Equipo', 'Tablero', 'Puntos'], orden = [4, 5, 0, 2, 1, 3];
  const filas = T.MESAS.map((f) => [f[4], f[5], f[0], f[2], f[1], f[3]]);
  const d = detectar(cab, filas);
  assert.strictEqual(d.forma, 'mesa'); assert.strictEqual(d.seguro, true, 'pendientes: ' + d.pendientes);
  assert.deepStrictEqual(DT.asignacion(d), { partida: 2, mesa: 4, pareja: 3, tantos: 5, rival: 0, tantosRival: 1 }, JSON.stringify(orden));
});
ok('una fila por pareja y partida, con otros nombres y desordenada', () => {
  const [cab, filas] = T.mover(T.CAB_PP, T.filasPP(), [6, 5, 0, 3, 4, 1, 2, 8, 7, 9, 10, 11]);
  const d = detectar(cab, filas);
  assert.strictEqual(d.forma, 'pareja-partida'); assert.strictEqual(d.seguro, true, 'pendientes: ' + d.pendientes);
  const a = DT.asignacion(d), n = (t) => cab.indexOf(t);
  assert.deepStrictEqual([a.pareja, a.partida, a.mesa, a.tantos, a.tantosContra, a.jugador1, a.licencia1, a.jugador2, a.licencia2, a.sorteo], ['Dorsal', 'Ronda', 'Mesa', 'Tantos a favor', 'Tantos en contra', 'Jugador 1', 'Licencia 1', 'Jugador 2', 'Licencia 2', 'Sorteo'].map(n));
});
ok('una fila por pareja (clasificación): se reconoce y da lo mismo que «¿Dónde está cada dato?»', () => {
  const cab = ['Equipo', 'Jugador A', 'Lic. A', 'Jugador B', 'Lic. B', 'Cat', 'Victorias', 'Derrotas', 'Tantos a favor', 'Tantos en contra', 'Saldo'];
  const filas = [[5, 'Aino Aomar Aorda', '46/9001', 'Bino Bomar Borda', '46/9002', 'A', 6, 1, 2100, 600, 1500], [3, 'Cino Comar', '46/9003', 'Dino Domar Dorda', '', 'A', 5, 2, 1994, 4094, -2100],
    [7, 'Eino Eomar Eorda', '', 'Fino Fomar Forda', '46/9005', 'A', 4, 3, 1200, 1188, 12], [12, 'Gino Gomar', '46/9006', 'Hino Homar', '46/9007', 'B', 3, 0, 900, 420, 480]];
  const d = detectar(cab, filas), a = DT.asignacion(d);
  assert.strictEqual(d.forma, 'pareja');
  assert.deepStrictEqual([a.pareja, a.jugador1, a.licencia1, a.jugador2, a.licencia2, a.grupo, a.ganadas, a.perdidas, a.tantos, a.tantosContra, a.dif], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
ok('una fila por jugador (número de pareja, nombre, licencia)', () => {
  const filas = [1, 2, 3, 4].flatMap((n) => T.E.nombres(n, 'n12').map((x, i) => [n, x, 90001 + 2 * n - 2 + i]));
  const d = detectar(['Pareja', 'Jugador', 'Licencia'], filas);
  assert.strictEqual(d.forma, 'jugador');
});
ok('títulos sin sentido: no decide nada, deja marcado lo que sabe (con menos de 0,8) y la mesa dice la forma y las columnas', () => {
  const t = tabla(['A', 'B', 'C', 'D', 'E', 'F'], T.MESAS), d = DT.detectar(t);
  assert.strictEqual(d.forma, null); assert.strictEqual(d.seguro, false); assert.deepStrictEqual(DT.asignacion(d), {});
  assert.ok(Object.values(d.roles).every((r) => r.conf < 0.8), 'con solo la forma de los valores nunca llega a 0,8');
  const r = DT.leer(t, { partida: 0, mesa: 1, pareja: 2, tantos: 3, rival: 4, tantosRival: 5 }, { forma: 'mesa', ...DATOS });
  assert.deepStrictEqual([r.partidas.length, r.nParejas, r.vals.filter((x) => x.gravedad === 'bloquea')], [3, 12, []]);
});
ok('si falta decir una columna que hace falta, bloquea y lo dice', () => {
  const r = DT.leer(tabla(T.CAB_MESA, T.MESAS), { partida: 0, pareja: 2, tantos: 3 }, { forma: 'mesa', ...DATOS });
  assert.deepStrictEqual(r.partidas, []); assert.ok(r.lista.bloqueos.some((x) => x.cod === 'T11' && /pareja rival/.test(x.msg)), JSON.stringify(r.lista.bloqueos));
});
ok('dos columnas que valen para lo mismo: pregunta cuál es', () => {
  const cab = ['Ronda', 'Mesa', 'Pareja', 'Tantos', 'Tantos', 'Pareja rival', 'Tantos rival'];
  const d = detectar(cab, T.MESAS.map((f) => [f[0], f[1], f[2], f[3], f[3], f[4], f[5]]));
  assert.strictEqual(d.seguro, false); assert.ok(d.pendientes.includes('tantos'));
});
ok('un archivo que no es de un torneo no se confunde', () => {
  const d = detectar(['Nombre', 'Correo', 'Ciudad'], [['Ana', 'a@x.es', 'Valencia'], ['Pau', 'p@x.es', 'Alzira'], ['Eva', 'e@x.es', 'Cullera']]);
  assert.strictEqual(d.forma, null);
});

console.log('Leer: lo que entra en el modelo y lo que se publicaría');
ok('RESULTADOS sola: 3 rondas, 12 parejas «Pareja N», incompleto, y las mismas ganadas, tantos y diferencia que el Excel de Access', () => {
  const d = leer(T.CAB_MESA, T.MESAS, DATOS);
  assert.deepStrictEqual(d.partidas.map((p) => p.k), [1, 2, 3]); assert.strictEqual(d.nParejas, 12); assert.strictEqual(d.incompleto, true);
  assert.deepStrictEqual(todos(d).filter((x) => x.gravedad === 'bloquea'), []);
  assert.deepStrictEqual(sinPuesto(clasDe(d)), sinPuesto(CLAS3));
  assert.strictEqual(R.construir(ultima(d).rs, PUBLICADO).participantes[3].j1_nombre, null);
  assert.ok(d.lista.faltan.some((x) => /nombres de las 12 parejas/.test(x.texto) && x.gravedad === 'info'), JSON.stringify(d.lista.faltan));
});
ok('con la columna de sorteo, la clasificación es la misma que la del Excel de Access (puesto a puesto)', () => {
  assert.deepStrictEqual(clasDe(leer(T.CAB_PP, T.filasPP())), CLAS3);
});
ok('por pareja y partida con otros nombres y desordenada: nombres «Nombre Apellido1 Apellido2» y licencias', () => {
  const [cab, filas] = T.mover(T.CAB_PP, T.filasPP(), [6, 5, 0, 3, 4, 1, 2, 8, 7, 9, 10, 11]);
  const d = leer(cab, filas), j = R.construir(ultima(d).rs, PUBLICADO), p = j.participantes[0];
  assert.deepStrictEqual([d.incompleto, d.nParejas, d.datos.nombre, d.datos.fecha], [false, 12, 'Torneo de Ejemplo', '2026-10-12']);
  assert.deepStrictEqual([p.j1_nombre, p.j1_apellido1, p.j1_apellido2, p.j2_nombre, p.j2_apellido1, p.j2_apellido2, p.j1_licencia, p.j2_licencia], ['Aino', 'Aomar', 'Aorda', 'Bino', 'Bomar', 'Borda', 90001, 90002]);
  assert.strictEqual(j.version, '1.2'); assert.strictEqual(j.emparejamientos.length, 6);
  assert.deepStrictEqual(todos(d).filter((x) => x.gravedad === 'bloquea'), []);
});
ok('nombres a medias: las parejas sin nombre salen como «Pareja N», el torneo queda incompleto y no bloquea', () => {
  const d = leer(T.CAB_PP, T.filasPP({ fila: (f) => ([4, 9, 12].includes(f[0]) ? f.map((x, i) => ([5, 6, 7, 8].includes(i) ? '' : x)) : f) }));
  assert.deepStrictEqual([d.incompleto, d.sinNombre], [true, [4, 9, 12]]);
  assert.deepStrictEqual(todos(d).filter((x) => x.gravedad === 'bloquea'), []);
  const j = R.construir(ultima(d).rs, PUBLICADO);
  assert.deepStrictEqual([j.participantes[3].j1_nombre, j.participantes[3].corto], [null, 'Pareja 4']);
  assert.ok(d.lista.faltan.some((x) => /nombres de 3 parejas/.test(x.texto)));
});
ok('sin nombres y sin licencias (solo números de pareja): se publica la clasificación y las mesas', () => {
  const d = leer(T.CAB_MESA, T.MESAS, DATOS), j = R.construir(ultima(d).rs, PUBLICADO);
  assert.strictEqual(j.emparejamientos.length, 6); assert.strictEqual(j.version, '1.0');
  assert.ok(/INCOMPLETO/.test(d.lista.publica) && /Pareja N/.test(d.lista.publica), d.lista.publica);
});
ok('desempate: ganadas, diferencia, tantos a favor y después el orden de la ronda anterior (primera ronda: número de pareja)', () => {
  // R1: 1 gana a 2 y 3 gana a 4 → 1, 3, 2, 4. R2: 4 gana a 1 y 2 gana a 3 → las cuatro quedan igualadas: manda el orden anterior (1, 3, 2, 4), no el número.
  const filas = [[1, 1, 1, 300, 2, 200], [1, 2, 3, 300, 4, 200], [2, 1, 4, 300, 1, 200], [2, 2, 2, 300, 3, 200]];
  const d = leer(T.CAB_MESA, filas, DATOS);
  assert.deepStrictEqual(R.construir(d.partidas[0].rs, PUBLICADO).clasificacion.map((c) => c.id), [1, 3, 2, 4]);
  assert.deepStrictEqual(clasDe(d).map((c) => c.id), [1, 3, 2, 4]);
});
ok('un descanso (rival vacío) cuenta como ganada, sin inventar tantos', () => {
  const filas = [[1, 1, 1, 300, 2, 100], [1, 2, 3, null, null, null], [2, 1, 3, 300, 1, 100], [2, 2, 2, null, null, null]];
  const d = leer(T.CAB_MESA, filas, DATOS), c = Object.fromEntries(clasDe(d).map((x) => [x.id, x]));
  assert.deepStrictEqual([c[3].gan, c[3].tf, c[3].tc, c[2].gan, c[2].tf], [2, 300, 100, 1, 100]);
  assert.deepStrictEqual(d.descansos, [{ k: 1, num: 3 }, { k: 2, num: 2 }]);
});
ok('una ronda a medias (mesas sin tantos): no cuentan, y el torneo se publica «en juego»', () => {
  const filas = [...T.MESAS.slice(0, 6), ...T.MESAS.slice(6, 9), ...T.MESAS.slice(9, 12).map((f) => [f[0], f[1], f[2], null, f[4], null])];
  const d = leer(T.CAB_MESA, filas, DATOS), rs = ultima(d).rs;
  assert.strictEqual(rs.final, false); assert.strictEqual(R.construir(rs, PUBLICADO).torneo.estado, 'en_juego');
  assert.ok(d.lista.faltan.some((x) => /sin resultado/.test(x.texto)), JSON.stringify(d.lista.faltan));
  assert.deepStrictEqual(todos(d).filter((x) => x.gravedad === 'bloquea'), []);
});
ok('licencia: un entero de 1 a 999999 o NN/NNNN (V21 de contrato.js); fuera de eso bloquea', () => {
  const con = (l) => leer(T.CAB_PP, T.filasPP({ fila: (f) => { if (f[0] === 1) f[6] = l; } }));
  for (const l of [1, 90001, 999999, '90001', '46/9001']) assert.deepStrictEqual(todos(con(l)).filter((x) => x.gravedad === 'bloquea'), [], String(l));
  assert.strictEqual(R.construir(ultima(con(90001)).rs, PUBLICADO).participantes[0].j1_licencia, 90001);
  for (const l of [1000000, 0, '12ab', '6551234567']) assert.ok(todos(con(l)).some((x) => x.gravedad === 'bloquea'), String(l));
});

console.log('Qué bloquea y qué solo avisa');
ok('una pareja dos veces en la misma ronda BLOQUEA', () => {
  const d = leer(T.CAB_MESA, [...T.MESAS, [1, 7, 5, 300, 9, 100]], DATOS);
  assert.ok(cods(todos(d)).some((c) => /^T02:bloquea/.test(c)), cods(todos(d)).join());
  assert.ok(d.lista.bloqueos.some((x) => /pareja 5.*ronda 1/i.test(x.msg)));
});
ok('el nombre del archivo es público: si lleva un teléfono, un correo o cifras largas no se usa y se pide el nombre', () => {
  for (const archivo of ['torneo 646 12 34 56.xlsx', 'torneo_ana@correo.es.xlsx', 'torneo_123456789012.xlsx']) {
    const d = leer(T.CAB_MESA, T.MESAS, { archivo, datos: { fecha: '2026-10-12' } });
    assert.ok(d.lista.bloqueos.some((x) => x.cod === 'T27'), archivo);
    assert.strictEqual(d.modelo.datos.nombre, null, archivo);
    assert.ok(!d.lista.avisos.some((x) => x.cod === 'T26'), archivo);
    assert.strictEqual(leer(T.CAB_MESA, T.MESAS, { archivo, datos: { fecha: '2026-10-12', nombre: 'Torneo de Ejemplo' } }).lista.bloqueos.length, 0, 'si la mesa escribe el nombre, se publica');
  }
  const d = leer(T.CAB_MESA, T.MESAS, { archivo: 'torneo_20261012_final.xlsx', datos: { fecha: '2026-10-12' } });
  assert.ok(d.modelo.datos.nombre && d.lista.avisos.some((x) => x.cod === 'T26') && !d.lista.bloqueos.length, 'una fecha en el nombre no es un dato personal');
});
ok('una ronda que falta en medio BLOQUEA; tantos que no son números BLOQUEAN', () => {
  assert.ok(todos(leer(T.CAB_MESA, T.MESAS.filter((f) => f[0] !== 2), DATOS)).some((x) => x.gravedad === 'bloquea' && /ronda 2/i.test(x.msg)));
  assert.ok(todos(leer(T.CAB_MESA, T.MESAS.map((f, i) => (i === 3 ? [f[0], f[1], f[2], 'tres', f[4], f[5]] : f)), DATOS)).some((x) => x.gravedad === 'bloquea'));
});
ok('los tantos de las dos filas de una mesa que no se cruzan: aviso, no bloquea', () => {
  const d = leer(T.CAB_PP, T.filasPP({ fila: (f, x) => { if (x.k === 1 && x.m === 1 && f[0] === 2) f[4] = 90; } }));
  assert.ok(cods(d.lista.avisos).some((c) => /^T21/.test(c)), cods(d.lista.avisos).join()); assert.deepStrictEqual(d.lista.bloqueos, []);
});

console.log('Casos de la plantilla real (a a e), guardados en pruebas/oro/tabla-*.json');
const conPuestos = (cambia) => T.filasPP({ fila: (f) => { f[12] = CLAS3.find((c) => c.id === f[0]).puesto; if (cambia) cambia(f); } });
ok('a) la licencia de UN jugador vacía: se acepta y sale en «qué falta» como aviso', () => {
  const d = leer(T.CAB_PP, T.filasPP({ fila: (f) => { if (f[0] === 5) f[8] = ''; } }));
  assert.deepStrictEqual(d.lista.bloqueos, []);
  assert.ok(d.lista.faltan.some((x) => x.gravedad === 'avisa' && /pareja 5/.test(x.texto) && /licencia/.test(x.texto)), JSON.stringify(d.lista.faltan));
  assert.ok(!d.lista.faltan.some((x) => x.gravedad === 'avisa' && /pareja (?!5\b)/.test(x.texto)));
  contra('tabla-a-licencia-vacia', salida(d));
});
ok('b) el ganador por debajo de 300 (cierre por tiempo): se acepta, sin aviso y sin mirar el rango de los tantos', () => {
  const d = leer(T.CAB_PP, T.filasPP({ fila: (f, x) => { if (x.k === 1 && x.m === 2 && f[0] === 3) f[3] = 120; if (x.k === 1 && x.m === 2 && f[0] === 4) f[4] = 120; } }));
  assert.deepStrictEqual([d.lista.avisos, d.lista.bloqueos, todos(d)], [[], [], []]);
  assert.ok(!/tiempo|300/.test(JSON.stringify(d.lista)), 'ninguna frase habla de 300 ni de tiempo');
  contra('tabla-b-por-tiempo', salida(d));
});
ok('c) parejas que se enfrentan dos veces: se acepta, sin aviso (y la repetida en la misma ronda sigue bloqueando)', () => {
  const d = leer(T.CAB_PP, T.filasPP());      // en la ronda 3 la 3 y la 7 se vuelven a ver
  assert.deepStrictEqual([d.lista.avisos, d.lista.bloqueos], [[], []]); assert.ok(!/repet|otra vez|dos veces/.test(JSON.stringify(d.lista)));
  contra('tabla-c-rivales-repetidos', salida(d));
});
ok('d) «Puesto final» en todas las parejas y coincide con lo calculado: sin aviso', () => {
  const d = leer(T.CAB_PP, conPuestos());
  assert.deepStrictEqual([d.lista.avisos, d.lista.bloqueos], [[], []]); assert.deepStrictEqual(clasDe(d), CLAS3);
  contra('tabla-d-puesto-final-coincide', salida(d));
});
ok('d) «Puesto final» que NO coincide en alguna pareja: aviso con las parejas, no bloquea, y se publica el puesto del organizador', () => {
  const por = (id) => CLAS3.find((c) => c.id === id).puesto, a = CLAS3[0].id, b = CLAS3[1].id;
  const d = leer(T.CAB_PP, conPuestos((f) => { if (f[0] === a) f[12] = por(b); if (f[0] === b) f[12] = por(a); }));
  assert.deepStrictEqual(d.lista.bloqueos, []);
  const av = d.lista.avisos.filter((x) => x.cod === 'T23'); assert.strictEqual(av.length, 1);
  assert.ok(new RegExp(`parejas? .*${a}.*${b}|parejas? .*${b}.*${a}`).test(av[0].msg), av[0].msg);
  assert.deepStrictEqual(clasDe(d).slice(0, 2).map((c) => c.id), [b, a]);
  contra('tabla-d-puesto-final-distinto', salida(d));
});
ok('d) «Puesto final» con puestos repetidos o huecos: aviso; a medias (solo algunas parejas): se calcula y se avisa', () => {
  const rep = leer(T.CAB_PP, conPuestos((f) => { if (f[0] === 7) f[12] = 1; }));
  assert.ok(rep.lista.avisos.some((x) => x.cod === 'T24'), cods(rep.lista.avisos).join()); assert.deepStrictEqual(rep.lista.bloqueos, []);
  const med = leer(T.CAB_PP, conPuestos((f) => { if (f[0] > 6) f[12] = null; }));
  assert.ok(med.lista.avisos.some((x) => x.cod === 'T25')); assert.deepStrictEqual(clasDe(med), CLAS3);
});
ok('e) «Lugar» y «Organizador» vacíos: opcionales, ni aviso ni falta. La fecha que el archivo no trae no se inventa: se pide', () => {
  const d = leer(T.CAB_MESA, T.MESAS, DATOS);
  assert.ok(!/lugar|organizador/i.test(JSON.stringify([d.lista, d.vals]))); assert.deepStrictEqual(d.lista.avisos, []);
  assert.ok(R.validar(ultima(d).rs, {}).every((x) => x.gravedad !== 'avisa' || !/lugar|organizador/i.test(x.msg)), 'RS.validar tampoco avisa del lugar ni del organizador');
  const sin = leer(T.CAB_MESA, T.MESAS, { datos: { nombre: 'Torneo de Ejemplo' } });
  assert.ok(sin.lista.bloqueos.some((x) => x.cod === 'T10' && /fecha/.test(x.msg)), 'sin fecha, T10');
  contra('tabla-e-sin-lugar-ni-organizador', salida(d));
});

console.log(`\n${hechos} bien, ${fallos} mal${ESCRIBIR ? ' (guardados en pruebas/oro/)' : ''}`);
process.exit(fallos ? 1 : 0);
