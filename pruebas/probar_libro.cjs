// Prueba del LIBRO de varias hojas (assets/libro.js): la plantilla oficial para torneos externos (INSTRUCCIONES, TORNEO, PAREJAS, RESULTADOS) se entiende sin preguntar nada,
// y un libro de otra mesa con el detalle en una hoja y las parejas en otra se une por número de pareja y avisa de lo que no coincide. Todo INVENTADO y en memoria (pruebas/tabla_ejemplo.cjs).
// Uso: node pruebas/probar_libro.cjs [--escribir]   (con --escribir se guardan los casos de pruebas/oro/libro-*.json)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const XLSX = require('../assets/xlsx.mini.min.js');
const R = require('../assets/resumen.js');
const L = require('../assets/libro.js');
const DT = require('../assets/detector.js');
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
const DATOS = { datos: { nombre: 'Torneo de Ejemplo', fecha: '2026-10-12' } };
const analizar = (libro) => L.analizar(libro, XLSX);
const leer = (libro, opc) => L.leer(analizar(libro), { archivo: 'torneo_ejemplo.xlsx', ...opc });
const cods = (d) => [...d.vals, ...d.partidas.flatMap((p) => p.vals)].map((x) => x.cod + ':' + x.gravedad);
const puede = (d) => !d.lista.bloqueos.length && !/^No /.test(d.lista.publica);
const ultima = (d) => d.partidas[d.partidas.length - 1];
const nombres3 = (n, j) => T.E.nombres(n, 'n12')[j];
const grupoA = (d) => ultima(d).rs.grupos.A;
const clasDe = (d) => R.construir(ultima(d).rs, PUBLICADO).clasificacion;
// Las licencias ≤ 9999 se guardan como «46/ N» (ficticias): en un archivo público solo valen 46/ 9001 a 46/ 9999 o 90001 a 99999
const ficticias = (x) => (Array.isArray(x) ? x.map(ficticias) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, /^j[12]_licencia$/.test(k) && Number.isInteger(v) && v <= 9999 ? `46/ ${v}` : ficticias(v)])) : x);
const salida = (d) => ({ hay: d.lista.hay, faltan: d.lista.faltan, avisos: d.lista.avisos.map((x) => [x.cod, x.msg]), bloqueos: d.lista.bloqueos.map((x) => [x.cod, x.msg]), dudosos: d.dudosos.map((x) => [x.clave, x.texto]),
  publica: puede(d), json: ficticias(R.construir(ultima(d).rs, PUBLICADO)) });
// puestos que calcula el modelo (sin «Puesto final»), para escribirlos después en la plantilla
const puestosCalculados = () => Object.fromEntries(clasDe(leer(T.plantilla())).map((c) => [c.id, c.puesto]));

console.log('Plantilla oficial para torneos externos');
ok('se reconoce por los nombres de hoja y de columna y dice qué es cada hoja', () => {
  const an = analizar(T.plantilla());
  assert.strictEqual(an.plantilla, true);
  assert.deepStrictEqual(an.hojas.map((h) => [h.hoja, h.papel]), [['INSTRUCCIONES', 'instrucciones'], ['TORNEO', 'torneo'], ['PAREJAS', 'parejas'], ['RESULTADOS', 'resultados']]);
  assert.deepStrictEqual(an.torneo, { nombre: 'Torneo de Ejemplo', fecha: '2026-10-12', lugar: 'Club de Ejemplo', organizador: 'Organizador de Ejemplo', rondas: 3 });
});
ok('se publica sin preguntar nada: ni columnas, ni nombres, ni datos', () => {
  const d = leer(T.plantilla());
  assert.deepStrictEqual(cods(d), []);
  assert.deepStrictEqual([d.dudosos, d.diferencias], [[], []]);
  assert.strictEqual(puede(d), true);
  assert.strictEqual(d.partidas.length, 3);
  const rs = ultima(d).rs, json = R.construir(rs, PUBLICADO);
  assert.notStrictEqual(rs.final, false);
  assert.ok(json.clasificacion.length === 12 && grupoA(d).some((p) => p.pareja.includes('Aino Aomar Aorda')));
  assert.strictEqual(json.torneo.lugar, 'Club de Ejemplo');
  assert.strictEqual(json.torneo.organizador, 'Organizador de Ejemplo');
  contra('libro-plantilla', salida(d));
});
ok('se publican todas las rondas, cada una con su clasificación', () => {
  const d = leer(T.plantilla());
  assert.deepStrictEqual(d.partidas.map((p) => p.k), [1, 2, 3]);
  assert.strictEqual(R.construir(ultima(d).rs, PUBLICADO).torneo.estado, 'terminado');
});
ok('la clasificación sale de los tantos aunque no haya «Puesto final»', () => {
  const sin = leer(T.plantilla()), c = clasDe(sin);
  assert.deepStrictEqual(c.map((x) => x.puesto), c.map((_, i) => i + 1));
});
ok('«Puesto final» relleno y que coincide con lo calculado: sin aviso', () => {
  const d = leer(T.plantilla({ puestos: puestosCalculados() }));
  assert.deepStrictEqual(cods(d), []);
  assert.strictEqual(puede(d), true);
});
ok('«Puesto final» distinto: aviso con las parejas afectadas, no bloquea y manda el del organizador', () => {
  const p = puestosCalculados(), [a, b] = [Object.keys(p).find((k) => p[k] === 1), Object.keys(p).find((k) => p[k] === 2)];
  [p[a], p[b]] = [2, 1];
  const d = leer(T.plantilla({ puestos: p }));
  assert.deepStrictEqual(cods(d), ['T23:avisa']);
  assert.strictEqual(puede(d), true);
  assert.strictEqual(clasDe(d).find((x) => String(x.id) === a).puesto, 2);
  contra('libro-plantilla-puesto-distinto', salida(d));
});
ok('«Puesto final» con repetidos: aviso y se publica', () => {
  const p = puestosCalculados(); p[3] = 1; p[4] = 1;
  const d = leer(T.plantilla({ puestos: p }));
  assert.ok(cods(d).includes('T24:avisa') && puede(d));
});
ok('una pareja que descansa (rival vacío) no es un error', () => {
  const d = leer(T.plantilla({ descanso: true }));
  assert.deepStrictEqual(cods(d), []);
  assert.strictEqual(puede(d), true);
  assert.deepStrictEqual(d.descansos.map((x) => [x.k, x.num]), [[2, 11], [2, 5]]);
});
ok('una ronda a medias se publica «en juego»: la última no es la final', () => {
  const d = leer(T.plantilla({ aMedias: true }));
  assert.strictEqual(puede(d), true);
  assert.strictEqual(ultima(d).rs.final, false);
  assert.strictEqual(R.construir(ultima(d).rs, PUBLICADO).clasificacion.length, 12);
  contra('libro-plantilla-ronda-a-medias', salida(d));
});
ok('con menos rondas jugadas que las del dato «Número de rondas», la última no es la final', () => {
  const d = leer(T.plantilla({ total: 4 }));
  assert.strictEqual(puede(d), true);
  assert.strictEqual(ultima(d).rs.final, false);
});
ok('una pareja de RESULTADOS que no está en PAREJAS bloquea', () => {
  const d = leer(T.plantilla({ sinPareja: 7 }));
  assert.ok(cods(d).includes('T13:bloquea'));
  assert.strictEqual(puede(d), false);
});
ok('sin fecha del torneo se pide; no se inventa', () => {
  const d = leer(T.plantilla({ torneo: { 'Fecha (dd/mm/aaaa)': '' } }));
  assert.ok(cods(d).includes('T10:bloquea'));
  const e = leer(T.plantilla({ torneo: { 'Fecha (dd/mm/aaaa)': '' } }), { datos: { fecha: '2026-10-12' } });
  assert.strictEqual(puede(e), true);
});

console.log('Nombres de la plantilla: dudosos');
const NOMBRES_RAROS = (n, j) => (n === 3 && j === 0 ? 'Cino Ceda Comar Corda' : n === 4 && j === 1 ? 'Dino Dorda' : n === 5 && j === 0 ? 'Eino de la Eomar Eorda' : n === 6 && j === 1 ? 'Fino Fomar Forda Fada' : nombres3(n, j));
ok('con 2 palabras, con 3 o con partículas se parte solo; con 4 sin partículas no', () => {
  const d = leer(T.plantilla({ nombre: NOMBRES_RAROS }));
  assert.deepStrictEqual(d.dudosos.map((x) => x.clave), ['3-1', '6-2']);
  assert.ok(cods(d).includes('T12:bloquea') && !puede(d));
  assert.strictEqual(d.dudosos[0].opciones.length, 6);
  const j = d.modelo.parejas.find((p) => p.num === 4).jug[1], k = d.modelo.parejas.find((p) => p.num === 5).jug[0];
  assert.deepStrictEqual([j.nombre, j.apellido1, j.apellido2], ['Dino', 'Dorda', undefined]);
  assert.deepStrictEqual([k.nombre, k.apellido1, k.apellido2], ['Eino', 'de la Eomar', 'Eorda']);
});
ok('nada se publica hasta resolverlos; al elegir cómo partir, se publica con esa elección', () => {
  const partes = { '3-1': [2, 1], '6-2': [1, 2] };
  const d = leer(T.plantilla({ nombre: NOMBRES_RAROS }), { partes });
  assert.deepStrictEqual(d.dudosos, []);
  assert.strictEqual(puede(d), true);
  const a = d.modelo.parejas.find((p) => p.num === 3).jug[0], b = d.modelo.parejas.find((p) => p.num === 6).jug[1];
  assert.deepStrictEqual([a.nombre, a.apellido1, a.apellido2], ['Cino Ceda', 'Comar', 'Corda']);
  assert.deepStrictEqual([b.nombre, b.apellido1, b.apellido2], ['Fino', 'Fomar Forda', 'Fada']);
  assert.ok(grupoA(d).some((p) => p.pareja.includes('Cino Ceda Comar Corda')));
  // lo que se guarda en pruebas/oro lleva solo nombres con la misma inicial (sin partículas): el caso de «de la» ya se ha comprobado arriba
  const sinParticula = (n, j) => (n === 5 && j === 0 ? nombres3(5, 0) : NOMBRES_RAROS(n, j));
  contra('libro-plantilla-nombres-dudosos', { dudososAntes: leer(T.plantilla({ nombre: sinParticula })).dudosos.map((x) => [x.clave, x.texto, x.opciones.length]), ...salida(leer(T.plantilla({ nombre: sinParticula }), { partes })) });
});
ok('«el resto igual» copia la elección a los otros dudosos con las mismas palabras', () => {
  const d = leer(T.plantilla({ nombre: (n, j) => (n <= 3 && j === 0 ? 'Aino Aomar Aorda Aada' : n === 4 && j === 0 ? 'Dino Dorda Domar' : nombres3(n, j)) }));
  assert.deepStrictEqual(d.dudosos.map((x) => x.clave), ['1-1', '2-1', '3-1']);
  const partes = L.restoIgual(d.dudosos, { '1-1': [1, 2] }, '1-1');
  assert.deepStrictEqual(partes, { '1-1': [1, 2], '2-1': [1, 2], '3-1': [1, 2] });
  assert.deepStrictEqual(L.restoIgual(d.dudosos, { '1-1': [1, 2], '2-1': [2, 1] }, '1-1'), { '1-1': [1, 2], '2-1': [2, 1], '3-1': [1, 2] });
  assert.strictEqual(puede(leer(T.plantilla({ nombre: (n, j) => (n <= 3 && j === 0 ? 'Aino Aomar Aorda Aada' : nombres3(n, j)) }), { partes })), true);
});
ok('un nombre de una sola palabra sigue bloqueando', () => {
  const d = leer(T.plantilla({ nombre: (n, j) => (n === 2 && j === 1 ? 'Bino' : nombres3(n, j)) }));
  assert.ok(cods(d).includes('T07:bloquea') && !puede(d));
});

console.log('Libro de otra mesa: varias hojas');
ok('detalle en una hoja y jugadores en otra: se unen por número de pareja y la hoja de notas se nombra como ignorada', () => {
  const an = analizar(T.libroVarios());
  assert.strictEqual(an.plantilla, false);
  assert.deepStrictEqual(an.hojas.map((h) => [h.hoja, h.papel]), [['Detalle', 'detalles'], ['Jugadores', 'jugadores'], ['Notas', 'otra']]);
  const d = L.leer(an, DATOS);
  assert.deepStrictEqual(d.diferencias, []);
  assert.strictEqual(d.partidas.length, 3);
  assert.strictEqual(d.nNombres, 12);
  assert.strictEqual(d.hayLicencias, true);
  assert.ok(grupoA(d).some((p) => p.pareja.includes('Aino Aomar Aorda')));
  contra('libro-varias-hojas', salida(d));
});
ok('una hoja con una fila por jugador también se une', () => {
  const an = analizar(T.libroVarios({ formaJug: 'jugador' }));
  assert.deepStrictEqual(an.hojas.map((h) => h.papel), ['detalles', 'jugadores', 'otra']);
  const d = L.leer(an, DATOS);
  assert.deepStrictEqual([d.nNombres, d.diferencias.length], [12, 0]);
  assert.ok(grupoA(d).some((p) => p.pareja === 'Aino Aomar Aorda - Bino Bomar Borda'));
});
ok('una hoja con el puesto final de cada pareja es la clasificación: manda sobre lo calculado y avisa si no coincide', () => {
  const calc = Object.fromEntries(clasDe(L.leer(analizar(T.libroVarios()), DATOS)).map((c) => [c.id, c.puesto]));
  const igual = L.leer(analizar(T.libroVarios({ puestos: calc })), DATOS);
  assert.deepStrictEqual(analizar(T.libroVarios({ puestos: calc })).hojas.map((h) => h.papel), ['detalles', 'clasificacion', 'otra']);
  assert.deepStrictEqual(cods(igual), []);
  const p = { ...calc }; [p[1], p[2]] = [p[2], p[1]];
  const otro = L.leer(analizar(T.libroVarios({ puestos: p })), DATOS);
  assert.deepStrictEqual(cods(otro), ['T23:avisa']);
  assert.ok(puede(otro));
  assert.strictEqual(clasDe(otro).find((c) => c.id === 1).puesto, p[1]);
});
ok('sin licencias en la hoja: se publica y falta la licencia en «qué falta»', () => {
  const d = L.leer(analizar(T.libroVarios({ conLic: false })), DATOS);
  assert.strictEqual(puede(d), true);
  assert.strictEqual(d.hayLicencias, false);
});
ok('dos fuentes que no coinciden: se enseñan, no se publica hasta elegir y se publica lo elegido', () => {
  const libro = T.libroVarios({ cambia: [5, 0, 'Iino Iomar Iada'] });
  // el detalle trae un nombre y la otra hoja otro: se pone el nombre también en el detalle
  libro.Sheets.Detalle = XLSX.utils.aoa_to_sheet([['Dorsal', 'Ronda', 'Mesa', 'Tantos a favor', 'Tantos en contra', 'Jugador 1', 'Jugador 2'], ...T.filasPP().map((f) => [...f.slice(0, 5), T.E.nombres(f[0], 'n12')[0], T.E.nombres(f[0], 'n12')[1]])]);
  const an = analizar(libro), d = L.leer(an, DATOS);
  assert.deepStrictEqual(d.diferencias.map((x) => [x.clave, x.a.fuente, x.a.valor, x.b.fuente, x.b.valor]), [['5:n1', 'Detalle', 'Iino Iomar Iorda', 'Jugadores', 'Iino Iomar Iada']]);
  assert.ok(cods(d).includes('T30:bloquea') && !puede(d));
  const b = L.leer(an, { ...DATOS, decisiones: { '5:n1': 'b' } });
  assert.ok(puede(b) && !b.diferencias.length);
  assert.ok(grupoA(b).some((p) => p.pareja.startsWith('Iino Iomar Iada')));
  assert.ok(grupoA(L.leer(an, { ...DATOS, decisiones: { '5:n1': 'a' } })).some((p) => p.pareja.startsWith('Iino Iomar Iorda')));
});
ok('un libro con una sola tabla no es un libro: sigue por la tarjeta de una tabla', () => {
  assert.strictEqual(L.reconocer(T.libro(T.CAB_PP, T.filasPP()), XLSX), null);
  assert.strictEqual(L.reconocer(T.libroVarios({ extra: false }), XLSX).tipo, 'libro');
  assert.strictEqual(L.reconocer(T.plantilla(), XLSX).tipo, 'libro');
});
ok('un libro de una sola tabla se sigue leyendo igual que antes (DT.reconocer)', () => {
  assert.ok(DT.reconocer(T.libro(T.CAB_PP, T.filasPP()), XLSX));
});

console.log(`\n${hechos} bien, ${fallos} mal`);
process.exit(fallos ? 1 : 0);
