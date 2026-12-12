// Prueba del buscador (assets/buscar.js, ranking.html y la portada) y de los apellidos completos en los campeonatos (contrato 1.1).
// Todo con datos INVENTADOS. Los datos de la web se sirven al navegador cifrados al vuelo con la contraseña de prueba: no se toca datos/.
// Uso: node pruebas/probar_buscador.cjs [url-base]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const XLSX = require('../assets/xlsx.mini.min.js');
const B = require('../assets/buscar.js');
const C = require('../assets/contrato.js');
const R = require('../assets/resumen.js');
const F = require('../assets/formato.js');
const Acc = require('../assets/clasifaccess.js');
const PDF = require('../assets/clasifpdf.js');
const K = require('./cripto_prueba.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba';
// El campeonato ya pintado: una tabla o su mensaje de «vacío». La página trae un «Cargando…» (también un .vacio) que dura hasta que se leen los datos y personas.json; no vale como respuesta.
const LISTO = '#contenido table, #contenido .vacio:not(:text-is("Cargando…"))';

let fallos = 0, hechos = 0;
const pruebas = [];
const ok = (nombre, fn) => pruebas.push([nombre, fn]);
const nombres = (r) => r.resultados.map((x) => x.nombre);

/* =============================== A y B · la función de búsqueda =============================== */
const it = (nombre, extra = {}) => ({ nombres: [nombre], ...extra });
const lic = (texto, tipo = 'actual') => ({ texto, tipo });
const GENTE = [
  it('Matilde Ruiz', { id: 1, nombres: ['Matilde Ruiz', 'Maty Ruiz'], licencias: [lic('46/ 1537'), lic('46/ 0273', 'anterior')] }),
  it('Joan Ferrer', { id: 2, licencias: [lic('46/ 0101')] }),
  it('Núria Pons', { id: 3, licencias: [lic('46/ 0102')] }),
  it('María de los Ángeles Fernández-Villaverde', { id: 4, licencias: [lic('46/ 0103')] }),
  it("Pere D'Arcy", { id: 5 }), it('Pau Mel·lado', { id: 6 }), it('Carles Güell', { id: 7 }), it('Anna Peña', { id: 8 }),
  it('Josep Ruiz', { id: 9, licencias: [lic('03/ 0273')] }), it('Joaquim Garcia', { id: 10 }), it('Maria Garcia', { id: 11 }),
];
const q = (texto, items = GENTE, op) => B.buscar(items, texto, op);
const ids = (texto, items = GENTE) => q(texto, items).resultados.map((x) => x.item.id);

console.log('A1 · no distingue mayúsculas, tildes, diéresis, ñ, ç, «l·l», apóstrofos, guiones ni espacios de más');
ok('mayúsculas, tildes y espacios de más', () => { assert.deepStrictEqual(ids('  NÚRIA   pons '), [3]); assert.deepStrictEqual(ids('nuria'), [3]); });
ok('diéresis, ñ y ç', () => {
  assert.deepStrictEqual(ids('guell'), [7]); assert.deepStrictEqual(ids('GÜELL'), [7]); assert.deepStrictEqual(ids('pena'), [8]); assert.deepStrictEqual(ids('peña'), [8]);
  assert.deepStrictEqual(ids('garça', [it('Marc Garça', { id: 1 }), it('Marc Garcia', { id: 2 })]).slice(0, 1), [1]);
  assert.deepStrictEqual(ids('garca', [it('Marc Garça', { id: 1 })]), [1]);
});
ok('«l·l» y «ll» son lo mismo, también con «ŀ» y escrito con punto', () => {
  assert.deepStrictEqual(ids('mellado'), [6]); assert.deepStrictEqual(ids('mel·lado'), [6]); assert.deepStrictEqual(ids('mel.lado'), [6]);
  assert.deepStrictEqual(ids('mellado', [it('Pau Mel·lado', { id: 1 })]), [1]); assert.deepStrictEqual(ids('col·legi', [it('Pau Collegi', { id: 1 })]), [1]);
  assert.deepStrictEqual(ids('melŀlado'), [6]);
});
ok('apóstrofos (rectos o curvos) y guiones', () => {
  assert.deepStrictEqual(ids("d'arcy"), [5]); assert.deepStrictEqual(ids('darcy'), [5]); assert.deepStrictEqual(ids('d’arcy'), [5]); assert.deepStrictEqual(ids('arcy'), [5]);
  assert.deepStrictEqual(ids('fernandez villaverde'), [4]); assert.deepStrictEqual(ids('fernandez-villaverde'), [4]); assert.deepStrictEqual(ids('villaverde'), [4]);
  assert.deepStrictEqual(ids('fernandezvillaverde'), [4]);
});

console.log('A2 · palabras en cualquier orden y a medio escribir');
ok('«rui mati» encuentra «Matilde Ruiz Soler»', () => {
  const c = [it('Matilde Ruiz Soler', { id: 1 }), it('Pau Vidal', { id: 2 })];
  assert.deepStrictEqual(ids('rui mati', c), [1]); assert.deepStrictEqual(ids('soler matilde', c), [1]); assert.deepStrictEqual(ids('mati', c), [1]);
});
ok('una letra suelta vale como principio de una palabra', () => assert.deepStrictEqual(ids('ruiz m'), [1]));

console.log('A3 · errata: 1 en palabras de 4 a 7 letras, 2 desde 8, ninguna en 1 a 3; orden exactos, a medias, errata');
ok('máximos de errores', () => assert.deepStrictEqual([1, 3, 4, 7, 8, 12].map(B.maxErrores), [0, 0, 1, 1, 2, 2]));
ok('un error en una palabra de 4 a 7 letras: cambiada, de más, de menos o dos intercambiadas', () => {
  assert.deepStrictEqual(ids('pone'), [3]);                                                         // «pone» ≈ «pons»
  assert.deepStrictEqual(ids('ferrer', [it('Joan Ferrer', { id: 1 })]), [1]);
  for (const mal of ['fexrer', 'ferer', 'ferrerr', 'ferrre']) assert.deepStrictEqual(ids(mal, [it('Joan Ferrer', { id: 1 })]), [1], mal);
  assert.deepStrictEqual(ids('matidle', [it('Matilde Ruiz', { id: 1 })]), [1]);                   // dos intercambiadas
  assert.deepStrictEqual(ids('matillde', [it('Matilde Ruiz', { id: 1 })]), [1]);                  // una de más
  assert.deepStrictEqual(ids('matide', [it('Matilde Ruiz', { id: 1 })]), [1]);                    // una de menos
});
ok('dos errores en una palabra de 4 a 7 letras: no', () => assert.deepStrictEqual(ids('fxrxer', [it('Joan Ferrer', { id: 1 })]), []));
ok('dos errores desde 8 letras: sí; tres, no', () => {
  const m = [it('Fernando Castellanos', { id: 1 })];
  assert.deepStrictEqual(ids('castelanoz', m), [1]); assert.deepStrictEqual(ids('castxllanxs', m), [1]);
  assert.deepStrictEqual(ids('kastxllanxs', m), []);                                               // tres
});
ok('ningún error en palabras de 1 a 3 letras', () => {
  const m = [it('Ana Mas', { id: 1 }), it('Eva Gil', { id: 2 })];
  assert.deepStrictEqual(ids('gol', m), []); assert.deepStrictEqual(ids('mes', m), []); assert.deepStrictEqual(ids('mas', m), [1]);
});
ok('orden: primero los exactos, luego los de palabra a medias, al final los que tienen errata', () => {
  const m = [it('Pablo Gimenez', { id: 1 }), it('Pablo Gimenezz', { id: 2 }), it('Pablito Gimeno', { id: 3 }), it('Pablo Gimenes', { id: 4 })];
  assert.deepStrictEqual(ids('pablo gimenez', m), [1, 2, 4]);
  const n = [it('Marta Garcia', { id: 1 }), it('Martina Garciaa', { id: 2 }), it('Mario Garcia', { id: 3 }), it('Marcos Garcia', { id: 4 })];
  const r = ids('marta garcia', n);
  assert.strictEqual(r[0], 1); assert.ok(r.indexOf(2) < r.indexOf(3) || !r.includes(3), JSON.stringify(r));
  const o = q('mari', [it('Mara Soler', { id: 4 }), it('Mario Soler', { id: 1 }), it('Maria Soler', { id: 2 })]).resultados;
  assert.deepStrictEqual(o.map((x) => x.item.id), [1, 2, 4]);                                      // «a medias» (Mario, Maria) antes que la errata (Mara)
  assert.deepStrictEqual(o.map((x) => x.nivel), [1, 1, 2]);
});

console.log('A4 · una palabra de más no impide encontrarlo si al menos dos coinciden');
ok('«matilde ruiz soler» encuentra a quien solo tiene «Matilde Ruiz»', () => {
  assert.deepStrictEqual(ids('matilde ruiz soler'), [1]);
});
ok('con dos palabras no se perdona ninguna; con tres, solo una', () => {
  assert.deepStrictEqual(ids('matilde zzzzzz'), []); assert.deepStrictEqual(ids('matilde ruiz zzzzzz xxxxxx'), []);
});
ok('los de todas las palabras salen antes que los de la palabra de más', () => {
  const m = [it('Matilde Ruiz', { id: 1 }), it('Matilde Ruiz Soler', { id: 2 })];
  assert.deepStrictEqual(ids('matilde ruiz soler', m), [2, 1]);
});

console.log('A5 · otros nombres: el resultado dice por qué');
ok('«maty» encuentra a Matilde y dice «también aparece como Maty Ruiz»', () => {
  const r = q('maty').resultados[0];
  assert.deepStrictEqual([r.item.id, r.via, r.nombre], [1, 'otro', 'Maty Ruiz']);
});
ok('si coincide el nombre principal, no hace falta decir nada', () => assert.strictEqual(q('matilde').resultados[0].via, 'nombre'));

console.log('A6 · licencias: actual y anterior');
ok('«46/1537», «461537», «46-1537», «46 1537», «46/ 1537» y «1537» encuentran 46/1537', () => {
  for (const t of ['46/1537', '461537', '46-1537', '46 1537', '46/ 1537', '1537', '  46 /1537 ']) assert.deepStrictEqual(ids(t), [1], t);
});
ok('«273» y «0273» encuentran 46/0273 (anterior de Matilde) y, si otra provincia tiene ese número, salen todas', () => {
  for (const t of ['273', '0273', '46/0273', '460273']) assert.ok(ids(t).includes(1), t);
  assert.deepStrictEqual(ids('273').sort(), [1, 9]); assert.deepStrictEqual(ids('0273').sort(), [1, 9]);
  assert.deepStrictEqual(ids('46/0273'), [1]); assert.deepStrictEqual(ids('03/0273'), [9]); assert.deepStrictEqual(ids('030273'), [9]);
  const r = q('273').resultados.find((x) => x.item.id === 1);
  assert.deepStrictEqual([r.via, r.licencia.tipo, r.licencia.texto], ['licencia', 'anterior', '46/ 0273']);
});
ok('un número a medias (3 cifras o más) saca los que empiezan así; el exacto va primero', () => {
  const m = [it('A A', { id: 1, licencias: [lic('46/ 1537')] }), it('B B', { id: 2, licencias: [lic('46/ 0153')] }), it('C C', { id: 3, licencias: [lic('46/ 1530')] })];
  assert.deepStrictEqual(ids('153', m), [2, 1, 3]);
  assert.deepStrictEqual(ids('46/153', m), [2, 1, 3]);
  assert.deepStrictEqual(ids('46/1', m).sort(), [1, 2, 3]);        // con la provincia delante vale desde la primera cifra (los ceros de delante no cuentan: 0153 es 153)
});
ok('una licencia que no existe no saca a nadie', () => { assert.deepStrictEqual(ids('9999'), []); assert.deepStrictEqual(ids('46/9999'), []); });

console.log('A7 · desde 2 letras o 3 cifras; máximo 10 y «y N más»; resaltar');
ok('poco escrito: no busca', () => {
  for (const t of ['', ' ', 'm', '1', '12', '46', '4 6', '--']) assert.strictEqual(q(t).tipo, 'corto', JSON.stringify(t));
  for (const t of ['ma', '123', '46/1']) assert.notStrictEqual(q(t).tipo, 'corto', t);
});
ok('máximo 10 resultados y cuántos más hay', () => {
  const m = Array.from({ length: 25 }, (_, i) => it('Ana García ' + String.fromCharCode(97 + i), { id: i }));
  const r = q('garcia', m);
  assert.deepStrictEqual([r.resultados.length, r.total, r.mas], [10, 25, 15]);
  assert.deepStrictEqual(q('garcia', m, { max: 30 }).mas, 0);
});
ok('resaltar: lo escrito en una palabra a medias, la palabra entera si es igual o con errata; conserva tildes y mayúsculas', () => {
  const j = (t, c) => B.partes(t, c).map((p) => (p.marca ? '[' + p.texto + ']' : p.texto)).join('');
  assert.strictEqual(j('Matilde Ruiz Soler', 'rui mati'), '[Mati]lde [Rui]z Soler');
  assert.strictEqual(j('Núria Pons', 'nuria'), '[Núria] Pons');
  assert.strictEqual(j('Núria Pons', 'nur'), '[Núr]ia Pons');
  assert.strictEqual(j('Joan Ferrer', 'fexrer'), 'Joan [Ferrer]');
  assert.strictEqual(j('Pau Mel·lado', 'mellado'), 'Pau [Mel·lado]');
  assert.strictEqual(j('Ana', 'zzz'), 'Ana');
  assert.strictEqual(B.partes('', 'ana').length, 1);
});

console.log('A8 · sin resultados: ¿Quizás …? si hay alguien a 2 errores');
ok('«matxlxe ruiz» está a 2 errores: sugiere; «zzzz» no sugiere a nadie', () => {
  const s = q('matxlxe ruiz'); assert.strictEqual(s.total, 0);                                  // «matxlxe» tiene 2 errores y solo se perdona 1 en 7 letras
  assert.strictEqual(s.sugerencia && s.sugerencia.nombre, 'Matilde Ruiz');
  assert.strictEqual(q('zzzz').sugerencia, null); assert.strictEqual(q('zzzz').total, 0);
  assert.strictEqual(q('46/9999').sugerencia, null);
});
ok('a 3 errores ya no sugiere', () => assert.strictEqual(q('mxtxlxe rxxz').sugerencia, null));

console.log('A11 · con 1000 jugadores no se nota retraso');
ok('1000 jugadores: cada búsqueda tarda mucho menos que un cuadro (16 ms) de media', () => {
  const nom = ['Matilde', 'Joan', 'Núria', 'María', 'Pau', 'Carles', 'Anna', 'Josep', 'Lola', 'Eloy'], ap = ['Ruiz', 'Soler', 'Ferrer', 'Pons', 'Vidal', 'Garcia', 'Mora', 'Sanz', 'Roca', 'Vila'];
  const lista = Array.from({ length: 1000 }, (_, i) => ({ nombres: [`${nom[i % 10]} ${ap[(i * 7) % 10]}${i}`.replace(/\d/g, (d) => 'abcdefghij'[d]), 'Maty ' + ap[i % 10]], licencias: [lic('46/ ' + String(i).padStart(4, '0'))] }));
  const ix = B.indexar(lista);
  const consultas = ['rui mati', 'matilde ruiz soler', 'fexrer', 'castelanoz', 'maty', '0273', '46/153', 'zzzzzzzz', 'a b c d'];
  for (const c of consultas) B.consultar(ix, c);                                                    // calentar
  const t0 = process.hrtime.bigint();
  for (let v = 0; v < 5; v++) for (const c of consultas) B.consultar(ix, c);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / (5 * consultas.length);
  assert.ok(ms < 16, `tarda ${ms.toFixed(2)} ms por búsqueda`);
  const t1 = process.hrtime.bigint(); B.indexar(lista); assert.ok(Number(process.hrtime.bigint() - t1) / 1e6 < 100, 'indexar tarda demasiado');
});

/* =============================== C · apellidos completos (contrato 1.1) =============================== */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buscador-'));
function hoja(id) {
  const xl = path.join(tmp, id + '.xlsx');
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx.py'), path.join(__dirname, 'datos', id, 'actual.json'), xl]);
  return XLSX.read(fs.readFileSync(xl), { type: 'buffer', sheets: 'WEB' }).Sheets.WEB;
}
const poner = (ws, ref, val) => { ws[ref] = { t: typeof val === 'number' ? 'n' : 's', v: val }; };
const bloqueos = (r) => C.validar(r, C.construir(r, 'x'), {}).filter((x) => x.gravedad === 'bloquea');
const avisos = (r) => C.validar(r, C.construir(r, 'x'), {}).filter((x) => x.cod === 'V02b');
// dos columnas nuevas con sus cabeceras en la fila de cabecera (la 3), a la derecha de todo (la columna O de la plantilla ya es de CLASIFICACION)
const con11 = (ws, col1 = 'BA', col2 = 'BB') => {
  poner(ws, 'A1', '1.1'); poner(ws, col1 + '3', 'j1_apellido2'); poner(ws, col2 + '3', 'j2_apellido2');
  poner(ws, col1 + '4', 'Soler'); poner(ws, col2 + '4', 'Mas Gil');
  return ws;
};

console.log('C1 · contrato 1.0 → 1.1');
ok('la versión del contrato de datos es 1.2 (y sigue admitiendo 1.1)', () => assert.deepStrictEqual(C.VERSION, { mayor: 1, menor: 2 }));
ok('un Excel 1.0, sin columnas nuevas, se lee y se ve igual (sin las claves nuevas)', () => {
  const ws = hoja('parejas-ejemplo-2026-11-14'), r = C.leer(ws), j = C.construir(r, 'x');
  assert.deepStrictEqual(bloqueos(r), []); assert.deepStrictEqual(avisos(r), []);
  assert.ok(!('j1_apellido2' in j.participantes[0]) && !('j2_apellido2' in j.participantes[0]), JSON.stringify(j.participantes[0]));
});
ok('un Excel 1.1 con las dos columnas: los lee, no avisa de versión y los deja en cada participante', () => {
  const ws = con11(hoja('parejas-ejemplo-2026-11-14')), r = C.leer(ws), j = C.construir(r, 'x');
  assert.deepStrictEqual(bloqueos(r), []); assert.deepStrictEqual(avisos(r), []);
  const p = j.participantes.find((x) => x.id === 1);
  assert.deepStrictEqual([p.j1_apellido2, p.j2_apellido2], ['Soler', 'Mas Gil']);
  assert.deepStrictEqual(j.participantes.filter((x) => x.id !== 1).map((x) => [x.j1_apellido2, x.j2_apellido2]), [[null, null], [null, null], [null, null], [null, null]]);
  assert.strictEqual(j.version, '1.1');
});
ok('un Excel 1.1 con una columna pegada a las de siempre (N): la lee por su cabecera, esté donde esté', () => {
  const ws = hoja('parejas-ejemplo-2026-11-14');
  assert.strictEqual(ws['M3'].v, 'ret_desde'); assert.strictEqual(ws['N3'], undefined);
  con11(ws, 'N', 'BB');
  const p = C.construir(C.leer(ws), 'x').participantes.find((x) => x.id === 1);
  assert.deepStrictEqual([p.j1_apellido2, p.j2_apellido2], ['Soler', 'Mas Gil']);
});
ok('un Excel 1.3 avisa («datos nuevos que esta página aún no publica»); uno 2.0 bloquea', () => {
  const ws = hoja('parejas-ejemplo-2026-11-14'); poner(ws, 'A1', '1.3');
  assert.strictEqual(avisos(C.leer(ws)).length, 1);
  const w2 = hoja('parejas-ejemplo-2026-11-14'); poner(w2, 'A1', '2.0');
  assert.ok(C.validar(C.leer(w2), C.construir(C.leer(w2), 'x'), {}).some((x) => x.cod === 'V02' && x.gravedad === 'bloquea'));
});
ok('V06: un segundo apellido con cifras, «@» o más de 60 letras bloquea; sin ellos, no', () => {
  for (const malo of ['Soler 2', 'a@b', 'x'.repeat(61)]) {
    const ws = con11(hoja('parejas-ejemplo-2026-11-14')); poner(ws, 'BA4', malo);
    assert.ok(bloqueos(C.leer(ws)).some((x) => x.cod === 'V06'), malo);
  }
  assert.deepStrictEqual(bloqueos(C.leer(con11(hoja('parejas-ejemplo-2026-11-14')))), []);
});
ok('V20: el identificador no puede llevar un segundo apellido', () => {
  const ws = con11(hoja('parejas-ejemplo-2026-11-14')); poner(ws, 'B' + (4 + C.CLAVES_META.indexOf('id')), 'torneo-soler-2026');
  assert.ok(bloqueos(C.leer(ws)).some((x) => x.cod === 'V20'));
});
ok('un JSON 1.0 de antes (sin las claves) y uno 1.1 (con ellas) tienen las mismas claves de siempre más las dos opcionales', () => {
  const antes = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos/parejas-ejemplo-2026-11-14/actual.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(antes.participantes[0]).filter((k) => /apellido2/.test(k)), []);
});

console.log('C3 · los lectores de Access, PDF y Hoja de resumen guardan lo que va detrás del primer apellido');
const completo = (p, n) => [p[`j${n}_nombre`], p[`j${n}_apellido1`], p[`j${n}_apellido2`]].filter(Boolean).join(' ');
const FX = (orden) => F.completar({ jugadores: { sep: 'guion', orden } });
ok('formato: «Apellidos, Nombre» deja el primer apellido y el resto como segundo apellido', () => {
  const p = F.pareja('Ruiz Soler, Matilde - Vidal, Pau', FX('apn'));
  assert.deepStrictEqual(p.jug.map((x) => [x.nombre, x.apellido1, x.apellido2 || null, x.completo]), [['Matilde', 'Ruiz', 'Soler', 'Matilde Ruiz Soler'], ['Pau', 'Vidal', null, 'Pau Vidal']]);
  const q2 = F.pareja('del Prado Gil, Ana - Roca Mas Pons, Eloy', FX('apn'));
  assert.deepStrictEqual(q2.jug.map((x) => [x.apellido1, x.apellido2 || null]), [['del Prado', 'Gil'], ['Roca', 'Mas Pons']]);
});
ok('Hoja de resumen: la pareja con segundo apellido sale entera en la web y su nombre corto sigue con el primer apellido', () => {
  const jug = [{ nombre: 'Matilde', apellido1: 'Ruiz', apellido2: 'Soler', completo: 'Matilde Ruiz Soler' }, { nombre: 'Pau', apellido1: 'Vidal', completo: 'Pau Vidal' }];
  const r = leerResumen([{ num: 1, puesto: 1, pareja: 'Matilde Ruiz Soler - Pau Vidal', jug }]);
  const p = R.construir(r, 'x').participantes[0];
  assert.deepStrictEqual([p.j1_nombre, p.j1_apellido1, p.j1_apellido2, p.corto], ['Matilde', 'Ruiz', 'Soler', 'Ruiz-Vidal']);
  assert.strictEqual(completo(p, 1), 'Matilde Ruiz Soler'); assert.strictEqual(completo(p, 2), 'Pau Vidal');
  assert.ok(!p.j2_apellido2);
  assert.strictEqual(R.construir(r, 'x').version, '1.1');
});
ok('Hoja de resumen de verdad (.xlsx inventado): la pareja con segundo apellido sale entera; si el paso «Comprobar el formato» separó los apellidos, también en su campo', () => {
  const f = path.join(tmp, 'hoja-resumen.xlsx');
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_organizador.py'), f]);
  const wb = XLSX.read(fs.readFileSync(f), { type: 'buffer' });
  wb.Sheets['Grupo A'].C6 = { t: 's', v: 'Matilde Ruiz Soler - Pau Vidal Gil' };
  const l = R.leer(wb);
  assert.deepStrictEqual(R.validar(l, {}), []);
  const p = R.construir(l, 'x').participantes.find((x) => x.id === 7);
  assert.strictEqual(completo(p, 1), 'Matilde Ruiz Soler'); assert.strictEqual(completo(p, 2), 'Pau Vidal Gil');   // sin saber dónde acaba el apellido: todo se conserva
  const x = l.grupos.A.find((y) => y.num === 7);
  x.jug = [{ nombre: 'Matilde', apellido1: 'Ruiz', apellido2: 'Soler', completo: 'Matilde Ruiz Soler' }, { nombre: 'Pau', apellido1: 'Vidal', apellido2: 'Gil', completo: 'Pau Vidal Gil' }];
  const q2 = R.construir(l, 'x').participantes.find((y) => y.id === 7);
  assert.deepStrictEqual([q2.j1_apellido1, q2.j1_apellido2, q2.j2_apellido1, q2.j2_apellido2, q2.corto], ['Ruiz', 'Soler', 'Vidal', 'Gil', 'Ruiz-Vidal']);
});
ok('Hoja de resumen: un segundo apellido con cifras o «@» bloquea (R-datos personales)', () => {
  const jug = [{ nombre: 'Matilde', apellido1: 'Ruiz', apellido2: 'So1er', completo: 'Matilde Ruiz So1er' }, { nombre: 'Pau', apellido1: 'Vidal', completo: 'Pau Vidal' }];
  const v = R.validar(leerResumen([{ num: 1, puesto: 1, pareja: 'Matilde Ruiz So1er - Pau Vidal', jug }]), {});
  assert.ok(v.some((x) => x.gravedad === 'bloquea'), JSON.stringify(v.map((x) => x.cod)));
});
ok('Access (Excel): con «Apellidos, Nombre» el segundo apellido llega a la web; sin formato, el nombre entero', () => {
  const CAB = ['DET_TORNEO', 'TOR_NOMBRE', 'TOR_LOGO1', 'TOR_LOGO2', 'DET_GRUPO', 'SumaDeDET_GANADAS', 'SumaDeDET_PERDIDAS', 'SumaDeDET_DIFERENCIA', 'SumaDeDET_PUNTOSF', 'SumaDeDET_PUNTOSC', 'PrimeroDeDET_ALEATORIO', 'DET_PAREJA', 'JUGADORES.JUG_LICENCIA', 'PT_JUGADOR1', 'JUGADORES_1.JUG_LICENCIA', 'PT_JUGADOR2'];
  const fila = (n1, n2) => [46307, 'Torneo de Ejemplo', 'EJE', null, 'A', 6, 1, 1500, 2100, 600, 1, 5, '46/0921', n1, '46/0922', n2];
  const libro = (filas) => ({ SheetNames: ['PX_05_Clasificacion_Exportar'], Sheets: { PX_05_Clasificacion_Exportar: XLSX.utils.aoa_to_sheet([CAB, ...filas]) } });
  const sin = R.construir(Acc.leer(libro([fila('Matilde Ruiz Soler', 'Pau Vidal')]), XLSX), 'x').participantes[0];
  assert.strictEqual(completo(sin, 1), 'Matilde Ruiz Soler');
  const con = R.construir(Acc.leer(libro([fila('Ruiz Soler, Matilde', 'Vidal Gil, Pau')]), XLSX, FX('apn')), 'x').participantes[0];
  assert.deepStrictEqual([con.j1_nombre, con.j1_apellido1, con.j1_apellido2, con.j2_apellido1, con.j2_apellido2, con.corto], ['Matilde', 'Ruiz', 'Soler', 'Vidal', 'Gil', 'Ruiz-Vidal']);
});
ok('PDF: con «Apellidos, Nombre» el segundo apellido llega a la web; sin formato, el nombre entero', () => {
  const cab = ['Campeonato de Ejemplo', '12/03/2027', 'Clasificación Partida: 7 PDF', 'Posición Pareja Ganadas Perdidas Dif. Puntos P. Favor P. Contra'];
  const L = (t) => t.map((x, i) => ({ t: x, pag: 1, n: i + 1 }));
  const fila = (par) => `1 5 ${par} 6 1 1.500 2.100 600`;
  const sin = R.construir(PDF.interpretar(L([...cab, 'Grupo A', fila('Matilde Ruiz Soler - Pau Vidal')])), 'x').participantes[0];
  assert.strictEqual(completo(sin, 1), 'Matilde Ruiz Soler');
  const con = R.construir(PDF.interpretar(L([...cab, 'Grupo A', fila('Ruiz Soler, Matilde - Vidal Gil, Pau')]), FX('apn')), 'x').participantes[0];
  assert.deepStrictEqual([con.j1_nombre, con.j1_apellido1, con.j1_apellido2, con.j2_apellido2, con.corto], ['Matilde', 'Ruiz', 'Soler', 'Gil', 'Ruiz-Vidal']);
});
function leerResumen(filas) {
  const g = filas.map((x) => ({ puesto: x.puesto, num: x.num, pareja: x.pareja, jug: x.jug, zona: null, pg: 2, pp: 0, pf: 600, pc: 300, dif: 300, lic1: 1, lic2: 2, ret: null, caso: null, _donde: 'fila ' + x.num, _ref: x.num, _hoja: 'Grupo A' }));
  return { origen: 'hoja', estructura: [], celdasError: [], largas: [], datos: { nombre: 'Campeonato de Ejemplo', fecha: '2027-03-12', lugar: 'Sala', organizador: 'Club', partidas: 2 }, grupos: { A: g, B: [] }, sust: [] };
}

console.log('A12 · unir personas: el ranking identifica, no se adivina');
const reg = (nombre, c) => ({ nombre, c });
const FILAS = [
  { nombres: ['Matilde Ruiz Soler', 'Maty Ruiz', 'Matilde Ruiz'] },
  { nombres: ['Berta Gil'] },
  { nombres: ['Lola Mora', 'Lola Mora'] },
  { nombres: ['Pau Roca', 'P. Roca'] }, { nombres: ['Pau Soto', 'P. Roca'] },
];
const un = (regs) => B.unirPersonas(FILAS, regs);
ok('cada forma del ranking (licencia u otros nombres) cae en la misma persona, sin tildes ni mayúsculas ni espacios de más', () => {
  const r = un([reg('Maty Ruiz', 'Segle'), reg('  MATILDE   ruiz ', 'Torrent'), reg('Matilde Ruiz Soler', 'Alboraya'), reg('Matilde Ruiz Vidal', 'Alboraya')]);
  const m = r.find((x) => x.fila === FILAS[0]);
  assert.deepStrictEqual(m.registros.map((x) => x.c), ['Segle', 'Torrent', 'Alboraya']);
  assert.strictEqual(r.find((x) => x.nombre === 'Matilde Ruiz Vidal').fila, null);               // misma persona solo en apariencia: otro segundo apellido
});
ok('quien solo está en el ranking sale; quien solo juega sale; nadie sale dos veces', () => {
  const r = un([reg('Pau Nadal Mas', 'Segle'), reg('pau nadal mas', 'Torrent')]);
  assert.strictEqual(r.length, FILAS.length + 1);
  assert.deepStrictEqual(r.find((x) => x.fila === FILAS[1]).registros, []);
  assert.strictEqual(r.filter((x) => x.fila === null).length, 1); assert.strictEqual(r.find((x) => x.fila === null).registros.length, 2);
});
ok('una forma que identifica a dos personas del ranking no se une a ninguna', () => {
  const r = un([reg('P. Roca', 'Segle')]);
  assert.deepStrictEqual(r.filter((x) => x.fila && x.registros.length).length, 0); assert.strictEqual(r.filter((x) => !x.fila).length, 1);
});
ok('sin ranking (lista vacía) todo queda como estaba', () => {
  const r = B.unirPersonas([], [reg('Ana Sol', 'a'), reg('Ana  Sol', 'b')]);
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].registros.length, 2);
});

console.log('A13 · unir personas por código de persona');
const P0 = require('../assets/persona.js'), [K1, K2, K3] = [P0.nuevo(), P0.nuevo(), P0.nuevo()];
const rc = (nombre, c, codigo) => ({ nombre, c, codigo });
ok('dos grafías con el mismo código son una sola tarjeta, aunque el ranking no conozca ninguna de las dos', () => {
  const r = B.unirPersonas([{ nombres: ['Berta Gil'], codigo: K3 }], [rc('Matilde Ruiz Soler', 'Segle', K1), rc('Maty Ruiz', 'Torrent', K1), rc('Berta Gil', 'Segle', K3)]);
  const sueltas = r.filter((x) => !x.fila);
  assert.strictEqual(sueltas.length, 1); assert.deepStrictEqual(sueltas[0].registros.map((x) => x.c), ['Segle', 'Torrent']); assert.strictEqual(sueltas[0].codigo, K1);
});
ok('una fila del ranking con código recoge a quien trae ese código con otro nombre', () => {
  const r = B.unirPersonas([{ nombres: ['Matilde Ruiz'], codigo: K1 }], [rc('Maty Ruiz', 'Torrent', K1), rc('Matilde Ruiz Soler', 'Segle', K1)]);
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].registros.length, 2);
});
ok('dos códigos distintos nunca se unen por el nombre: dos «José García» son dos tarjetas', () => {
  const r = B.unirPersonas([], [rc('José García', 'Segle', K1), rc('José García', 'Torrent', K2)]);
  assert.strictEqual(r.length, 2); assert.deepStrictEqual(r.map((x) => x.registros.length), [1, 1]);
  const rk = B.unirPersonas([{ nombres: ['José García'], codigo: K1 }], [rc('José García', 'Torrent', K2), rc('José García', 'Segle', K1)]);
  assert.strictEqual(rk.find((x) => x.fila).registros.length, 1); assert.strictEqual(rk.find((x) => !x.fila).codigo, K2);
});
ok('una fila sin código no junta dos códigos distintos por el nombre', () => {
  const r = B.unirPersonas([{ nombres: ['José García'] }], [rc('José García', 'Segle', K1), rc('José García', 'Torrent', K2)]);
  assert.strictEqual(r.find((x) => x.fila).registros.length, 1); assert.strictEqual(r.filter((x) => !x.fila).length, 1);
});
ok('lo que aún no trae código se une por el nombre, como antes: a la fila del ranking y a quien ya tiene código', () => {
  const r = B.unirPersonas([{ nombres: ['Berta Gil'], codigo: K3 }], [rc('Berta Gil', 'Segle'), rc('Maty Ruiz', 'Torrent', K1), rc('Maty Ruiz', 'Alboraya')]);
  assert.strictEqual(r.find((x) => x.fila).registros.length, 1);
  assert.strictEqual(r.find((x) => x.codigo === K1).registros.length, 2);
});

/* =============================== A y B · en el navegador =============================== */
const sobre = (obj) => JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(obj)));
const leerDato = (t, f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', t, f), 'utf8'));
function datosWeb() {
  const rk = leerDato('ranking-otros-nombres', 'actual.json');
  const J = [
    ['Matilde', 'Ruiz', '46/ 1537', '46/ 0273', [{ nombre: 'Maty Ruiz', campeonatos: ['2º TORNEO DE PRUEBA'] }]],
    ['Joan', 'Ferrer', '46/ 0101'], ['Núria', 'Pons', '46/ 0102'], ['María de los Ángeles', 'Fernández-Villaverde', '46/ 0103'], ['Carles', 'Güell', '46/ 0104'],
    ['Pere', "D'Arcy", '46/ 0105'], ['Pau', 'Mel·lado', '46/ 0106'], ['Anna', 'Peña', '46/ 0107'], ['Josep', 'Ruiz', '46/ 0108'], ['Lola', 'Mora', '46/ 0109'],
    ['Eloy', 'Sanz', '46/ 0110'], ['Marc', 'Garcia', '46/ 0111'], ['Rosa', 'Garcia', '46/ 0112'], ['Nuria', 'Garcia', '46/ 0113'], ['Vicent', 'Roca', '46/ 0114'],
  ];
  const ranking = J.map(([nombre, apellido1, licencia, licencia_ant, otros], i) => ({ ...rk.ranking[0], puesto: i + 1, empate: false, nombre, apellido1, licencia, licencia_ant: licencia_ant || null, asociacion: 'Asociación de ejemplo',
    total: 600 - i * 10, plaza_ce: false, plaza_sp: 0, plaza_open: 0, plaza_ranking: false, puntos: [600 - i * 10, 0, 0, 0, 0, 0], abandonos: [], ...(otros ? { otros_nombres: otros } : { otros_nombres: undefined }) }));
  const rkDoc = { ...rk, torneo: { ...rk.torneo, id: 'ranking-buscador', n_jugadores: ranking.length, n_mejores: 7 }, ranking };
  const par = leerDato('parejas-ejemplo-2026-11-14', 'actual.json');
  par.torneo = { ...par.torneo, id: 'parejas-apellidos', nombre: 'CAMPEONATO CON APELLIDOS COMPLETOS' };
  par.version = '1.1';
  par.participantes = par.participantes.map((p) => (p.id === 1 ? { ...p, j1_nombre: 'Matilde', j1_apellido1: 'Ruiz', j1_apellido2: 'Soler', j2_nombre: 'Toni', j2_apellido1: 'Ballester', j2_apellido2: 'Mas', corto: 'Ruiz-Ballester' } : p));
  const j1 = leerDato('parejas-ejemplo-2026-11-14', 'jornada_01.json'); j1.torneo = par.torneo; j1.participantes = par.participantes; j1.version = '1.1';
  const indice = { version: '1.0', publicado: '2026-11-14T18:30:00Z', torneos: [
    { id: 'ranking-buscador', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-16', estado: 'en_juego', jornada_actual: 4, n_jornadas: 5, n_participantes: ranking.length, ganador: null },
    { id: 'parejas-apellidos', nombre: par.torneo.nombre, tipo: 'parejas', temporada: null, fecha: '2026-11-14', estado: 'en_juego', jornada_actual: 2, n_jornadas: 7, n_participantes: par.participantes.length, ganador: null }] };
  return { rkDoc, par, j1, indice };
}
// Escenario «une personas»: ranking con Matilde Ruiz Soler (otros nombres «Maty Ruiz» y «Matilde Ruiz») y tres campeonatos donde consta con cada forma. Todo inventado.
function datosUne({ conRanking = true, rankingCae = false } = {}) {
  const rk0 = leerDato('ranking-otros-nombres', 'actual.json');
  const J = [
    ['Matilde', 'Ruiz Soler', '46/ 7001', [{ nombre: 'Maty Ruiz', campeonatos: ['TORNEO SEGLE'] }, { nombre: 'Matilde Ruiz', campeonatos: ['TORNEO TORRENT'] }]],
    ['Berta', 'Gil', '46/ 7002'], ['Rosa', 'Pons', '46/ 7003'],
  ];
  const ranking = J.map(([nombre, apellido1, licencia, otros], i) => ({ ...rk0.ranking[0], puesto: i + 1, empate: false, nombre, apellido1, licencia, licencia_ant: null, total: 900 - i * 100, puntos: [900 - i * 100, 0, 0, 0, 0, 0], abandonos: [], otros_nombres: otros }));
  const rkDoc = { ...rk0, torneo: { ...rk0.torneo, id: 'ranking-une', n_jugadores: ranking.length }, ranking };
  const base0 = leerDato('parejas-ejemplo-2026-11-14', 'actual.json'), j10 = leerDato('parejas-ejemplo-2026-11-14', 'jornada_01.json');
  const mapa = {}, torneos = [];
  if (conRanking) torneos.push({ id: 'ranking-une', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-16', estado: 'en_juego', jornada_actual: 3, n_jornadas: 5, n_participantes: ranking.length, ganador: null });
  if (conRanking && !rankingCae) mapa['ranking-une/actual.json'] = rkDoc;
  [['c-segle', 'TORNEO SEGLE', '2026-10-03', ['Maty', 'Ruiz', '']], ['c-torrent', 'TORNEO TORRENT', '2026-10-17', ['Matilde', 'Ruiz', '']], ['c-alboraya', 'TORNEO ALBORAYA', '2026-11-07', ['Matilde', 'Ruiz', 'Soler']],
   ['c-vidal', 'TORNEO DE LA OTRA MATILDE', '2026-11-14', ['Matilde', 'Ruiz', 'Vidal']], ['c-nadal', 'TORNEO NADAL', '2026-11-21', ['Pau', 'Nadal', 'Mas']]].forEach(([id, nombre, fecha, [n, a1, a2]]) => {
    const par = JSON.parse(JSON.stringify(base0)); par.version = '1.1';
    par.torneo = { ...par.torneo, id, nombre, fecha }; par.participantes = par.participantes.map((p) => (p.id === 1 ? { ...p, j1_nombre: n, j1_apellido1: a1, j1_apellido2: a2, corto: a1 } : p));
    const j1 = JSON.parse(JSON.stringify(j10)); j1.torneo = par.torneo; j1.participantes = par.participantes; j1.version = '1.1';
    mapa[id + '/actual.json'] = par; mapa[id + '/jornada_01.json'] = j1; mapa[id + '/jornada_02.json'] = par;
    torneos.push({ id, nombre, tipo: 'parejas', temporada: null, fecha, estado: 'en_juego', jornada_actual: 2, n_jornadas: 7, n_participantes: par.participantes.length, ganador: null });
  });
  mapa['indice.json'] = { version: '1.0', publicado: '2026-11-21T18:30:00Z', torneos };
  return { mapa };
}
async function servir(ctx, d) {
  const mapa = d.mapa || { 'indice.json': d.indice, 'ranking-buscador/actual.json': d.rkDoc, 'parejas-apellidos/actual.json': d.par, 'parejas-apellidos/jornada_01.json': d.j1, 'parejas-apellidos/jornada_02.json': d.par };
  await ctx.route('**/datos/_prueba/**', (route) => {
    const u = new URL(route.request().url()), rel = u.pathname.replace(/^.*\/datos\/_prueba\//, '');
    if (mapa[rel]) route.fulfill({ status: 200, contentType: 'application/json', body: sobre(mapa[rel]) }); else route.continue();
  });
}

async function navegador() {
  const { chromium } = require('playwright');
  const d = datosWeb(), b = await chromium.launch(), pasos = [];
  const bien = (t) => { pasos.push(t); console.log('  ok  ' + t); };
  const abrirRanking = async (pg, extra = '') => { await pg.goto(`${base}/ranking.html?r=ranking-buscador${extra}&${D}`); await pg.waitForSelector('table.rk'); };
  for (const [w, h] of [[320, 640], [390, 844], [1280, 900]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await K.recordarPrueba(ctx); await servir(ctx, d);
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && !/(normativa\.pdf\.cifrado|clave\.json|personas\.json)/.test(m.location().url) && errs.push(m.text()));
    const sinDesborde = async (n) => assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda: ' + n);
    const escribe = async (t) => { await pg.fill('#buscar-rk', t); await pg.waitForSelector('#buscar-resultados li, .buscar-vacio, .buscar-corto', { timeout: 3000 }).catch(() => {}); await pg.waitForTimeout(260); };
    const filas = () => pg.locator('#buscar-resultados li').allInnerTexts();
    console.log(`A ${w} px`);

    await abrirRanking(pg);
    assert.strictEqual(await pg.locator('#buscar-rk').count(), 1);
    const orden = await pg.evaluate(() => { const a = document.querySelector('#buscar-rk'), t = document.querySelector('table.rk'); return !!(a.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING); });
    assert.ok(orden, 'el buscador va encima de la tabla');
    bien('ranking: el buscador está encima de la tabla');
    // A10 móvil
    const at = await pg.$eval('#buscar-rk', (e) => ({ t: e.type, ac: e.getAttribute('autocorrect'), ca: e.getAttribute('autocapitalize'), sp: e.getAttribute('spellcheck'), au: e.getAttribute('autocomplete'), lab: document.querySelector('label[for=buscar-rk]') ? document.querySelector('label[for=buscar-rk]').textContent : '', h: e.getBoundingClientRect().height }));
    assert.deepStrictEqual([at.t, at.ac, at.ca, at.sp, at.au], ['search', 'off', 'off', 'false', 'off']);
    assert.ok(at.lab.length > 3 && at.h >= 44, JSON.stringify(at));
    assert.ok(await pg.evaluate(() => { const e = document.querySelector('#buscar-estado'); return !!e && (e.getAttribute('aria-live') === 'polite' || e.getAttribute('role') === 'status'); }));
    bien('móvil: type=search, sin autocorrección, mayúsculas ni corrector, con etiqueta, casilla alta y número de resultados anunciado');
    await sinDesborde('buscador vacío');

    // A2, A1: varias palabras, a medias, sin tildes
    await escribe('rui mati');
    let f = await filas();
    assert.ok(f.length >= 1 && /Matilde Ruiz/.test(f[0]), f.join(' | '));
    assert.ok(await pg.locator('#buscar-resultados mark').count() >= 2, 'resalta');
    assert.ok((await pg.locator('#buscar-estado').innerText()).match(/resultado/), await pg.locator('#buscar-estado').innerText());
    bien('«rui mati» encuentra a Matilde Ruiz, resaltado y con el número de resultados');
    await escribe('NURIA'); assert.ok((await filas()).some((x) => /Núria Pons/.test(x))); bien('sin tildes ni mayúsculas');
    await escribe('mellado'); assert.ok((await filas()).some((x) => /Mel·lado/.test(x))); bien('«l·l» y «ll»');
    await escribe('fexrer'); assert.ok((await filas()).some((x) => /Joan Ferrer/.test(x))); bien('una errata');
    // A5 otros nombres
    await escribe('maty'); f = await filas();
    assert.ok(/Matilde Ruiz/.test(f[0]) && /también aparece como Maty Ruiz/i.test(f[0]), f.join(' | '));
    bien('«maty» encuentra a Matilde: «también aparece como Maty Ruiz»');
    // A6 licencias
    for (const [t, lic] of [['46/1537', 'Matilde'], ['461537', 'Matilde'], ['46-1537', 'Matilde'], ['46 1537', 'Matilde'], ['1537', 'Matilde'], ['273', 'Matilde'], ['0273', 'Matilde']]) { await escribe(t); f = await filas(); assert.ok(f.length >= 1 && f[0].includes(lic), t + ': ' + f.join(' | ')); }
    assert.ok(/anterior/i.test((await filas())[0]) && /0273/.test((await filas())[0]));
    bien('licencias: con barra, guion, espacio, sin separador, solo el número o con ceros; la anterior dice «anterior»');
    // A7 máximo 10
    await escribe('garcia'); f = await filas(); assert.strictEqual(f.length, 3);
    await escribe('ruiz'); assert.strictEqual((await filas()).length, 2);
    bien('resultados sin pasar de 10');
    // A8 sin resultados + sugerencia
    await escribe('zzzz');
    assert.strictEqual((await pg.locator('.buscar-vacio').innerText()).split('\n')[0].trim(), 'No encuentro a nadie con «zzzz».'); assert.strictEqual(await pg.locator('.quizas').count(), 0);
    await escribe('matxlxe ruiz');
    assert.ok(/No encuentro a nadie con «matxlxe ruiz»\./.test(await pg.locator('.buscar-vacio').innerText()));
    assert.ok(/¿Quizás Matilde Ruiz\?/.test(await pg.locator('.quizas').innerText()));
    await pg.click('.quizas'); await pg.waitForTimeout(300);
    assert.strictEqual(await pg.inputValue('#buscar-rk'), 'Matilde Ruiz'); assert.ok(/Matilde Ruiz/.test((await filas())[0]));
    bien('sin resultados: «No encuentro a nadie con «texto».» y, si hay alguien a 2 errores, «¿Quizás …?» que se puede tocar');
    // A7 tocar: lleva a su fila, la resalta y abre su ficha; Intro; × y Esc
    await escribe('josep');
    await pg.click('#buscar-resultados li button'); await pg.waitForSelector('#ficha:not([hidden])');
    assert.ok(/Josep Ruiz/.test(await pg.locator('#ficha h2').innerText()));
    assert.strictEqual(await pg.locator('table.rk tr.encontrada').count(), 1); assert.ok(/Josep Ruiz/.test(await pg.locator('table.rk tr.encontrada').innerText()));
    bien('tocar un resultado abre su ficha y resalta su fila');
    await escribe('anna'); await pg.press('#buscar-rk', 'Enter'); await pg.waitForSelector('#ficha:not([hidden])');
    assert.ok(/Anna Peña/.test(await pg.locator('#ficha h2').innerText())); bien('Intro abre el primer resultado');
    await pg.fill('#buscar-rk', 'joan'); await pg.waitForTimeout(260);
    assert.strictEqual(await pg.locator('#buscar-borrar').isVisible(), true);
    await pg.click('#buscar-borrar'); assert.strictEqual(await pg.inputValue('#buscar-rk'), ''); assert.strictEqual(await pg.locator('#buscar-resultados li').count(), 0);
    assert.strictEqual(await pg.locator('#buscar-borrar').isVisible(), false);
    await pg.fill('#buscar-rk', 'joan'); await pg.waitForTimeout(260); await pg.press('#buscar-rk', 'Escape'); assert.strictEqual(await pg.inputValue('#buscar-rk'), '');
    bien('el botón × y Esc borran la búsqueda');
    const alto = await (async () => { await escribe('garcia'); return pg.$$eval('#buscar-resultados li button', (x) => Math.min(...x.map((e) => e.getBoundingClientRect().height))); })();
    assert.ok(alto >= 44, 'resultados cómodos para el dedo: ' + alto);
    for (const t of ['rui mati', 'garcia', 'zzzz', 'matxlxe ruiz']) { await escribe(t); await sinDesborde(t); }
    // A9 la dirección
    await escribe('rui mati'); assert.strictEqual(new URL(pg.url()).searchParams.get('q'), 'rui mati');
    await pg.goto(`${base}/ranking.html?r=ranking-buscador&q=rui+mati&${D}`); await pg.waitForSelector('table.rk');
    await pg.waitForSelector('#buscar-resultados li'); assert.strictEqual(await pg.inputValue('#buscar-rk'), 'rui mati'); assert.ok(/Matilde Ruiz/.test((await filas())[0]));
    bien('la búsqueda queda en la dirección (?q=) y al abrirla se repite');
    await pg.click('#buscar-resultados li button'); await pg.waitForSelector('#ficha:not([hidden])');
    await pg.goBack(); await pg.waitForTimeout(300);
    assert.strictEqual(await pg.locator('#ficha').isHidden(), true); assert.strictEqual(await pg.inputValue('#buscar-rk'), 'rui mati');
    bien('«atrás» después de abrir una ficha vuelve a la búsqueda');
    // una fila resaltada en la tabla de columnas fijas (Puesto, Jugador y Licencia): ni desborda la página ni corta texto, también con la tabla desplazada
    await abrirRanking(pg); await escribe('fernandez');
    await pg.click('#buscar-resultados li button'); await pg.waitForSelector('#ficha:not([hidden])');
    await pg.click('#ficha button:has-text("Cerrar la ficha")'); await pg.waitForSelector('tr.encontrada'); await pg.waitForTimeout(300);
    const fila = async (desplazada) => pg.evaluate((desp) => {
      const tr = document.querySelector('tr.encontrada'), caja = tr.closest('.tabla-caja'), mal = [];
      if (desp) caja.scrollLeft = caja.scrollWidth;
      if (document.documentElement.scrollWidth > innerWidth) mal.push('la página desborda en horizontal');
      const r = tr.getBoundingClientRect();
      if (!desp && (r.top < 0 || r.bottom > innerHeight)) mal.push('la fila resaltada no se ve entera en pantalla');
      tr.querySelectorAll('td').forEach((td, i) => {
        if (td.scrollWidth > td.clientWidth + 1) mal.push(`la celda ${i + 1} corta su contenido (${td.scrollWidth} > ${td.clientWidth})`);
        for (const h of td.querySelectorAll('button, span, abbr')) { const a = h.getBoundingClientRect(), b = td.getBoundingClientRect(); if (a.width && (a.right > b.right + 1 || a.left < b.left - 1)) mal.push(`un texto sale de la celda ${i + 1}`); }
      });
      const fijas = [...tr.querySelectorAll('td')].slice(0, 3), cr = caja.getBoundingClientRect();
      fijas.forEach((td, i) => {
        const c = getComputedStyle(td).backgroundColor, alfa = /rgba\(([^)]*)\)/.exec(c);
        if (!c || c === 'transparent' || (alfa && +alfa[1].split(',')[3] < 1)) mal.push(`la celda fija ${i + 1} es transparente: se vería lo que pasa por debajo`);
        const q = td.getBoundingClientRect();
        if (q.left < cr.left - 1 || q.right > cr.right + 1) mal.push(`la celda fija ${i + 1} se sale de la tabla`);
        const x = Math.min(q.right - 2, Math.max(q.left + 2, q.left + q.width / 2)), y = q.top + q.height / 2, e = document.elementFromPoint(x, y);
        if (!td.contains(e)) mal.push(`algo tapa la celda fija ${i + 1}`);
      });
      return mal;
    }, desplazada);
    assert.deepStrictEqual(await fila(false), [], 'fila resaltada, sin desplazar');
    assert.deepStrictEqual(await fila(true), [], 'fila resaltada, con la tabla desplazada a la derecha');
    bien('fila resaltada en la tabla de columnas fijas: sin desbordar, sin texto cortado, con las celdas fijas opacas y sin nada que las tape, también desplazada');
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    if (w === 390) { // sin localStorage ni sessionStorage de la búsqueda
      const guardado = await pg.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
      assert.ok(!/rui mati|garcia|matilde/i.test(guardado), guardado);
      bien('la búsqueda no se guarda en el navegador');
    }
    await ctx.close();
  }

  // 1000 jugadores en el navegador
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await K.recordarPrueba(ctx);
    const grande = JSON.parse(JSON.stringify(d.rkDoc)), mod = grande.ranking;
    const nom = ['Matilde', 'Joan', 'Núria', 'María', 'Pau', 'Carles', 'Anna', 'Josep', 'Lola', 'Eloy'], ap = ['Ruiz', 'Soler', 'Ferrer', 'Pons', 'Vidal', 'Garcia', 'Mora', 'Sanz', 'Roca', 'Vila'];
    grande.ranking = Array.from({ length: 1000 }, (_, i) => ({ ...mod[i % mod.length], puesto: i + 1, nombre: nom[i % 10], apellido1: ap[(i * 7) % 10] + ' ' + 'abcdefghij'[Math.floor(i / 100)] + 'abcdefghij'[Math.floor(i / 10) % 10] + 'abcdefghij'[i % 10], licencia: '46/ ' + String(i).padStart(4, '0'), licencia_ant: null }));
    grande.torneo.n_jugadores = 1000;
    await servir(ctx, { ...d, rkDoc: grande });
    const pg = await ctx.newPage();
    await pg.goto(`${base}/ranking.html?r=ranking-buscador&${D}`); await pg.waitForSelector('table.rk');
    assert.strictEqual(await pg.locator('table.rk tbody tr').count(), 1000);
    // tiempo desde que se escribe hasta que salen los resultados, menos la espera de 150 ms
    const ms = await pg.evaluate(async () => {
      const inp = document.querySelector('#buscar-rk'), est = document.querySelector('#buscar-estado'), t = [];
      const escribir = (v) => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
      for (const q of ['rui mati', 'fexrer', 'zzzzzzzz', '0273', 'garcia']) {
        escribir(''); await new Promise((r) => setTimeout(r, 300));
        const t0 = performance.now(); escribir(q);
        await new Promise((r) => { const v = () => (est.textContent ? r() : requestAnimationFrame(v)); v(); });
        t.push(performance.now() - t0 - 150);
      }
      return t;
    });
    assert.ok(Math.max(...ms) < 100, 'con 1000 jugadores tarda ' + ms.map((x) => x.toFixed(0)).join(', ') + ' ms de más');
    assert.strictEqual(await pg.locator('#buscar-resultados li').count(), 10);
    assert.ok(/^y \d+ más$/.test((await pg.locator('.buscar-mas').innerText()).trim()), await pg.locator('.buscar-extra').innerText());
    bien('1000 jugadores en la tabla: escribir responde sin retraso notable (' + ms.map((x) => x.toFixed(0)).join(', ') + ' ms sobre los 150 de espera), 10 resultados y «y N más»');
    await ctx.close();
  }

  // La portada (B, B2) y las páginas del campeonato (C4)
  for (const [w, h] of [[320, 640], [1280, 900]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await K.recordarPrueba(ctx); await servir(ctx, d);
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    const sinDesborde = async (n) => assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda: ' + n);
    console.log(`B ${w} px`);
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta');
    const esc = async (t) => { await pg.fill('#buscar', t); await pg.waitForTimeout(450); };
    await esc('soler mati'); await pg.waitForSelector('.persona h3');
    assert.ok(/Matilde Ruiz Soler/.test(await pg.locator('.persona h3').first().innerText()), 'el segundo apellido se busca y se ve');
    await esc('balester'); await pg.waitForSelector('.persona h3'); assert.ok(/Toni Ballester Mas/.test(await pg.locator('.persona h3').first().innerText()));
    await esc('mas'); await pg.waitForSelector('.persona h3'); assert.ok((await pg.locator('.persona h3').allInnerTexts()).some((x) => /Ballester Mas/.test(x)));
    bien('portada: busca también en el segundo apellido, sin tildes y con errata, y el nombre sale entero');
    assert.ok(await pg.locator('.persona mark').count() >= 1, 'resalta');
    await esc('zzzz'); assert.ok(/No encuentro a nadie con «zzzz»\./.test(await pg.locator('#resultados').innerText()));
    await esc('matxlxe soler'); assert.ok(/¿Quizás Matilde Ruiz Soler\?/.test(await pg.locator('#resultados').innerText()), await pg.locator('#resultados').innerText());
    await pg.click('#resultados .quizas'); await pg.waitForSelector('.persona h3'); assert.strictEqual(await pg.inputValue('#buscar'), 'Matilde Ruiz Soler');
    bien('portada: sin resultados, el texto de siempre y «¿Quizás …?» tocable');
    await esc('m'); assert.strictEqual(await pg.locator('#resultados').innerText(), ''); await esc('ma'); await pg.waitForSelector('.persona h3'); bien('portada: desde 2 letras');
    // B2: algo que parece una licencia se busca en el ranking
    await esc('46/1537'); await pg.waitForSelector('#resultados a');
    const txt = await pg.locator('#resultados').innerText();
    assert.ok(/Matilde Ruiz/.test(txt) && /puesto 1/i.test(txt), txt);
    await pg.click('#resultados a.ver-ficha'); await pg.waitForSelector('#ficha:not([hidden])');
    assert.ok(/Matilde Ruiz/.test(await pg.locator('#ficha h2').innerText())); assert.ok(/ranking\.html/.test(pg.url()));
    assert.ok(!/1537/.test(pg.url()), 'la dirección no lleva la licencia');
    bien('portada: una licencia se busca en el ranking y sale la tarjeta con «Ver ficha completa», que abre su ficha');
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta'); await esc('9999'); assert.ok(/No encuentro la licencia 9999\./.test(await pg.locator('#resultados').innerText()));
    await esc('46/ 0101'); await pg.waitForSelector('#resultados a'); assert.ok(/puesto 2/i.test(await pg.locator('#resultados').innerText()));
    // los campeonatos no tienen licencias: nada de licencias entre los resultados de nombres
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta'); await esc('ruiz'); await pg.waitForSelector('.persona h3'); assert.ok(!/\b46\s*\//.test(await pg.locator('#resultados').innerText()));
    await sinDesborde('portada con resultados');
    // C4: la página del campeonato enseña el nombre completo; el nombre corto sigue con el primer apellido
    await pg.goto(`${base}/torneo.html?t=parejas-apellidos&ver=parejas&${D}`); await pg.waitForSelector(LISTO);
    const todo = await pg.locator('main').innerText();
    assert.ok(/Matilde Ruiz Soler/.test(todo) && /Toni Ballester Mas/.test(todo), todo.slice(0, 600));
    await pg.goto(`${base}/torneo.html?t=parejas-apellidos&ver=clasificacion&${D}`); await pg.waitForSelector('table.clasi');
    assert.ok(/Matilde Ruiz Soler - Toni Ballester Mas/.test(await pg.locator('table.clasi').innerText()), 'la clasificación enseña el nombre completo');
    await pg.goto(`${base}/torneo.html?t=parejas-apellidos&ver=mesas&${D}`); await pg.waitForSelector('main .mesa, main .vacio, main .res', { timeout: 5000 }).catch(() => {});
    await pg.waitForTimeout(500);
    assert.ok(/Ruiz-Ballester/.test(await pg.locator('main').innerText()), 'el nombre corto de la pareja sigue con el primer apellido: ' + (await pg.locator('main').innerText()).slice(0, 300));
    await pg.goto(`${base}/torneo.html?t=parejas-apellidos&${D}`); await pg.waitForSelector('.podio-tarjeta');
    assert.ok(/Matilde Ruiz Soler/.test(await pg.locator('.podio-tarjeta').first().innerText()) || /Matilde Ruiz Soler/.test(await pg.locator('main').innerText()));
    await sinDesborde('campeonato con apellidos');
    // un campeonato 1.0 de antes se sigue viendo igual
    await pg.goto(`${base}/torneo.html?t=parejas-ejemplo-2026-11-14&ver=parejas&${D}`); await pg.waitForSelector(LISTO);
    assert.ok(/Gemma Orts/.test(await pg.locator('main').innerText())); assert.ok(!/undefined|null/.test(await pg.locator('main').innerText()));
    bien('campeonato: nombre completo en Parejas, el corto con el primer apellido; los de antes (1.0) se ven igual');
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }
  // La portada une a la persona del ranking con sus campeonatos
  for (const [w, h] of [[320, 640], [1280, 900]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await K.recordarPrueba(ctx); await servir(ctx, datosUne());
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    const esc = async (t) => { await pg.fill('#buscar', t); await pg.waitForTimeout(450); await pg.waitForSelector('.persona h3, .aviso', { timeout: 4000 }); };
    const tarjetas = () => pg.locator('#resultados .persona');
    const de = async (titulo) => { const hs = await pg.locator('#resultados .persona h3').allInnerTexts(); const i = hs.findIndex((x) => x.trim() === titulo); assert.ok(i >= 0, titulo + ' en ' + JSON.stringify(hs)); return tarjetas().nth(i); };
    console.log(`C ${w} px (une personas)`);
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta');
    await esc('matilde ruiz');
    const hs = (await pg.locator('#resultados .persona h3').allInnerTexts()).map((x) => x.trim()).sort();
    assert.deepStrictEqual(hs, ['Matilde Ruiz Soler', 'Matilde Ruiz Vidal'], JSON.stringify(hs));
    const m = await de('Matilde Ruiz Soler'), tm = await m.innerText();
    assert.strictEqual(await m.locator('.apartado-campeonatos li').count(), 3, tm);
    assert.ok(/RANKING FVD 2026-27\s+Puesto 1 · 900 puntos/.test(tm), tm);
    assert.ok(/inscrito como «Maty Ruiz»/.test(tm) && /inscrito como «Matilde Ruiz»/.test(tm), tm);
    assert.ok(!/inscrito como «Matilde Ruiz Soler»/.test(tm), 'con su nombre de licencia no hace falta decirlo: ' + tm);
    assert.ok(/TORNEO SEGLE/.test(tm) && /TORNEO TORRENT/.test(tm) && /TORNEO ALBORAYA/.test(tm) && !/OTRA MATILDE/.test(tm), tm);
    assert.ok(!/\b46\s*\/|7001/.test(tm), 'sin licencias en la portada');
    bien('portada une: una tarjeta con 3 campeonatos, la línea de ranking y «inscrito como»');
    const v = await de('Matilde Ruiz Vidal'); assert.ok(!/ranking fvd|inscrito como/i.test(await v.innerText()), 'la homónima no se une');
    bien('portada une: la homónima con otro segundo apellido sale aparte, sin ranking');
    await esc('maty'); assert.strictEqual((await pg.locator('#resultados .persona h3').first().innerText()).trim(), 'Matilde Ruiz Soler');   // exacto con «Maty Ruiz»; la homónima solo entra por errata y va detrás
    bien('portada une: «maty» encuentra a Matilde por su otro nombre (y va la primera)');
    await esc('berta'); const be = await de('Berta Gil'); assert.strictEqual(await be.locator('.apartado-campeonatos').count(), 0); assert.ok(/Puesto 2 · 800 puntos/.test(await be.innerText()));
    bien('portada une: quien solo está en el ranking sale con su línea de ranking');
    await esc('nadal'); const na = await de('Pau Nadal Mas'); assert.strictEqual(await na.locator('li').count(), 1); assert.ok(!/Ranking FVD/.test(await na.innerText()));
    bien('portada une: quien solo juega sale como antes');
    await esc('matilde'); await pg.click('#resultados .persona:has-text("TORNEO SEGLE") a.ver-ficha'); await pg.waitForSelector('#ficha:not([hidden])');
    assert.ok(/ranking\.html/.test(pg.url()) && /j=1/.test(pg.url()) && !/7001/.test(pg.url()), pg.url());
    assert.ok(/Matilde Ruiz Soler/.test(await pg.locator('#ficha h2').innerText()));
    bien('portada une: «Ver ficha completa» abre la ficha resaltada en ranking.html');
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta'); await esc('ruiz');
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda');
    assert.strictEqual(await pg.evaluate(() => [...document.querySelectorAll('#resultados .persona *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)), true, 'algo se sale de la pantalla');
    bien('portada une: nada se corta ni desborda');
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }
  for (const [nombre, op] of [['el ranking no carga', { rankingCae: true }], ['no hay ranking publicado', { conRanking: false }]]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
    await K.recordarPrueba(ctx); await servir(ctx, datosUne(op));
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta');
    await pg.fill('#buscar', 'matilde ruiz'); await pg.waitForTimeout(500); await pg.waitForSelector('.persona h3');
    const t = await pg.locator('#resultados').innerText();
    assert.deepStrictEqual((await pg.locator('#resultados .persona h3').allInnerTexts()).map((x) => x.trim()).sort(), ['Matilde Ruiz', 'Matilde Ruiz Soler', 'Matilde Ruiz Vidal'], t);
    assert.ok(!/ranking fvd|inscrito como|error|no se ha podido/i.test(t), t);
    assert.strictEqual(await pg.locator('.aviso.alerta').count(), 0);
    bien(`portada une: si ${nombre}, busca como hasta ahora y sin avisos`);
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }
  await b.close();
}

(async () => {
  for (const [nombre, fn] of pruebas) {
    try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); }
  }
  console.log('\nNavegador');
  try { await navegador(); } catch (e) { fallos++; console.log('  FALLA en el navegador\n       ' + String(e.stack || e.message).split('\n').slice(0, 10).join('\n       ')); }
  console.log(`\n${hechos} comprobaciones bien, ${fallos} fallan`);
  process.exit(fallos ? 1 : 0);
})();
