// Prueba del Excel de Access con UNA FILA POR PAREJA Y PARTIDA (hoja TORNEO_DETALLES, assets/detalleaccess.js) y de cómo lo recibe resumen.js.
// El archivo es INVENTADO y se construye aquí, en memoria (nunca se guarda ningún Excel): 12 parejas, 3 partidas, con
//  - parejas empatadas a ganadas y diferencia (unas se deciden por los tantos a favor, otras por DET_ALEATORIO),
//  - una partida acabada por tiempo (la ganadora no llega a 300) y un rival repetido (la 3 y la 7 se vuelven a ver en la partida 3).
// Los emparejamientos de cada partida salen de la clasificación anterior (mesa 1 = puestos 1 y 2, y así). Los resultados y las clasificaciones
// esperadas están escritos a mano. Uso: node pruebas/probar_detalle_access.cjs
const assert = require('assert');
const XLSX = require('../assets/xlsx.mini.min.js');
const R = require('../assets/resumen.js');
const D = require('../assets/detalleaccess.js');

let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };

const { ALE, SERIE, jug, lic, libro } = require('./detalle_ejemplo.cjs');
const leer = (opc, cambia) => D.leer(libro(opc, cambia), XLSX, { archivo: 'torneo_ejemplo.xlsx' });
const ids = (rs) => rs.grupos.A.map((x) => x.num);
const bloqueos = (v) => v.filter((x) => x.gravedad === 'bloquea');
const cods = (v) => v.map((x) => x.cod + ':' + x.gravedad);
const todos = (r) => [...r.vals, ...r.partidas.flatMap((p) => p.vals)];

console.log('reconocer');
ok('reconoce la hoja TORNEO_DETALLES, con o sin la hoja de resumen', () => {
  assert.strictEqual(D.es(libro({ nombres: 'todos' })), true);
  assert.strictEqual(D.es(libro({ conResumen: true })), true);
});
ok('no reconoce la clasificación de una sola partida (solo PX_05_Clasificacion_Exportar)', () => {
  const l = { SheetNames: ['PX_05_Clasificacion_Exportar'], Sheets: { PX_05_Clasificacion_Exportar: XLSX.utils.aoa_to_sheet([['DET_TORNEO', 'DET_PAREJA'], [SERIE, 1]]) } };
  assert.strictEqual(D.es(l), false);
});
ok('la hoja de resumen se ignora y la vista previa lo dice', () => {
  const r = D.leer(libro({ nombres: 'todos', conResumen: true }), XLSX, { archivo: 'x.xlsx' });
  assert.strictEqual(r.ignoraResumen, true);
  assert.ok(/ignora/i.test(D.textos(r).hoja));
  assert.strictEqual(D.leer(libro({ nombres: 'todos' }), XLSX, { archivo: 'x.xlsx' }).ignoraResumen, false);
});

console.log('con nombres y licencias');
ok('tres partidas, 12 parejas y la clasificación acumulada de cada una', () => {
  const r = leer({ nombres: 'todos' });
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2, 3]);
  assert.strictEqual(r.nParejas, 12);
  assert.deepStrictEqual(ids(r.partidas[0].rs), [2, 9, 3, 7, 11, 5, 6, 12, 8, 4, 1, 10]);   // tras la 1: empates a ganadas y diferencia, por DET_ALEATORIO
  assert.deepStrictEqual(ids(r.partidas[1].rs), [2, 11, 7, 3, 6, 9, 5, 4, 10, 12, 8, 1]);   // tras la 2: la 6 pasa a la 9 por los tantos a favor
  assert.deepStrictEqual(ids(r.partidas[2].rs), [11, 7, 2, 9, 5, 3, 6, 12, 4, 1, 10, 8]);   // tras la 3: la 2 pasa a la 9 por DET_ALEATORIO (3 contra 4)
  const x = r.partidas[2].rs.grupos.A[0];
  assert.deepStrictEqual([x.puesto, x.num, x.pg, x.pp, x.pf, x.pc, x.dif], [1, 11, 3, 0, 900, 700, 200]);
});
ok('cada partida lleva sus encuentros: mesa, parejas y tantos; el rival repetido se acepta', () => {
  const r = leer({ nombres: 'todos' }), e = r.partidas[2].rs.encuentros;
  assert.strictEqual(e.length, 6);
  assert.deepStrictEqual([e[1].mesa, e[1].izq, e[1].dcha, e[1].t_izq, e[1].t_dcha, e[1].estado], [2, 7, 3, 300, 200, 'jugada']);
  assert.deepStrictEqual(r.partidas[1].rs.encuentros[1].izq === 3 || r.partidas[1].rs.encuentros[1].dcha === 3, true);
  assert.deepStrictEqual(r.repetidos, [[3, 7]]);
  assert.strictEqual(todos(r).some((x) => /repet/i.test(x.msg) && x.gravedad !== 'info'), false);
});
ok('la partida acabada por tiempo se acepta y se cuenta', () => {
  const r = leer({ nombres: 'todos' });
  assert.deepStrictEqual(r.porTiempo, [{ k: 2, mesa: 2 }]);
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  assert.strictEqual(todos(r).filter((x) => x.gravedad === 'avisa').length, 0);
});
ok('sin avisos: DET_POSICION de cada partida coincide con la clasificación de la anterior', () => {
  assert.deepStrictEqual(todos(leer({ nombres: 'todos' })).filter((x) => x.gravedad !== 'info'), []);
});
ok('nombres y licencias salen por pareja; el JSON lleva las licencias y es versión 1.2', () => {
  const r = leer({ nombres: 'todos' }), rs = r.partidas[2].rs;
  assert.deepStrictEqual(bloqueos(R.validar(rs, {})), []);
  const j = R.construir(rs, null);
  assert.strictEqual(j.version, '1.2');
  assert.strictEqual(j.torneo.tipo, 'parejas');
  assert.strictEqual(j.torneo.n_participantes, 12);
  assert.strictEqual(j.torneo.n_jornadas, 3);
  assert.strictEqual(j.torneo.estado, 'terminado');
  const p1 = j.participantes[0];
  assert.deepStrictEqual([p1.id, p1.j1_nombre, p1.j1_apellido1, p1.j2_nombre, p1.j2_apellido1, p1.j1_licencia, p1.j2_licencia, p1.corto], [1, 'Aino', 'Aomar', 'Bino', 'Bomar', 9001, 9002, 'Aomar-Bomar']);
  assert.strictEqual(j.emparejamientos.length, 6);
  assert.deepStrictEqual(j.emparejamientos[1], { grupo: 'A', mesa: 2, mesa_grupo: 2, izq: [7], dcha: [3], estado: 'jugada', ausentes: [], p_izq: 1, p_dcha: 0, t_izq: 300, t_dcha: 200 });
  assert.strictEqual(j.clasificacion[0].id, 11);
  assert.strictEqual(r.incompleto, false);
});
ok('la partida 3 como final y las demás intermedias («sigue en juego» la deja en juego)', () => {
  const r = leer({ nombres: 'todos' });
  assert.strictEqual(R.construir({ ...r.partidas[2].rs, final: false }, null).torneo.estado, 'en_juego');
  assert.strictEqual(R.construir(r.partidas[0].rs, null).jornada.numero, 1);
  assert.strictEqual(R.construir(r.partidas[0].rs, null).emparejamientos.length, 6);
});
ok('el nombre del torneo sale de TOR_NOMBRE, y si falta, del nombre del archivo', () => {
  assert.strictEqual(leer({ nombres: 'todos' }).datos.nombre, 'Torneo de Ejemplo');
  const r = leer({ nombres: 'todos', sinTitulo: true });
  assert.strictEqual(r.datos.nombre, 'torneo ejemplo');
  assert.ok(r.vals.some((x) => x.gravedad === 'avisa' && /nombre del archivo/.test(x.msg)));
  assert.strictEqual(r.datos.fecha, '2026-10-12');
});

console.log('sin nombres ni licencias');
ok('cada pareja sale como «Pareja N», sin inventar nada, y el torneo queda incompleto', () => {
  const r = leer({ nombres: 'ninguno' });
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  assert.strictEqual(r.incompleto, true);
  const rs = r.partidas[2].rs;
  assert.deepStrictEqual(bloqueos(R.validar(rs, {})), []);
  const j = R.construir(rs, null);
  assert.strictEqual(j.version, '1.0');
  assert.strictEqual(j.participantes.length, 12);
  for (const p of j.participantes) assert.deepStrictEqual([p.j1_nombre, p.j1_apellido1, p.j2_nombre, p.j2_apellido1, p.corto, 'j1_licencia' in p], [null, null, null, null, 'Pareja ' + p.id, false]);
  assert.strictEqual(j.clasificacion[0].id, 11);
  assert.strictEqual(j.emparejamientos.length, 6);
});
ok('la vista previa lo dice: sin nombres', () => {
  const t = D.textos(leer({ nombres: 'ninguno' }));
  assert.ok(/^Partidas 1 a 3 de «torneo ejemplo», 12 parejas, sin nombres ni licencias/.test(t.resumen), t.resumen);
  assert.ok(/incompleto/i.test(t.publicara) && /Pareja N/.test(t.publicara), t.publicara);
});

console.log('con nombres a medias');
ok('la pareja sin nombre sale como «Pareja N»; la que solo no tiene licencia conserva el nombre y la licencia queda vacía', () => {
  const r = leer({ nombres: 'medias' });
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  assert.strictEqual(r.incompleto, true);
  const j = R.construir(r.partidas[2].rs, null), por = new Map(j.participantes.map((p) => [p.id, p]));
  for (const n of [4, 9, 12]) assert.deepStrictEqual([por.get(n).j1_nombre, por.get(n).corto, por.get(n).j1_licencia, por.get(n).j2_licencia], [null, 'Pareja ' + n, null, null]);
  assert.deepStrictEqual([por.get(5).j1_nombre, por.get(5).j2_nombre, por.get(5).j1_licencia, por.get(5).j2_licencia], [jug(8).split(' ')[0], jug(9).split(' ')[0], null, null]);
  assert.deepStrictEqual([por.get(1).j1_licencia, por.get(1).j2_licencia], [9001, 9002]);
  assert.strictEqual(j.version, '1.2');
  assert.deepStrictEqual(bloqueos(R.validar(r.partidas[2].rs, {})), []);
});
ok('la vista previa cuenta cuántas parejas tienen nombre', () => {
  const t = D.textos(leer({ nombres: 'medias' }));
  assert.ok(/^Partidas 1 a 3 de «Torneo de Ejemplo», 12 parejas, con nombres en 9 de 12/.test(t.resumen), t.resumen);
  assert.ok(/incompleto/i.test(t.publicara) && /3 parejas/.test(t.publicara), t.publicara);
});
ok('con nombres en todas, la vista previa dice «con nombres y licencias» y que se publica completo', () => {
  const t = D.textos(leer({ nombres: 'todos' }));
  assert.ok(/^Partidas 1 a 3 de «Torneo de Ejemplo», 12 parejas, con nombres y licencias/.test(t.resumen), t.resumen);
  assert.ok(/completo/.test(t.publicara) && !/incompleto/i.test(t.publicara), t.publicara);
});

console.log('comprobaciones');
ok('una pareja dos veces en la misma partida BLOQUEA', () => {
  const r = leer({ nombres: 'todos' }, (f) => { f[1].n = f[0].n; });
  assert.ok(bloqueos(todos(r)).some((x) => /dos veces/.test(x.msg) && /partida 1/.test(x.msg)), JSON.stringify(cods(todos(r))));
});
ok('la misma (partida, pareja) repetida en otra fila BLOQUEA', () => {
  const r = leer({ nombres: 'todos' }, (f) => { f.push({ ...f[0] }); });
  assert.ok(bloqueos(todos(r)).length > 0);
});
ok('una mesa con tres parejas BLOQUEA', () => {
  const r = leer({ nombres: 'todos' }, (f) => { f.find((x) => x.k === 3 && x.n === 12).mesa = 1; });
  assert.ok(bloqueos(todos(r)).some((x) => /mesa 1/.test(x.msg) && /partida 3/.test(x.msg)), JSON.stringify(todos(r).map((x) => x.msg)));
});
ok('una mesa con una sola pareja NO bloquea: es un descanso, se cuenta y no se empareja con nadie', () => {
  const r = leer({ nombres: 'todos' }, (f) => f.filter((x) => !(x.k === 3 && x.n === 8)));
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  assert.deepStrictEqual(r.descansos, [{ k: 3, num: 1 }]);
  assert.ok(D.textos(r).descansos.includes('descansa la pareja 1 en la partida 3'), D.textos(r).descansos);
  const rs = r.partidas[2].rs, e = rs.encuentros.find((x) => x.estado === 'descanso');
  assert.deepStrictEqual([e.izq, e.dcha, e.mesa], [1, null, null]);
  assert.strictEqual(rs.encuentros.length, 6);
  const j = R.construir(rs, null);
  assert.deepStrictEqual(j.emparejamientos.find((x) => x.estado === 'descanso'), { grupo: 'A', mesa: null, mesa_grupo: null, izq: [1], dcha: [], estado: 'descanso', ausentes: [], p_izq: null, p_dcha: null, t_izq: null, t_dcha: null });
  assert.deepStrictEqual(bloqueos(R.validar(rs, {})), []);       // la que no jugó una partida no hace «saltar» ganadas + perdidas
});
ok('tantos que no se cruzan, o diferencia o ganadas incoherentes: AVISAN y no bloquean', () => {
  const r = leer({ nombres: 'todos' }, (f) => { f[0].pc += 10; f[2].g = 1 - f[2].g; });
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  const av = todos(r).filter((x) => x.gravedad === 'avisa').map((x) => x.msg).join(' | ');
  assert.ok(/artida 1, mesa 1/.test(av) && /cruz/.test(av), av);
});
ok('la diferencia que no es F − C avisa', () => {
  const r = leer({ nombres: 'todos' }, (f) => { f[4].dif = 99; });
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  assert.ok(todos(r).some((x) => x.gravedad === 'avisa' && /diferencia/.test(x.msg) && /artida 1/.test(x.msg)), JSON.stringify(todos(r)));
});
ok('DET_POSICION que no es la clasificación tras la partida anterior avisa, y dice en qué partida', () => {
  const r = leer({ nombres: 'todos' }, (f) => { const a = f.find((x) => x.k === 3 && x.n === 11), b = f.find((x) => x.k === 3 && x.n === 2); [a.pos, b.pos] = [b.pos, a.pos]; });
  assert.deepStrictEqual(bloqueos(todos(r)), []);
  const av = todos(r).filter((x) => x.gravedad === 'avisa');
  assert.strictEqual(av.length, 1, JSON.stringify(av));
  assert.ok(/partida 3/.test(av[0].msg) && /partida 2/.test(av[0].msg), av[0].msg);
});
ok('nombres o licencias distintos en las filas de una misma pareja BLOQUEA', () => {
  const r = leer({ nombres: 'todos' }, (f) => { f[0].nom = ['Xino Xomar', 'Yino Yomar']; });
  assert.ok(bloqueos(todos(r)).some((x) => /pareja/.test(x.msg) && /distint/.test(x.msg)), JSON.stringify(todos(r).map((x) => x.msg)));
});
ok('si falta una partida entre las otras, BLOQUEA', () => {
  const r = leer({ nombres: 'todos' }, (f) => f.filter((x) => x.k !== 2));
  assert.ok(bloqueos(todos(r)).some((x) => /falta la partida 2/i.test(x.msg)), JSON.stringify(todos(r).map((x) => x.msg)));
});
ok('un número que no es número BLOQUEA y dice la fila', () => {
  const r = leer({ nombres: 'todos' }, (f) => { f[3].mesa = 'x'; });
  assert.ok(bloqueos(todos(r)).some((x) => /fila 5/.test(x.msg)), JSON.stringify(todos(r).map((x) => x.msg)));
});
ok('una licencia mal escrita BLOQUEA; vacía o de otra provincia es no federado', () => {
  const mal = leer({ nombres: 'todos' }, (f) => { f[0].lic1 = 'xx'; });
  assert.ok(bloqueos(todos(mal)).length > 0);
});

console.log('el resto de formatos sigue igual');
ok('la clasificación de una sola partida de Access y la validación de siempre no cambian', () => {
  const A = require('../assets/clasifaccess.js');
  const cab = ['DET_TORNEO', 'TOR_NOMBRE', 'TOR_LOGO1', 'TOR_LOGO2', 'DET_GRUPO', 'SumaDeDET_GANADAS', 'SumaDeDET_PERDIDAS', 'SumaDeDET_DIFERENCIA', 'SumaDeDET_PUNTOSF', 'SumaDeDET_PUNTOSC', 'PrimeroDeDET_ALEATORIO', 'DET_PAREJA', 'JUGADORES.JUG_LICENCIA', 'PT_JUGADOR1', 'JUGADORES_1.JUG_LICENCIA', 'PT_JUGADOR2'];
  const l = { SheetNames: ['PX_05_Clasificacion_Exportar'], Sheets: { PX_05_Clasificacion_Exportar: XLSX.utils.aoa_to_sheet([cab, [SERIE, 'Torneo de Ejemplo', 'EJE', null, 'A', 6, 1, 1500, 2100, 600, 1, 5, '46/9001', 'Aino Aomar', '46/9002', 'Bino Bomar']]) } };
  assert.strictEqual(D.es(l), false);
  const r = A.leer(l, XLSX);
  assert.deepStrictEqual(bloqueos(R.validar(r, {})), []);
  assert.strictEqual(R.construir(r, null).version, '1.0');
});

console.log(`\n${hechos} bien, ${fallos} mal`);
process.exit(fallos ? 1 : 0);
