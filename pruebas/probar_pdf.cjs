// Prueba de la lectura del PDF «Clasificación Partida N» de Access (assets/clasifpdf.js) y de su validación (assets/resumen.js).
// Todo con datos INVENTADOS. Los PDF los hace pruebas/hacer_pdf.py con la forma del original: cada celda es un texto suelto, los miles
// llevan punto, la diferencia puede ser negativa, un grupo puede seguir en otra página y hay filas de relleno «XXX XXX - ZZZ ZZZ».
// Los valores esperados están escritos a mano. Uso: node pruebas/probar_pdf.cjs
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const R = require('../assets/resumen.js');
const P = require('../assets/clasifpdf.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clasifpdf-'));
let fallos = 0, hechos = 0;
const pruebas = [];
const ok = (nombre, fn) => pruebas.push([nombre, fn]);

// ---------- texto de una fila, como lo deja la lectura por líneas ----------
const miles = (n) => String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const num = (n) => (n < 0 ? '-' : '') + miles(n);
const fila = (pos, n, pareja, g, p, dif, pf, pc) => `${pos} ${n} ${pareja} ${g} ${p} ${num(dif)} ${num(pf)} ${num(pc)}`;
const cab = (partidas = 7) => ['Campeonato de Ejemplo - Villa Inventada', '12/03/2027', `Clasificación Partida: ${partidas} PDF`, 'Posición Pareja Ganadas Perdidas Dif. Puntos P. Favor P. Contra'];
const L = (textos) => textos.map((t, i) => ({ t, pag: 1, n: i + 1 }));

// grupo A de 3 parejas (7 partidas) y grupo B de 2 (3 partidas)
const A1 = fila(1, 5, 'Ana Roig Mas - Pau Vidal Soler', 6, 1, 1500, 2100, 600);
const A2 = fila(2, 3, 'Marta Puig - Toni Serra Vila', 5, 2, -2100, 1994, 4094);
const A3 = fila(3, 7, 'Rosa Mas Gil - Vicent Vila Pons', 4, 3, 12, 1200, 1188);
const B1 = fila(1, 12, 'Nuria Pons - Albert Mora', 3, 0, 480, 900, 420);
const B2 = fila(2, 14, 'Elena Roca - Hugo Sanz Vila', 2, 1, -5, 700, 705);
const base = [...cab(), 'Grupo A', A1, A2, A3, 'Grupo B', B1, B2];
const leer = (textos) => P.interpretar(L(textos));
const con = (textos, pub) => { const r = leer(textos); return { r, v: R.validar(r, pub || {}) }; };
const cods = (v) => v.map((x) => x.cod + ':' + x.gravedad);
const msgs = (v, cod) => v.filter((x) => x.cod === cod).map((x) => x.msg).join(' | ');

console.log('Leer las líneas');
ok('cabecera: nombre, fecha en formato aaaa-mm-dd y partidas', () => {
  const r = leer(base);
  assert.deepStrictEqual(r.datos, { nombre: 'Campeonato de Ejemplo - Villa Inventada', fecha: '2027-03-12', lugar: null, organizador: null, partidas: 7 });
});
ok('una fila por pareja, con grupo, puesto, número, nombres y cifras (miles con punto, diferencia negativa)', () => {
  const r = leer(base);
  assert.strictEqual(r.grupos.A.length, 3); assert.strictEqual(r.grupos.B.length, 2);
  const a2 = r.grupos.A[1];
  assert.deepStrictEqual([a2.puesto, a2.num, a2.pareja, a2.pg, a2.pp, a2.dif, a2.pf, a2.pc], [2, 3, 'Marta Puig - Toni Serra Vila', 5, 2, -2100, 1994, 4094]);
  assert.deepStrictEqual([r.grupos.B[1].puesto, r.grupos.B[1].dif], [2, -5]);
  assert.strictEqual(a2.zona, null);
});
ok('un grupo partido entre dos páginas (la segunda repite cabecera y «Grupo A») sigue siendo un solo grupo', () => {
  const t = [...cab(), 'Grupo A', A1, A2, 'Posición Pareja Ganadas Perdidas Dif. Puntos P. Favor P. Contra', 'Grupo A', A3, 'Grupo B', B1, B2];
  const r = leer(t);
  assert.deepStrictEqual(r.grupos.A.map((x) => x.puesto), [1, 2, 3]);
  assert.deepStrictEqual(r.grupos.B.map((x) => x.puesto), [1, 2]);
  assert.deepStrictEqual(r.lineasMalas, []);
});
ok('la fila de relleno «XXX XXX - ZZZ ZZZ» CUENTA: es una pareja más del grupo A, con su puesto y sin licencias', () => {
  const r = leer([...base.slice(0, 7), fila(4, 43, 'XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100), ...base.slice(7)]);
  assert.strictEqual(r.grupos.A.length, 4); assert.strictEqual(r.rellenos, 1); assert.deepStrictEqual(r.lineasMalas, []);
  const x = r.grupos.A.find((y) => y.ficticia);
  assert.deepStrictEqual([x.puesto, x.num, x.pareja, x.pg, x.pp], [4, 43, 'XXX XXX - ZZZ ZZZ', 0, 7]);
});
ok('una línea que no es fila ni cabecera ni grupo no se descarta en silencio: queda en lineasMalas', () => {
  const r = leer([...base, 'Pareja sin cifras - Otra Cosa', '9 99 Fila Rota - Con Texto 4 3 sin diferencia 10 20']);
  assert.strictEqual(r.lineasMalas.length, 2);
  assert.strictEqual(r.lineasMalas[0].n, base.length + 1);
});
ok('una fila antes de cualquier «Grupo» o en un grupo que no es A ni B queda en lineasMalas', () => {
  assert.strictEqual(leer([...cab(), A1]).lineasMalas.length, 1);
  const r = leer([...base, 'Grupo C', fila(1, 20, 'Pepa Roca - Juan Mir', 7, 0, 1, 2, 1)]);
  assert.strictEqual(r.lineasMalas.length, 1); assert.ok(/grupo C/i.test(r.lineasMalas[0].motivo));
});

console.log('Formato con columna Grupo (sin rótulos «Grupo A» / «Grupo B»)');
const filaG = (pos, g, n, pareja, gan, per, dif, pf, pc) => `${pos} ${g} ${n} ${pareja} ${gan} ${per} ${num(dif)} ${num(pf)} ${num(pc)}`;
const cabG = (partidas = 7) => ['Campeonato de Ejemplo - Villa Inventada', '12/03/2027', `Clasificación Partida: ${partidas}`, 'Posición Grupo Pareja GAN PER Dif. Puntos P. Favor P. Contra'];
const G1 = filaG(1, 'A', 5, 'Ana Roig Mas - Pau Vidal Soler', 6, 1, 1500, 2100, 600);
const G2 = filaG(2, 'A', 3, 'Marta Puig - Toni Serra Vila', 5, 2, -2100, 1994, 4094);
const G3 = filaG(3, 'A', 7, 'Rosa Mas Gil - Vicent Vila Pons', 4, 3, 12, 1200, 1188);
const GB1 = filaG(1, 'B', 12, 'Nuria Pons - Albert Mora', 3, 0, 480, 900, 420);
const GB2 = filaG(2, 'B', 14, 'Elena Roca - Hugo Sanz Vila', 2, 1, -5, 700, 705);
const GXXX = (g, pos) => filaG(pos, g, 43, 'XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100);
ok('la cabecera «Posición Grupo Pareja…» se reconoce y cada fila lleva su grupo, sin rótulos de grupo', () => {
  const r = leer([...cabG(), G1, G2, G3, GB1, GB2]);
  assert.deepStrictEqual(r.lineasMalas, []);
  assert.deepStrictEqual(r.grupos.A.map((x) => [x.puesto, x.num, x.pareja, x.pg, x.pp, x.dif, x.pf, x.pc]),
    [[1, 5, 'Ana Roig Mas - Pau Vidal Soler', 6, 1, 1500, 2100, 600], [2, 3, 'Marta Puig - Toni Serra Vila', 5, 2, -2100, 1994, 4094], [3, 7, 'Rosa Mas Gil - Vicent Vila Pons', 4, 3, 12, 1200, 1188]]);
  assert.deepStrictEqual(r.grupos.B.map((x) => [x.puesto, x.num, x.dif]), [[1, 12, 480], [2, 14, -5]]);
  assert.deepStrictEqual(r.datos, { nombre: 'Campeonato de Ejemplo - Villa Inventada', fecha: '2027-03-12', lugar: null, organizador: null, partidas: 7 });
});
ok('la columna Grupo manda sobre los rótulos; sin columna, siguen valiendo los rótulos de antes', () => {
  const r = leer([...cabG(), 'Grupo B', G1, GB1]);                     // el rótulo dice B, la fila dice A
  assert.deepStrictEqual([r.grupos.A.length, r.grupos.B.length, r.lineasMalas.length], [1, 1, 0]);
  const v = leer(base); assert.deepStrictEqual([v.grupos.A.length, v.grupos.B.length], [3, 2]);
});
ok('un grupo que no es A ni B, en la columna, va a lineasMalas y dice cuál', () => {
  const r = leer([...cabG(), G1, filaG(1, 'C', 20, 'Pepa Roca - Juan Mir', 7, 0, 1, 2, 1)]);
  assert.strictEqual(r.lineasMalas.length, 1); assert.ok(/grupo C/i.test(r.lineasMalas[0].motivo)); assert.strictEqual(r.grupos.A.length, 1);
});
ok('el relleno «XXX XXX - ZZZ ZZZ» con «A» en su fila cuenta y es la última del A', () => {
  const r = leer([...cabG(), G1, G2, G3, GXXX('A', 4), GB1, GB2]);
  assert.deepStrictEqual(r.grupos.A.map((x) => x.puesto), [1, 2, 3, 4]); assert.strictEqual(r.grupos.A[3].ficticia, true);
  assert.deepStrictEqual(r.grupos.B.map((x) => x.puesto), [1, 2]); assert.deepStrictEqual(r.lineasMalas, []);
});
ok('el relleno con «B» en su fila sigue siendo la última del A, y el B empieza después sin dejar hueco', () => {
  const r = leer([...cabG(), G1, G2, G3, GB1, GB2, GXXX('B', 3)]);
  assert.deepStrictEqual(r.grupos.A.map((x) => [x.puesto, !!x.ficticia]), [[1, false], [2, false], [3, false], [4, true]]);
  assert.deepStrictEqual(r.grupos.B.map((x) => x.puesto), [1, 2]); assert.strictEqual(r.rellenos, 1);
  assert.ok(!R.validar(r, {}).some((x) => x.gravedad === 'bloquea'));
  const medio = leer([...cabG(), G1, G2, G3, GB1, GXXX('B', 2), filaG(3, 'B', 14, 'Elena Roca - Hugo Sanz Vila', 2, 1, -5, 700, 705)]);
  assert.deepStrictEqual(medio.grupos.B.map((x) => [x.puesto, x.num]), [[1, 12], [2, 14]]);       // si estaba en medio del B, los de detrás suben un puesto
});

console.log('Validar');
ok('PDF correcto: sin bloqueos; solo el aviso de que el grupo B jugó 3 partidas', () => {
  const { v } = con(base);
  assert.deepStrictEqual(cods(v), ['P03:avisa']);
  assert.ok(/grupo B/.test(msgs(v, 'P03')) && /3/.test(msgs(v, 'P03')));
});
ok('no pide licencias ni lugar ni organizador (el PDF no los trae)', () => {
  const { v } = con(base);
  assert.deepStrictEqual(v.filter((x) => ['R07', 'R02'].includes(x.cod)), []);
});
ok('puestos que saltan (se ha quitado una fila): R05 bloquea y dice el grupo', () => {
  const { v } = con([...cab(), 'Grupo A', A1, A3]);
  assert.ok(cods(v).includes('R05:bloquea')); assert.ok(/grupo A/.test(msgs(v, 'R05')));
});
ok('P.G. + P.P. distinto de las partidas en el grupo A: R06 bloquea y dice qué pareja', () => {
  const { v } = con([...cab(), 'Grupo A', A1, fila(2, 3, 'Marta Puig - Toni Serra Vila', 5, 1, -2100, 1994, 4094)]);
  assert.ok(cods(v).includes('R06:bloquea')); assert.ok(/pareja 3/.test(msgs(v, 'R06')));
});
ok('Dif. distinta de P.F. − P.C.: R06 bloquea', () => {
  const { v } = con([...cab(), 'Grupo A', A1, fila(2, 3, 'Marta Puig - Toni Serra Vila', 5, 2, -2000, 1994, 4094)]);
  assert.ok(/Dif\./.test(msgs(v, 'R06')));
});
ok('en el grupo B, una pareja con otro número de partidas que las demás: R06 bloquea', () => {
  const { v } = con([...base.slice(0, 8), fila(2, 14, 'Elena Roca - Hugo Sanz Vila', 2, 2, -5, 700, 705)]);
  assert.ok(cods(v).includes('R06:bloquea')); assert.ok(/pareja 14/.test(msgs(v, 'R06')));
});
ok('más partidas en el grupo B que las del campeonato: R06 bloquea', () => {
  const { v } = con([...base.slice(0, 8), fila(1, 12, 'Nuria Pons - Albert Mora', 5, 3, 480, 900, 420), fila(2, 14, 'Elena Roca - Hugo Sanz Vila', 4, 4, -5, 700, 705)]);
  assert.ok(cods(v).includes('R06:bloquea'));
});
ok('sin «Clasificación Partida: N» o sin fecha: R02 bloquea', () => {
  assert.ok(cods(con(base.filter((t) => !/Partida/.test(t))).v).includes('R02:bloquea'));
  assert.ok(cods(con(base.filter((t) => t !== '12/03/2027')).v).includes('R02:bloquea'));
});
ok('líneas sin leer: P01 bloquea', () => {
  const { v } = con([...base, 'Fila Rota 1 2 3']);
  assert.ok(cods(v).includes('P01:bloquea'));
});
ok('un grupo A vacío: R03 bloquea', () => assert.ok(cods(con([...cab(), 'Grupo B', B1]).v).includes('R03:bloquea')));
ok('número de pareja repetido entre grupos: R05 bloquea', () => {
  const { v } = con([...base.slice(0, 7), fila(1, 5, 'Nuria Pons - Albert Mora', 3, 0, 480, 900, 420)]);
  assert.ok(/Nº 5/.test(msgs(v, 'R05')));
});
ok('un nombre con cifras o con arroba: R09 bloquea', () => {
  const { v } = con([...cab(), 'Grupo A', fila(1, 5, 'Ana Roig - Pau 666123456', 6, 1, 1500, 2100, 600)]);
  assert.ok(cods(v).includes('R09:bloquea'));
});
ok('«Venta del Moro» y un jugador que lleva «del» no dan R12 (es una partícula, no un nombre)', () => {
  const r = leer([...cab().map((t, i) => (i === 0 ? '5º Campeonato Popular - Venta del Moro' : t)), 'Grupo A', fila(1, 5, 'Berta del Prado Luna - Pau Vidal', 6, 1, 1500, 2100, 600)]);
  assert.ok(!cods(R.validar(r, {})).includes('R12:bloquea'));
});
ok('el nombre del campeonato con el apellido de un jugador sí da R12', () => {
  const r = leer([...cab().map((t, i) => (i === 0 ? 'Memorial Roig' : t)), 'Grupo A', A1]);
  assert.ok(cods(R.validar(r, {})).includes('R12:bloquea'));
});
ok('una pareja con nombre largo (50 letras o más) avisa de que Access pudo cortarlo (P04), sin bloquear', () => {
  const { v } = con([...cab(), 'Grupo A', fila(1, 5, 'Jose Antonio Cañizares Ibañez - Francisco Montalbán Ripoll', 6, 1, 1500, 2100, 600)]);
  assert.deepStrictEqual(cods(v), ['P04:avisa']); assert.ok(/Nº 5/.test(msgs(v, 'P04')));
});
ok('el relleno cuenta como aviso informativo (P02), no bloquea', () => {
  const { v } = con([...base.slice(0, 7), fila(4, 43, 'XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100), ...base.slice(7)]);
  assert.ok(cods(v).includes('P02:avisa')); assert.ok(!v.some((x) => x.gravedad === 'bloquea'));
});

console.log('JSON de la web');
ok('parejas, terminado, solo Clasificación, sin Zona, sin licencias; B con puesto propio', () => {
  const r = leer(base), j = R.construir(r, null);
  assert.strictEqual(j.torneo.tipo, 'parejas'); assert.strictEqual(j.torneo.estado, 'terminado');
  assert.strictEqual(j.torneo.n_jornadas, 7); assert.strictEqual(j.jornada.numero, 7);
  assert.strictEqual(j.torneo.fecha, '2027-03-12'); assert.strictEqual(j.torneo.hay_b, true); assert.strictEqual(j.torneo.n_participantes, 5);
  assert.deepStrictEqual(j.participantes.map((p) => p.zona), [null, null, null, null, null]);
  assert.ok(!JSON.stringify(j).match(/licencia|lic1|lic2/i));
  const c = j.clasificacion.find((x) => x.grupo === 'A' && x.id === 3);
  assert.deepStrictEqual([c.puesto, c.gan, c.tf, c.tc, c.dt], [2, 5, 1994, 4094, -2100]);
  assert.deepStrictEqual(j.clasificacion.filter((x) => x.grupo === 'B').map((x) => x.puesto), [1, 2]);
});

console.log('PDF de verdad (generado con hacer_pdf.py y leído con pdf.js)');
const espec = (extra = {}) => ({
  titulo: 'Campeonato de Ejemplo - Villa Inventada', fecha: '12/03/2027', partidas: 7, filas_por_pagina: 4,
  grupos: {
    A: [[1, 5, 'Ana Roig Mas - Pau Vidal Soler', 6, 1, 1500, 2100, 600], [2, 3, 'Marta Puig - Toni Serra Vila', 5, 2, -2100, 1994, 4094],
      [3, 7, 'Rosa Mas Gil - Vicent Vila Pons', 4, 3, 12, 1200, 1188], [4, 2, 'Lola Soler Ruiz - Joan Ferrer Bosch', 3, 4, -5, 900, 905],
      [5, 9, 'XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100]],
    B: [[1, 12, 'Nuria Pons - Albert Mora', 3, 0, 480, 900, 420], [2, 14, 'Elena Roca - Hugo Sanz Vila', 2, 1, -5, 700, 705]],
  }, ...extra,
});
const pdfjs = async () => {
  const m = await import('../assets/vendor/pdf.min.mjs');
  m.GlobalWorkerOptions.workerSrc = require('url').pathToFileURL(path.join(__dirname, '../assets/vendor/pdf.worker.min.mjs')).href;
  return m;
};
function pdf(e) {
  const j = path.join(tmp, 'e' + Math.random().toString(36).slice(2) + '.json'), f = j.replace('.json', '.pdf');
  fs.writeFileSync(j, JSON.stringify(e));
  execFileSync('python3', ['-I', path.join(__dirname, 'hacer_pdf.py'), j, f]);
  return new Uint8Array(fs.readFileSync(f));
}
ok('lee un PDF de dos páginas: grupo A partido, relleno (cuenta, la última del A), diferencia negativa con miles; sin líneas malas', async () => {
  const r = await P.leerPdf(pdf(espec()), await pdfjs());
  assert.deepStrictEqual(r.datos, { nombre: 'Campeonato de Ejemplo - Villa Inventada', fecha: '2027-03-12', lugar: null, organizador: null, partidas: 7 });
  assert.deepStrictEqual(r.lineasMalas, []);
  assert.strictEqual(r.rellenos, 1);
  assert.deepStrictEqual(r.grupos.A.map((x) => [x.puesto, x.num, x.pg, x.pp, x.dif, x.pf, x.pc]),
    [[1, 5, 6, 1, 1500, 2100, 600], [2, 3, 5, 2, -2100, 1994, 4094], [3, 7, 4, 3, 12, 1200, 1188], [4, 2, 3, 4, -5, 900, 905], [5, 9, 0, 7, -2100, 0, 2100]]);
  assert.strictEqual(r.grupos.A[1].pareja, 'Marta Puig - Toni Serra Vila');
  assert.deepStrictEqual(r.grupos.B.map((x) => x.num), [12, 14]);
});
ok('el relleno ocupa su puesto: no queda hueco y R05 no salta; si el PDF lo dejara en medio y se saltara un puesto, R05 lo diría', async () => {
  const r = await P.leerPdf(pdf(espec()), await pdfjs());
  assert.ok(!cods(R.validar(r, {})).includes('R05:bloquea'));
  r.grupos.A.splice(2, 1);                                              // sin la fila del 3.º: el hueco se nota
  assert.ok(cods(R.validar(r, {})).includes('R05:bloquea'));
});
ok('con acentos y eñes (Moñino, Muñoz) los nombres salen enteros', async () => {
  const e = espec(); e.grupos = { A: [[1, 5, 'Ildefonso Moñino Valls - Anselmo Muñoz Vera', 7, 0, 100, 700, 600]] };
  const r = await P.leerPdf(pdf(e), await pdfjs());
  assert.strictEqual(r.grupos.A[0].pareja, 'Ildefonso Moñino Valls - Anselmo Muñoz Vera');
});
ok('un archivo que no es PDF da un error claro, no una excepción sin explicar', async () => {
  await assert.rejects(async () => P.leerPdf(new Uint8Array([1, 2, 3, 4]), await pdfjs()), /PDF/);
});

console.log('PDF con columna Grupo y PDF con otras columnas (generados con hacer_pdf.py, formato «libre»)');
const C = require('../assets/columnas.js');
// 50 parejas inventadas del grupo A, 7 partidas, diferencia negativa en las últimas, miles con punto y un nombre cortado por Access
const NOM = ['Ana', 'Luis', 'Marta', 'Pau', 'Rosa', 'Toni', 'Elena', 'Hugo', 'Nuria', 'Albert', 'Lola', 'Joan', 'Irene', 'Vicent', 'Berta', 'Mario', 'Julia', 'Sergi', 'Carla', 'Raul'];
const APE = ['Pérez Gil', 'Mora Sanz', 'Roig Mas', 'Vidal Soler', 'Puig', 'Serra Vila', 'Ferrer Bosch', 'Pons', 'Roca', 'Sanz Vila', 'Moñino Valls', 'Muñoz Vera', 'Soler Ruiz', 'Mir Peris'];
const DIFS = Array.from({ length: 50 }, (_, i) => 1000 - i * 40);        // desde 1000 hasta -960
const quincuagena = () => Array.from({ length: 50 }, (_, i) => {
  const gan = Math.max(0, 6 - Math.floor(i / 8)), pf = 2100 - i * 10, dif = DIFS[i];
  let jug = `${NOM[i % 20]} ${APE[i % 14]} - ${NOM[(i * 3 + 7) % 20]} ${APE[(i * 5 + 3) % 14]}`;
  if (i === 20) jug = 'Ana Pérez Gil - Luis Guijarro Mar';                  // nombre cortado
  return { pos: i + 1, g: 'A', num: ((i * 7) % 50) + 1, jug, gan, per: 7 - gan, dif, pf, pc: pf - dif };
});
const COLS_G = [{ k: 'pos', t: 'Posición', x: 42, al: 'r' }, { k: 'g', t: 'Grupo', x: 62, al: 'l' }, { k: 'num', t: 'Pareja', x: 125, al: 'r' }, { k: 'jug', t: null, x: 140, al: 'l' },
  { k: 'gan', t: 'GAN', x: 375, al: 'r' }, { k: 'per', t: 'PER', x: 410, al: 'r' }, { k: 'dif', t: 'Dif. Puntos', x: 462, al: 'r', miles: true, partido: true },
  { k: 'pf', t: 'P. Favor', x: 515, al: 'r', miles: true }, { k: 'pc', t: 'P. Contra', x: 565, al: 'r', miles: true }];
// el mismo contenido con otro orden y otros títulos (Nº, Jugadores, Clas., Cat., PG, PP, A favor, En contra, Saldo)
const COLS_D = [{ k: 'num', t: 'Núm.', x: 30, al: 'l' }, { k: 'jug', t: 'Jugadores', x: 70, al: 'l' }, { k: 'pos', t: 'Clas.', x: 340, al: 'r' }, { k: 'g', t: 'Cat.', x: 360, al: 'l' },
  { k: 'gan', t: 'PG', x: 410, al: 'r' }, { k: 'per', t: 'PP', x: 445, al: 'r' }, { k: 'pf', t: 'A favor', x: 495, al: 'r', miles: true }, { k: 'pc', t: 'En contra', x: 545, al: 'r', miles: true },
  { k: 'dif', t: 'Saldo', x: 585, al: 'r', miles: true }];
const libre = (cols, filas, extra = {}) => ({ formato: 'libre', titulo: 'Campeonato de Ejemplo - Villa Inventada', fecha: '12/03/2027', partidas: 7, filas_por_pagina: 25, cols, filas, ...extra });
const sinGeo = (r) => r.map((x) => { const { _donde, _ref, _hoja, ...resto } = x; return resto; });
const A50 = quincuagena();

ok('formato nuevo (2 páginas, 50 parejas del grupo A, cabecera repetida): se lee solo, con partidas 7, fecha y ninguna línea mala', async () => {
  const r = await P.leerPdf(pdf(libre(COLS_G, A50)), await pdfjs());
  assert.strictEqual(r.paginas, 2);
  assert.deepStrictEqual(r.datos, { nombre: 'Campeonato de Ejemplo - Villa Inventada', fecha: '2027-03-12', lugar: null, organizador: null, partidas: 7 });
  assert.deepStrictEqual(r.lineasMalas, []);
  assert.strictEqual(r.grupos.A.length, 50); assert.strictEqual(r.grupos.B.length, 0);
  assert.deepStrictEqual(r.grupos.A.map((x) => x.puesto), A50.map((x) => x.pos));
  const x = r.grupos.A[49], y = r.grupos.A[20];
  assert.deepStrictEqual([x.num, x.pg, x.pp, x.dif, x.pf, x.pc], [A50[49].num, A50[49].gan, A50[49].per, -960, 1610, 2570]);
  assert.strictEqual(r.grupos.A[0].pf, 2100); assert.strictEqual(y.pareja, 'Ana Pérez Gil - Luis Guijarro Mar');
  assert.ok(!R.validar(r, {}).some((v) => v.gravedad === 'bloquea'), JSON.stringify(R.validar(r, {})));
});
ok('formato nuevo con la pareja XXX con «B» en su fila: queda la última del A, el B empieza después y el B no tiene hueco', async () => {
  const A = A50.slice(0, 5).map((x) => ({ ...x, gan: x.gan, per: 7 - x.gan }));
  const B = [{ pos: 1, g: 'B', num: 12, jug: 'Nuria Pons - Albert Mora', gan: 3, per: 0, dif: 480, pf: 900, pc: 420 }, { pos: 2, g: 'B', num: 14, jug: 'Elena Roca - Hugo Sanz Vila', gan: 2, per: 1, dif: -5, pf: 700, pc: 705 },
    { pos: 3, g: 'B', num: 16, jug: 'Lola Soler Ruiz - Joan Ferrer Bosch', gan: 1, per: 2, dif: -475, pf: 100, pc: 575 }];
  const XXX = { pos: 4, g: 'B', num: 43, jug: 'XXX XXX - ZZZ ZZZ', gan: 0, per: 7, dif: -2100, pf: 0, pc: 2100 };
  const r = await P.leerPdf(pdf(libre(COLS_G, [...A, ...B, XXX])), await pdfjs());
  assert.deepStrictEqual(r.lineasMalas, []); assert.strictEqual(r.rellenos, 1);
  assert.deepStrictEqual(r.grupos.A.map((x) => [x.puesto, !!x.ficticia]), [[1, false], [2, false], [3, false], [4, false], [5, false], [6, true]]);
  assert.deepStrictEqual(r.grupos.B.map((x) => [x.puesto, x.num]), [[1, 12], [2, 14], [3, 16]]);
  assert.ok(!R.validar(r, {}).some((v) => v.gravedad === 'bloquea'), JSON.stringify(R.validar(r, {})));
});
ok('un grupo C en la columna Grupo va a lineasMalas y la validación lo bloquea', async () => {
  const filas = A50.slice(0, 4).concat([{ ...A50[4], g: 'C' }]);
  const r = await P.leerPdf(pdf(libre(COLS_G, filas)), await pdfjs());
  assert.strictEqual(r.lineasMalas.length, 1); assert.ok(/grupo C/.test(r.lineasMalas[0].motivo));
  assert.ok(cods(R.validar(r, {})).includes('P01:bloquea'));
});

// Columnas en otro orden y con otros títulos: no se detecta solo, se pregunta dónde está cada dato
const ASIG_BUENA = { puesto: 2, num: 0, jug: 1, j1: null, j2: null, grupo: 3, pg: 4, pp: 5, dif: 8, pf: 6, pc: 7, lic1: -1, lic2: -1 };
const desordenado = async (filas = A50) => P.leerPdf(pdf(libre(COLS_D, filas)), await pdfjs());
ok('columnas en otro orden: no se detecta solo (ninguna pareja), pero deja la tabla leída por posición, con los títulos y las filas tal como vienen', async () => {
  const r = await desordenado();
  assert.strictEqual(r.grupos.A.length + r.grupos.B.length, 0);
  assert.ok(r.tabla, 'falta la tabla para preguntar las columnas');
  assert.deepStrictEqual(r.tabla.titulos, ['Núm.', 'Jugadores', 'Clas.', 'Cat.', 'PG', 'PP', 'A favor', 'En contra', 'Saldo']);
  assert.strictEqual(r.tabla.filas.length, 50);
  assert.deepStrictEqual(r.tabla.filas[0].celdas, [String(A50[0].num), A50[0].jug, '1', 'A', '6', '1', '2.100', '1.100', '1.000']);
  assert.deepStrictEqual(r.tabla.filas[49].celdas.slice(6), ['1.610', '2.570', '-960']);
  assert.strictEqual(r.tabla.filas[20].celdas[1], 'Ana Pérez Gil - Luis Guijarro Mar');
  assert.deepStrictEqual(r.tabla.datos, { nombre: 'Campeonato de Ejemplo - Villa Inventada', fecha: '2027-03-12', partidas: 7 });
});
ok('el panel adivina por el título y por lo que hay dentro (los jugadores y el grupo, aunque el título sea «Cat.»), y las licencias quedan en «No hay»', async () => {
  const r = await desordenado();
  const a = C.adivinar(r.tabla);
  assert.deepStrictEqual([a.puesto, a.num, a.jug, a.grupo, a.pg, a.pp, a.pf, a.pc, a.dif, a.lic1, a.lic2], [2, 0, 1, 3, 4, 5, 6, 7, 8, -1, -1]);
  const sinPistas = C.adivinar({ origen: 'pdf', titulos: ['a', 'b', 'c', 'd', 'e', 'f'], filas: r.tabla.filas.map((f) => ({ ...f, celdas: f.celdas.slice(2, 8) })) });
  assert.strictEqual(sinPistas.num, null); assert.strictEqual(sinPistas.pf, null);   // sin títulos que lo digan, lo deja sin elegir
});
ok('con la asignación buena sale igual que el formato nuevo leído solo', async () => {
  const solo = await P.leerPdf(pdf(libre(COLS_G, A50)), await pdfjs());
  const r = await desordenado();
  const x = C.aplicar(r.tabla, ASIG_BUENA);
  assert.deepStrictEqual(x.fallos, []);
  assert.deepStrictEqual(sinGeo(x.r.grupos.A), sinGeo(solo.grupos.A)); assert.deepStrictEqual(x.r.grupos.B, solo.grupos.B);
  assert.deepStrictEqual(x.r.datos, solo.datos); assert.strictEqual(x.r.origen, 'pdf'); assert.deepStrictEqual(x.r.lineasMalas, []);
  assert.strictEqual(x.muestra.length, 3);
  assert.ok(!R.validar(x.r, {}).some((v) => v.gravedad === 'bloquea'), JSON.stringify(R.validar(x.r, {})));
  assert.deepStrictEqual(R.construir(x.r, null).clasificacion, R.construir(solo, null).clasificacion);
});
ok('con «Grupo: no hay» y «Diferencia: calcularla» también sale igual (todos en el A)', async () => {
  const solo = await P.leerPdf(pdf(libre(COLS_G, A50)), await pdfjs());
  const x = C.aplicar((await desordenado()).tabla, { ...ASIG_BUENA, grupo: -1, dif: -1 });
  assert.deepStrictEqual(x.fallos, []); assert.deepStrictEqual(sinGeo(x.r.grupos.A), sinGeo(solo.grupos.A));
});
ok('«Jugador 1» y «Jugador 2» por separado: el PDF los une con « - »', async () => {
  const filas = A50.map((x) => { const [a, b] = x.jug.split(' - '); return { ...x, jug: a, jug2: b }; });
  const cols = [...COLS_D.slice(0, 2), { k: 'jug2', t: 'Compañero', x: 200, al: 'l' }, ...COLS_D.slice(2)];
  const r = await P.leerPdf(pdf(libre(cols, filas)), await pdfjs());
  assert.strictEqual(r.tabla.titulos.length, 10);
  const x = C.aplicar(r.tabla, { puesto: 3, num: 0, jug: null, j1: 1, j2: 2, grupo: 4, pg: 5, pp: 6, dif: 9, pf: 7, pc: 8, lic1: -1, lic2: -1 });
  assert.deepStrictEqual(x.fallos, []); assert.strictEqual(x.r.grupos.A[0].pareja, A50[0].jug);
});
ok('una asignación equivocada la rechaza la comprobación, con la fila y el dato en español: A favor y En contra cambiados', async () => {
  const x = C.aplicar((await desordenado()).tabla, { ...ASIG_BUENA, pf: 7, pc: 6 });
  assert.ok(x.fallos.length > 0);
  assert.ok(/fila|pareja/i.test(x.fallos[0]) && /diferencia/i.test(x.fallos[0]), x.fallos[0]);
});
ok('Puesto tomado de la columna de las ganadas: los puestos no van seguidos', async () => {
  const x = C.aplicar((await desordenado()).tabla, { ...ASIG_BUENA, puesto: 4, pg: 2 });
  assert.ok(x.fallos.some((f) => /puestos tienen que ir seguidos/i.test(f)), x.fallos.join(' | '));
});
ok('un nº de pareja repetido en el archivo: dice cuál y en qué filas, y no deja seguir', async () => {
  const x = C.aplicar((await desordenado(A50.map((f, i) => (i === 1 ? { ...f, num: A50[0].num } : f)))).tabla, ASIG_BUENA);
  assert.ok(x.fallos.some((f) => new RegExp(`nº de pareja ${A50[0].num} sale dos veces`, 'i').test(f)), x.fallos.join(' | '));
});
ok('Perdidas puesto en la columna del saldo: ganadas + perdidas no es igual en todas las filas del grupo A', async () => {
  const x = C.aplicar((await desordenado()).tabla, { ...ASIG_BUENA, pp: 8, dif: -1 });
  assert.ok(x.fallos.some((f) => /ganadas|perdidas|partidas/i.test(f)), x.fallos.join(' | '));
});
ok('Grupo y Ganadas cambiados: dice qué fila tiene un grupo que no es A ni B', async () => {
  const x = C.aplicar((await desordenado()).tabla, { ...ASIG_BUENA, grupo: 4, pg: 3 });
  assert.ok(x.fallos.some((f) => /el grupo es «\d»: solo caben el grupo A y el B/.test(f) && /línea \d+/.test(f)), x.fallos.join(' | '));
});
ok('dos datos en la misma columna: no deja', async () => {
  const x = C.aplicar((await desordenado()).tabla, { ...ASIG_BUENA, pp: 4 });
  assert.ok(x.fallos.some((f) => /dos datos|misma columna/i.test(f)), x.fallos.join(' | '));
});
ok('un dato obligatorio sin elegir: lo dice y no deja', async () => {
  const x = C.aplicar((await desordenado()).tabla, { ...ASIG_BUENA, pf: null });
  assert.ok(x.fallos.some((f) => /A favor/.test(f)), x.fallos.join(' | '));
});
ok('el relleno XXX con «B» y otras columnas: sale la última del A igual que si se hubiera leído solo', async () => {
  const A = A50.slice(0, 5);
  const B = [{ pos: 1, g: 'B', num: 12, jug: 'Nuria Pons - Albert Mora', gan: 3, per: 0, dif: 480, pf: 900, pc: 420 }, { pos: 2, g: 'B', num: 14, jug: 'Elena Roca - Hugo Sanz Vila', gan: 2, per: 1, dif: -5, pf: 700, pc: 705 }];
  const XXX = { pos: 3, g: 'B', num: 43, jug: 'XXX XXX - ZZZ ZZZ', gan: 0, per: 7, dif: -2100, pf: 0, pc: 2100 };
  const solo = await P.leerPdf(pdf(libre(COLS_G, [...A, ...B, XXX])), await pdfjs());
  const r = await P.leerPdf(pdf(libre(COLS_D, [...A, ...B, XXX])), await pdfjs());
  const x = C.aplicar(r.tabla, ASIG_BUENA);
  assert.deepStrictEqual(x.fallos, []);
  assert.deepStrictEqual(sinGeo(x.r.grupos.A), sinGeo(solo.grupos.A)); assert.deepStrictEqual(sinGeo(x.r.grupos.B), sinGeo(solo.grupos.B));
  assert.strictEqual(x.r.grupos.A[5].ficticia, true); assert.strictEqual(x.r.rellenos, 1);
});
ok('el formato de antes (sin columna Grupo, con rótulos) no pasa por la tabla: se lee solo y no trae tabla', async () => {
  const r = await P.leerPdf(pdf(espec()), await pdfjs());
  assert.ok(r.grupos.A.length > 0); assert.ok(!r.tabla);
});
ok('un PDF que no es una clasificación (texto suelto) no trae tabla: sigue siendo «otro archivo»', async () => {
  const filas = [{ k: 1 }, { k: 2 }];
  const r = await P.leerPdf(pdf(libre([{ k: 'k', t: 'Número', x: 100, al: 'l' }], filas)), await pdfjs());
  assert.strictEqual(r.grupos.A.length + r.grupos.B.length, 0); assert.ok(!r.tabla);
});

(async () => {
  for (const [nombre, fn] of pruebas) {
    try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); }
  }
  console.log(`\n${hechos} bien, ${fallos} mal`);
  process.exit(fallos ? 1 : 0);
})();
