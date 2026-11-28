// Prueba de «¿Dónde está cada dato?» con un Excel de Access INVENTADO cuyas columnas se llaman de otra forma o van en otro orden (assets/columnas.js).
// Lo que sale con la asignación tiene que ser lo mismo que lee clasifaccess.js del archivo con las columnas de siempre. Los valores esperados están escritos a mano.
// El caso del PDF está en probar_pdf.cjs. Uso: node pruebas/probar_columnas.cjs
const assert = require('assert');
const XLSX = require('../assets/xlsx.mini.min.js');
const R = require('../assets/resumen.js');
const A = require('../assets/clasifaccess.js');
const C = require('../assets/columnas.js');

let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };

const CAB = ['DET_TORNEO', 'TOR_NOMBRE', 'TOR_LOGO1', 'TOR_LOGO2', 'DET_GRUPO', 'SumaDeDET_GANADAS', 'SumaDeDET_PERDIDAS', 'SumaDeDET_DIFERENCIA', 'SumaDeDET_PUNTOSF',
  'SumaDeDET_PUNTOSC', 'PrimeroDeDET_ALEATORIO', 'DET_PAREJA', 'JUGADORES.JUG_LICENCIA', 'PT_JUGADOR1', 'JUGADORES_1.JUG_LICENCIA', 'PT_JUGADOR2'];
const SERIE = 46307;                                   // 12/10/2026
const f = (g, gan, per, dif, pf, pc, n, l1, n1, l2, n2) => [SERIE, 'Torneo de Ejemplo - Villa Inventada', 'EJE', null, g, gan, per, dif, pf, pc, 1712289161, n, l1, n1, l2, n2];
const A1 = f('A', 6, 1, 1500, 2100, 600, 5, '46/0921', 'Ana Roig Mas', '46/0922', 'Pau Vidal Soler');
const A2 = f('A', 5, 2, -2100, 1994, 4094, 3, '46/0923', 'Marta Puig', '', 'Toni Serra Vila');
const A3 = f('A', 4, 3, 12, 1200, 1188, 7, '02/xxxx', 'Rosa Mas Gil', '46/0925', 'Vicent Vila Pons');
const B1 = f('B', 3, 0, 480, 900, 420, 12, '46/0926', 'Nuria Pons', '46/0927', 'Albert Mora');
const B2 = f('B', 2, 1, -5, 700, 705, 14, null, 'Elena Roca', '30/xxxx', 'Hugo Sanz Vila');
const RELLENO = f('B', 0, 7, -2100, 0, 2100, 43, '46/xxxx', 'XXX XXX', '46/xxxx', 'ZZZ ZZZ');
const base = [A1, A2, A3, B1, B2];
const libro = (filas, cab = CAB, hoja = 'PX_05_Clasificacion_Exportar') => ({ SheetNames: [hoja], Sheets: { [hoja]: XLSX.utils.aoa_to_sheet([cab, ...filas]) } });
const sinGeo = (r) => r.map((x) => { const { _donde, _ref, _hoja, ...resto } = x; return resto; });

// Las mismas columnas con otros títulos y en otro orden (la fecha y el nombre del torneo, al final)
const ORDEN = [11, 13, 12, 15, 14, 4, 5, 6, 8, 9, 7, 1, 0];           // posiciones de CAB, en el orden nuevo
const CAB2 = ['Equipo', 'Jugador A', 'Lic. A', 'Jugador B', 'Lic. B', 'Cat', 'Victorias', 'Derrotas', 'Tantos a favor', 'Tantos en contra', 'Saldo', 'Torneo', 'Fecha'];
const movidas = base.map((x) => ORDEN.map((i) => x[i]));
const ASIG = { puesto: -1, num: 0, jug: null, j1: 1, j2: 3, grupo: 5, pg: 6, pp: 7, dif: 10, pf: 8, pc: 9, lic1: 2, lic2: 4 };
const tabla = (filas = movidas) => C.tablaExcel(libro(filas, CAB2, 'Clasificacion'), XLSX);
const igual = A.leer(libro(base), XLSX);

console.log('Reconocer la tabla');
ok('un Excel con columnas renombradas y en otro orden no lo lee clasifaccess (cuando la hoja se llama igual), pero sí se reconoce como tabla', () => {
  const r = A.leer(libro(movidas, CAB2), XLSX);
  assert.ok(r.estructura.length > 0);
  const t = C.tablaExcel(libro(movidas, CAB2), XLSX);
  assert.ok(t); assert.strictEqual(t.origen, 'excel'); assert.strictEqual(t.filas.length, 5);
});
ok('la tabla trae los títulos tal como vienen y las filas con su número de fila de Excel', () => {
  const t = tabla();
  assert.deepStrictEqual(t.titulos, CAB2);
  assert.deepStrictEqual(t.filas.map((x) => x.n), [2, 3, 4, 5, 6]);
  assert.deepStrictEqual(t.filas[1].celdas, [3, 'Marta Puig', '46/0923', 'Toni Serra Vila', '', 'A', 5, 2, 1994, 4094, -2100, 'Torneo de Ejemplo - Villa Inventada', SERIE]);
});
ok('el nombre y la fecha del campeonato salen de la columna que los repite en todas las filas', () => {
  assert.deepStrictEqual(tabla().datos, { nombre: 'Torneo de Ejemplo - Villa Inventada', fecha: '2026-10-12', partidas: null });
});
ok('lo que no parece una clasificación no es una tabla: pocas filas, pocas cifras, o ninguna fila de títulos', () => {
  assert.strictEqual(C.tablaExcel(libro(movidas.slice(0, 2), CAB2), XLSX), null);
  assert.strictEqual(C.tablaExcel({ SheetNames: ['x'], Sheets: { x: XLSX.utils.aoa_to_sheet([['Nombre', 'Correo', 'Ciudad'], ['Ana', 'a@x.es', 'Valencia'], ['Pau', 'p@x.es', 'Alzira'], ['Eva', 'e@x.es', 'Cullera']]) } }, XLSX), null);
  assert.strictEqual(C.tablaExcel({ SheetNames: ['x'], Sheets: { x: XLSX.utils.aoa_to_sheet([[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]]) } }, XLSX), null);
  assert.strictEqual(C.tablaExcel({ SheetNames: [], Sheets: {} }, XLSX), null);
});
ok('con las columnas de siempre de Access los desplegables salen todos rellenos, y también el nombre y la fecha', () => {
  const t = C.tablaExcel(libro(base), XLSX);
  assert.deepStrictEqual(C.adivinar(t), { puesto: null, num: 11, jug: null, j1: 13, j2: 15, grupo: 4, pg: 5, pp: 6, dif: 7, pf: 8, pc: 9, lic1: 12, lic2: 14 });
  assert.strictEqual(t.datos.nombre, 'Torneo de Ejemplo - Villa Inventada');
});
ok('con los títulos nuevos adivina lo que puede (las licencias, los jugadores por separado, ganadas, perdidas…) y deja sin elegir el Nº de pareja', () => {
  const a = C.adivinar(tabla());
  assert.deepStrictEqual([a.j1, a.j2, a.lic1, a.lic2, a.grupo, a.pg, a.pp, a.pf, a.pc, a.dif], [1, 3, 2, 4, 5, 6, 7, 8, 9, 10]);
  assert.strictEqual(a.num, null);
});

console.log('Leer con la asignación');
ok('con la asignación buena sale lo mismo que leyendo el Excel de siempre (grupos, puestos por el orden de las filas, licencias, nombres, partidas deducidas)', () => {
  const x = C.aplicar(tabla(), ASIG);
  assert.deepStrictEqual(x.fallos, []);
  assert.deepStrictEqual(sinGeo(x.r.grupos.A), sinGeo(igual.grupos.A)); assert.deepStrictEqual(sinGeo(x.r.grupos.B), sinGeo(igual.grupos.B));
  assert.deepStrictEqual(x.r.datos, igual.datos); assert.strictEqual(x.r.origen, 'access'); assert.strictEqual(x.r.partidasDeducidas, true);
  assert.deepStrictEqual(R.validar(x.r, {}).map((v) => v.cod), R.validar(igual, {}).map((v) => v.cod));
  assert.deepStrictEqual(R.construir(x.r, null).clasificacion, R.construir(igual, null).clasificacion);
});
ok('la muestra son las 3 primeras filas leídas', () => {
  const x = C.aplicar(tabla(), ASIG);
  assert.deepStrictEqual(x.muestra.map((m) => [m.num, m.pareja, m.grupo, m.pg, m.dif]), [[5, 'Ana Roig Mas - Pau Vidal Soler', 'A', 6, 1500], [3, 'Marta Puig - Toni Serra Vila', 'A', 5, -2100], [7, 'Rosa Mas Gil - Vicent Vila Pons', 'A', 4, 12]]);
});
ok('los dos jugadores en una sola columna («Ana Roig - Pau Vidal»)', () => {
  const unidos = movidas.map((x) => [x[0], `${x[1]} - ${x[3]}`, x[2], x[4], ...x.slice(5)]);
  const t = C.tablaExcel(libro(unidos, ['Equipo', 'Pareja de jugadores', 'Lic. A', 'Lic. B', ...CAB2.slice(5)], 'H'), XLSX);
  const x = C.aplicar(t, { puesto: -1, num: 0, jug: 1, j1: null, j2: null, grupo: 4, pg: 5, pp: 6, dif: 9, pf: 7, pc: 8, lic1: 2, lic2: 3 });
  assert.deepStrictEqual(x.fallos, []); assert.deepStrictEqual(sinGeo(x.r.grupos.A), sinGeo(igual.grupos.A));
});
ok('sin columna de grupo («todos en el A») y con la diferencia calculada, y con el puesto del archivo', () => {
  const sinGrupo = [A1, A2, A3].map((x) => ORDEN.map((i) => x[i]));
  const t = C.tablaExcel(libro(sinGrupo.map((x, i) => [i + 1, ...x]), ['Pos', ...CAB2], 'H'), XLSX);
  const x = C.aplicar(t, { puesto: 0, num: 1, jug: null, j1: 2, j2: 4, grupo: -1, pg: 7, pp: 8, dif: -1, pf: 9, pc: 10, lic1: -1, lic2: -1 });
  assert.deepStrictEqual(x.fallos, []);
  assert.deepStrictEqual(x.r.grupos.A.map((y) => [y.puesto, y.num, y.dif, y.lic1]), [[1, 5, 1500, 'NO'], [2, 3, -2100, 'NO'], [3, 7, 12, 'NO']]);
});
ok('el relleno XXX con «B» en su fila es la última del A y el B empieza después', () => {
  const x = C.aplicar(tabla([...movidas.slice(0, 3), ORDEN.map((i) => RELLENO[i]), ...movidas.slice(3)]), ASIG);
  assert.deepStrictEqual(x.fallos, []);
  assert.deepStrictEqual(x.r.grupos.A.map((y) => [y.puesto, y.num, !!y.ficticia]), [[1, 5, false], [2, 3, false], [3, 7, false], [4, 43, true]]);
  assert.deepStrictEqual(x.r.grupos.B.map((y) => y.puesto), [1, 2]); assert.strictEqual(x.r.rellenos, 1);
  assert.deepStrictEqual([x.r.grupos.A[3].lic1, x.r.grupos.A[3].lic2], ['NO', 'NO']);
});
ok('una licencia que no tiene la forma 46/0921: lo dice con la fila', () => {
  const x = C.aplicar(tabla(movidas.map((m, i) => (i === 1 ? m.map((v, j) => (j === 2 ? '46/09x1' : v)) : m))), ASIG);
  assert.ok(x.fallos.some((m) => /Fila 3/.test(m) && /46\/09x1/.test(m)), x.fallos.join(' | '));
});

console.log('Lo que rechaza la comprobación');
const rechaza = (asig, re, filas) => { const x = C.aplicar(tabla(filas), asig); assert.strictEqual(x.r, null); assert.ok(x.fallos.some((m) => re.test(m)), x.fallos.join(' | ')); };
ok('A favor y En contra cambiados: dice la fila, la pareja y que la diferencia no cuadra', () => rechaza({ ...ASIG, pf: 9, pc: 8 }, /Fila 2 \(pareja 5\): la diferencia no cuadra\. En el archivo pone 1500, pero «A favor» menos «En contra» da -1500/));
ok('Ganadas y Perdidas con las de otra columna: ganadas + perdidas no es igual en el grupo A', () => rechaza({ ...ASIG, pp: 10, dif: -1 }, /Fila \d+ \(pareja \d+\): tiene \d+ ganadas y \d+ perdidas/));
ok('un Nº de pareja repetido en el archivo: dice cuál y en qué filas', () => rechaza(ASIG, /nº de pareja 5 sale dos veces \(fila 2 y fila 3\)/i, movidas.map((m, i) => (i === 1 ? [5, ...m.slice(1)] : m))));
ok('un hueco en los puestos (con el puesto del archivo): dice el grupo y el puesto que falta', () => {
  const t = C.tablaExcel(libro([A1, A3, B1].map((x, i) => [[1, 3, 1][i], ...ORDEN.map((k) => x[k])]), ['Pos', ...CAB2], 'H'), XLSX);
  const x = C.aplicar(t, { puesto: 0, num: 1, jug: null, j1: 2, j2: 4, grupo: 6, pg: 7, pp: 8, dif: 11, pf: 9, pc: 10, lic1: 3, lic2: 5 });
  assert.ok(x.fallos.some((m) => /Grupo A: los puestos tienen que ir seguidos, desde el 1\. No hay puesto 2/.test(m)), x.fallos.join(' | '));
});
ok('una cifra que no es número: dice la fila y el dato', () => rechaza(ASIG, /Fila 3: Ganadas no es un número entero \(pone «cinco»\)/, movidas.map((m, i) => (i === 1 ? m.map((v, j) => (j === 6 ? 'cinco' : v)) : m))));
ok('un grupo que no es A ni B', () => rechaza(ASIG, /Fila 4: el grupo es «C»: solo caben el grupo A y el B/, movidas.map((m, i) => (i === 2 ? m.map((v, j) => (j === 5 ? 'C' : v)) : m))));
ok('una columna elegida para dos datos', () => rechaza({ ...ASIG, pp: 6 }, /misma columna \(«Victorias»\) está elegida para dos datos: Ganadas y Perdidas/));
ok('falta elegir algo: dice qué', () => rechaza({ ...ASIG, grupo: null, pf: null }, /Falta decir qué columna es «Grupo», o elegir «No hay: todos en el grupo A»/));
ok('sin jugadores elegidos: lo dice', () => rechaza({ ...ASIG, j1: null, j2: null }, /dónde están los jugadores/));
ok('la fecha o el nombre del campeonato que se escriben a mano', () => {
  const t = tabla();
  assert.ok(C.aplicar(t, ASIG, { fecha: '31/02/2026' }).fallos.some((m) => /31\/02\/2026.*no es una fecha válida/.test(m)));
  assert.ok(C.aplicar(t, ASIG, { nombre: '  ' }).fallos.some((m) => /nombre del campeonato/.test(m)));
  const x = C.aplicar(t, ASIG, { fecha: '05/11/2026', nombre: 'Otro Torneo' });
  assert.deepStrictEqual([x.r.datos.fecha, x.r.datos.nombre], ['2026-11-05', 'Otro Torneo']);
});
ok('muchas filas con el mismo fallo: enseña 3 y dice cuántas más', () => {
  const x = C.aplicar(tabla(), { ...ASIG, pf: 9, pc: 8 });
  assert.strictEqual(x.fallos.length, 4); assert.ok(/y 2 filas más/.test(x.fallos[3]), x.fallos.join(' | '));
});

console.log(`\n${hechos} bien, ${fallos} mal`);
process.exit(fallos ? 1 : 0);
