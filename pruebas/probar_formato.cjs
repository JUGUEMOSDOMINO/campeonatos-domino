// Prueba del paso «Comprobar el formato» (assets/formato.js y los tres lectores con su parámetro fmt: clasifpdf.js, clasifaccess.js, columnas.js).
// Todo con datos INVENTADOS; los PDF los hace pruebas/hacer_pdf.py y los Excel se escriben aquí. Los valores esperados están escritos a mano.
// Uso: node pruebas/probar_formato.cjs
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const XLSX = require('../assets/xlsx.mini.min.js');
const F = require('../assets/formato.js');
const P = require('../assets/clasifpdf.js');
const A = require('../assets/clasifaccess.js');
const C = require('../assets/columnas.js');
const R = require('../assets/resumen.js');

let fallos = 0, hechos = 0;
const pendientes = [];
const ok = (nombre, fn) => pendientes.push([nombre, fn]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'formato-'));
const fm = (extra) => Object.assign(F.defecto(), extra);

console.log('Piezas sueltas');
ok('miles: cada separador solo vale para su archivo; con «Otro» se escapa lo escrito', () => {
  assert.strictEqual(F.entero('1.994', fm({ miles: { v: 'punto' } })), 1994);
  assert.strictEqual(F.entero('-2,100', fm({ miles: { v: 'coma' } })), -2100);
  assert.strictEqual(F.entero('1 994', fm({ miles: { v: 'espacio' } })), 1994);
  assert.strictEqual(F.entero('1994', fm({ miles: { v: 'ninguno' } })), 1994);
  assert.strictEqual(F.entero("1'994", fm({ miles: { v: 'otro', txt: "'" } })), 1994);
  assert.ok(isNaN(F.entero('1,994', fm({ miles: { v: 'punto' } }))), 'una coma no es el separador de miles con punto');
  assert.ok(isNaN(F.entero('1.99', fm({ miles: { v: 'punto' } }))), 'los grupos de miles son de tres cifras');
  assert.strictEqual(F.entero('1.*994', fm({ miles: { v: 'otro', txt: '.*' } })), 1994, 'lo escrito se toma al pie de la letra');
  assert.ok(isNaN(F.entero('1x994', fm({ miles: { v: 'otro', txt: '.*' } }))), 'y no como una expresión regular');
  assert.strictEqual(F.entero(1994, fm()), 1994);
  assert.ok(isNaN(F.entero(19.5, fm())));
});
ok('fecha: tres órdenes y uno escrito a mano; la fecha en letra', () => {
  assert.strictEqual(F.fecha('28/11/2026', fm({ fecha: { v: 'dma' } })), '2026-11-28');
  assert.strictEqual(F.fecha('11/28/2026', fm({ fecha: { v: 'mda' } })), '2026-11-28');
  assert.strictEqual(F.fecha('2026-11-28', fm({ fecha: { v: 'amd' } })), '2026-11-28');
  assert.strictEqual(F.fecha('28.11.26', fm({ fecha: { v: 'otro', txt: 'dd.mm.aa' } })), '2026-11-28');
  assert.strictEqual(F.fecha('28-nov-2026', fm({ fecha: { v: 'otro', txt: 'dd-mm-aaaa' } })), null);
  assert.strictEqual(F.fecha('11/28/2026', fm({ fecha: { v: 'dma' } })), null, 'mes 28: no existe');
  assert.strictEqual(F.fecha('03/04/2026', fm({ fecha: { v: 'mda' } })), '2026-03-04');
  assert.strictEqual(F.fecha('03/04/2026', fm({ fecha: { v: 'dma' } })), '2026-04-03');
  assert.strictEqual(F.fecha(46354, fm()), '2026-11-28', 'un número de Excel es una fecha sea cual sea el formato');
  assert.strictEqual(F.fechaLetra('2026-11-28'), '28 de noviembre de 2026');
  assert.strictEqual(F.fechaLetra('2027-03-01'), '1 de marzo de 2027');
  assert.strictEqual(F.problema(fm({ fecha: { v: 'otro', txt: 'dd.mm' } })).fecha.length > 0, true);
});
ok('grupos: A/B, 1/2 y dos valores escritos', () => {
  assert.deepStrictEqual(['A', 'b', 'C', ''].map((v) => F.grupo(v, fm({ grupos: { v: 'ab', col: true } }))), ['A', 'B', null, null]);
  assert.deepStrictEqual([1, '2', '3'].map((v) => F.grupo(v, fm({ grupos: { v: '12', col: true } }))), ['A', 'B', null]);
  assert.deepStrictEqual(['Norte', 'sur', 'Este'].map((v) => F.grupo(v, fm({ grupos: { v: 'otro', a: 'Norte', b: 'Sur', col: true } }))), ['A', 'B', null]);
});
ok('jugadores: separador, orden del nombre y «Otro» con un ejemplo', () => {
  const j = (t, sep, orden) => F.pareja(t, fm({ jugadores: Object.assign({ sep: 'guion', sepTxt: '', orden: 'nap', ordenTxt: '' }, sep, orden) }));
  assert.deepStrictEqual(j('Ana Roig Mas - Pau Vidal Soler').nombres, ['Ana Roig Mas', 'Pau Vidal Soler']);
  assert.deepStrictEqual(j('Ana Roig / Pau Vidal', { sep: 'barra' }).nombres, ['Ana Roig', 'Pau Vidal']);
  assert.deepStrictEqual(j('Ana Roig y Pau Vidal', { sep: 'y' }).nombres, ['Ana Roig', 'Pau Vidal']);
  assert.deepStrictEqual(j('Ana Roig + Pau Vidal', { sep: 'otro', sepTxt: '+' }).nombres, ['Ana Roig', 'Pau Vidal']);
  assert.strictEqual(j('Ana Roig / Pau Vidal').error !== undefined, true, 'con otro separador no se ve a los dos jugadores');
  const ap = j('Pérez García, Ana / Roca, Pau', { sep: 'barra' }, { orden: 'apn' });
  assert.deepStrictEqual(ap.nombres, ['Ana Pérez García', 'Pau Roca']);
  assert.deepStrictEqual(ap.jug.map((x) => [x.nombre, x.apellido1]), [['Ana', 'Pérez'], ['Pau', 'Roca']]);
  assert.strictEqual(j('Pérez García Ana - Roca Pau', {}, { orden: 'apn' }).error !== undefined, true, 'sin coma no se sabe dónde acaba el apellido');
  const may = j('PÉREZ GARCÍA Ana - ROCA MAS Pau', {}, { orden: 'otro', ordenTxt: 'PÉREZ GARCÍA Ana' });
  assert.deepStrictEqual(may.nombres, ['Ana PÉREZ GARCÍA', 'Pau ROCA MAS']);
  assert.ok(/apellidos «PÉREZ GARCÍA».*nombre «Ana»/.test(F.ordenOtro('PÉREZ GARCÍA Ana').entendido));
  assert.strictEqual(F.ordenOtro('Perez Garcia Ana').ok, false, 'todo en minúsculas y sin coma: no se sabe');
  assert.deepStrictEqual(F.ordenOtro('Ana PÉREZ').ok, true);
});
ok('licencias: las formas conocidas y una escrita a mano', () => {
  const l = (v, f, txt) => F.licencia(v, fm({ licencias: { v: f, txt } }));
  assert.deepStrictEqual(['46/0921', '', '02/0111', 'x'].map((v) => l(v, 'a')), [921, 'NO', 'NO', null]);
  assert.deepStrictEqual(['460921', '', '020111', '46x1'].map((v) => l(v, 'b')), [921, 'NO', 'NO', null]);
  assert.deepStrictEqual(['921', '', 'abc', 46].map((v) => l(v, 'c')), [921, 'NO', null, 46]);
  assert.deepStrictEqual(['46/0921', ''].map((v) => l(v, 'no')), ['NO', 'NO']);
  assert.strictEqual(l('V-0921', 'otro', 'V-0111'), 921);
  assert.strictEqual(l('46-0921', 'otro', '46-0111'), 921);
  assert.strictEqual(l('02-0921', 'otro', '46-0111'), 'NO', 'otra provincia: no federado FVD');
  assert.strictEqual(l('V0921', 'otro', 'V-0111'), null, 'no tiene la forma del ejemplo');
  assert.ok(/provincia 46.*número 111/.test(F.licenciaOtro('46-0111').entendido));
  assert.ok(/número 111 \(sin provincia\)/.test(F.licenciaOtro('V-0111').entendido));
  assert.strictEqual(F.licenciaOtro('sin cifras').ok, false);
});
ok('descanso y marcas de retirada: lo escrito es texto, no código', () => {
  const d = (partes, v, txt) => F.esDescanso(partes, fm({ descanso: { v, txt } }));
  assert.strictEqual(d(['XXX XXX', 'ZZZ ZZZ'], 'xxx'), true);
  assert.strictEqual(d(['XXX XXX - ZZZ ZZZ'], 'xxx'), true);
  assert.strictEqual(d(['Ana Roig', 'Pau Vidal'], 'xxx'), false);
  assert.strictEqual(d(['DESCANSO'], 'descanso'), true);
  assert.strictEqual(d(['', ''], 'vacia'), true);
  assert.strictEqual(d(['Bye', ''], 'otro', 'Bye'), true);
  assert.strictEqual(d(['Bye', ''], 'otro', 'BYE'), true);
  assert.strictEqual(d(['Bye', ''], 'ninguno'), false);
  assert.strictEqual(d(['Ana Roig', 'Pau Vidal'], 'otro', '.*'), false, 'el punto y la estrella no son comodines');
  const m = (t, v, txt) => F.quitarMarca(t, fm({ retiradas: { v, txt } }));
  assert.deepStrictEqual(m('Ana Roig - Pau Vidal (R)', 'pr'), { texto: 'Ana Roig - Pau Vidal', marcada: true });
  assert.deepStrictEqual(m('* Ana Roig - Pau Vidal', 'asterisco'), { texto: 'Ana Roig - Pau Vidal', marcada: true });
  assert.deepStrictEqual(m('Ana Roig - Pau Vidal', 'asterisco'), { texto: 'Ana Roig - Pau Vidal', marcada: false });
  assert.strictEqual(m('Rosa Roig - Pau R', 'r').marcada, true);
  assert.strictEqual(m('Rosa Roig - Pau Vidal', 'r').marcada, false, 'la R de Rosa no es una marca');
  assert.deepStrictEqual(m('Ana Roig - Pau Vidal [baja]', 'otro', '[baja]'), { texto: 'Ana Roig - Pau Vidal', marcada: true });
  assert.strictEqual(m('Ana Roig - Pau Vidal', 'no').marcada, false);
});


const { TORNEO, NOMBRE, estilo, pdfDe, pdfjs, hojaAccess, columnasXl } = require('./formato_datos.cjs');
const sinGeo = (r) => r.map((x) => { const { _donde, _ref, _hoja, ...resto } = x; return resto; });
const lineasPdf = async (bytes) => (await P.leerPdf(bytes, await pdfjs())).lineas;

console.log('PDF: cada formato se detecta y se lee igual que el de siempre');
const referencia = async () => { const l = await lineasPdf(pdfDe(estilo())); return { l, r: P.interpretar(l) }; };
ok('el PDF de siempre: se detecta tal cual y, aceptando lo detectado, da exactamente lo mismo que leerlo solo', async () => {
  const { l, r } = await referencia();
  assert.strictEqual(r.lineasMalas.length, 0); assert.strictEqual(r.grupos.A.length, 5);
  const o = P.origen(l), fmt = F.detectar(o);
  assert.deepStrictEqual([fmt.miles.v, fmt.fecha.v, fmt.grupos.col, fmt.grupos.v, fmt.jugadores.sep, fmt.jugadores.orden, fmt.descanso.v, fmt.retiradas.v, fmt.final], ['punto', 'dma', true, 'ab', 'guion', 'nap', 'xxx', 'no', true]);
  const x = P.interpretar(l, fmt);
  assert.deepStrictEqual(x, r);
});
ok('una fecha que cabe como día/mes y como mes/día se detecta como día/mes/año; la mesa la corrige y la ve en letra', async () => {
  const l = await lineasPdf(pdfDe(estilo({ fecha: '03/12/2027' }))), fmt = F.detectar(P.origen(l));
  assert.strictEqual(fmt.fecha.v, 'dma');
  assert.strictEqual(F.fechaLetra(P.interpretar(l, fmt).datos.fecha), '3 de diciembre de 2027');
  fmt.fecha.v = 'mda';
  assert.strictEqual(F.fechaLetra(P.interpretar(l, fmt).datos.fecha), '12 de marzo de 2027');
});
const variantes = [
  ['miles con coma', { miles: ',' }, (f) => assert.strictEqual(f.miles.v, 'coma')],
  ['miles con espacio', { miles: ' ' }, (f) => assert.strictEqual(f.miles.v, 'espacio')],
  ['fecha mes/día/año', { fecha: '03/25/2027' }, (f) => assert.strictEqual(f.fecha.v, 'mda')],
  ['grupos 1/2', { g: 'num' }, (f) => assert.deepStrictEqual([f.grupos.col, f.grupos.v], [true, '12'])],
  ['jugadores separados por « / »', { sep: ' / ' }, (f) => assert.strictEqual(f.jugadores.sep, 'barra')],
  ['«Apellidos, Nombre»', { apn: true }, (f) => assert.strictEqual(f.jugadores.orden, 'apn')],
  ['descanso «Bye»', { descanso: 'Bye' }, (f) => assert.deepStrictEqual([f.descanso.v, f.descanso.txt], ['otro', 'Bye'])],
  ['una retirada marcada con «(R)»', { marca: { txt: '(R)' }, retirada: 3 }, (f) => assert.strictEqual(f.retiradas.v, 'pr')],
];
for (const [nombre, cambio, comprueba] of variantes) {
  ok(`${nombre}: lo detecta y, con lo detectado, se lee igual que la referencia`, async () => {
    const { r: ref } = await referencia();
    const l = await lineasPdf(pdfDe(estilo(cambio))), fmt = F.detectar(P.origen(l));
    if (comprueba) comprueba(fmt);
    const r = P.interpretar(l, fmt);
    assert.deepStrictEqual(r.lineasMalas, []);
    const igual = (x) => sinGeo(x).map((y) => ({ ...y, marcada: undefined, jug: undefined }));
    assert.deepStrictEqual(igual(r.grupos.A), igual(ref.grupos.A));
    assert.deepStrictEqual(igual(r.grupos.B), igual(ref.grupos.B));
    assert.strictEqual(r.rellenos, 1);
    assert.strictEqual(r.datos.fecha, cambio.fecha ? '2027-03-25' : '2027-03-12');
    if (cambio.apn) assert.deepStrictEqual(r.grupos.A[0].jug.map((j) => [j.nombre, j.apellido1]), [['Ana', 'Roig'], ['Pau', 'Vidal']]);
    if (cambio.retirada) assert.deepStrictEqual(r.grupos.A.filter((x) => x.marcada).map((x) => x.num), [3]);
  });
}


const TODO = { miles: ',', fecha: '03/25/2027', g: 'num', sep: ' / ', apn: true, descanso: 'Bye', marca: { txt: '(R)' }, retirada: 3 };
ok('todo junto (miles con coma, mes/día/año, grupos 1/2, « / », «Apellidos, Nombre», «Bye», una retirada): se detecta entero y se lee bien', async () => {
  const { r: ref } = await referencia();
  const l = await lineasPdf(pdfDe(estilo(TODO))), o = P.origen(l), fmt = F.detectar(o);
  assert.deepStrictEqual([fmt.miles.v, fmt.fecha.v, fmt.grupos.v, fmt.jugadores.sep, fmt.jugadores.orden, fmt.descanso.v, fmt.descanso.txt, fmt.retiradas.v], ['coma', 'mda', '12', 'barra', 'apn', 'otro', 'Bye', 'pr']);
  const a = F.analizar(o, fmt);
  assert.deepStrictEqual(a.fallos.slice(0, 1), ['Pareja 3: dime qué pasó.'], 'la pareja marcada espera su respuesta');
  assert.strictEqual(a.fechaLetra, '25 de marzo de 2027');
  assert.strictEqual(a.resumen, '7 parejas: 5 en el grupo A y 2 en el B. Descanso: una pareja. Retiradas: 1. Partida 7, final');
  assert.deepStrictEqual(a.marcadas.map((m) => [m.num, m.grupo, m.sugerida]), [[3, 'A', '']]);
  assert.deepStrictEqual(a.muestra.map((m) => m.jugadores), [['Ana Roig Mas', 'Pau Vidal Soler'], ['Marta Puig', 'Toni Serra Vila'], ['Rosa Mas Gil', 'Vicent Vila Pons']]);
  assert.strictEqual(a.muestra[1].etiqueta, 'marcada');
  assert.strictEqual(a.crudo.filas[0][0].includes('Roig Mas, Ana / Vidal Soler, Pau'), true, 'la muestra enseña la línea tal como viene: ' + a.crudo.filas[0][0]);
  const igual = (x) => sinGeo(x).map((y) => ({ ...y, marcada: undefined, jug: undefined }));
  assert.deepStrictEqual(igual(a.r.grupos.A), igual(ref.grupos.A)); assert.deepStrictEqual(igual(a.r.grupos.B), igual(ref.grupos.B));
});
ok('una pareja marcada como retirada: cada respuesta (9, 9J1, 9J2, 10, E) deja la pareja como pide Decisiones_arbitro.md', async () => {
  const l = await lineasPdf(pdfDe(estilo(TODO))), o = P.origen(l), fmt = F.detectar(o);
  const con = (caso) => { fmt.retiradas.casos = { 3: caso }; return F.analizar(o, fmt); };
  let a = con({ caso: '10', desde: '5' });
  assert.deepStrictEqual(a.fallos, []);
  const x = a.r.grupos.A.find((y) => y.num === 3);
  assert.deepStrictEqual([x.ret, x.caso], [5, '10']);
  a = con({ caso: '9', desde: '3' }); assert.deepStrictEqual([a.r.grupos.A[1].ret, a.r.grupos.A[1].caso], [3, '9']);
  a = con({ caso: '9J2' }); assert.deepStrictEqual([a.fallos, a.r.grupos.A[1].ret, a.r.grupos.A[1].caso], [[], null, '9J2']);
  a = con({ caso: '9J1' }); assert.strictEqual(a.r.grupos.A[1].caso, '9J1');
  a = con({ caso: 'E', nombre: 'Berta Mir', quien: '2', partidas: '3', lic: '' });
  assert.deepStrictEqual([a.fallos, a.r.grupos.A[1].caso, a.r.sust.map((q) => [q.num, q.nombre, q.quien, q.partidas, q.caso, q.lic])], [[], null, [[3, 'Berta Mir', 2, 3, 'E', 'NO']]]);
  assert.ok(con({ caso: '10', desde: '9' }).fallos[0].includes('de 1 a 7'), 'la partida de la retirada va de 1 a las jugadas');
  assert.ok(con({ caso: '10', desde: '' }).fallos.length === 1);
  assert.ok(con({ caso: 'E', nombre: '', quien: '1', partidas: '2' }).fallos[0].includes('nombre'));
  assert.ok(con({ caso: 'E', nombre: 'Berta Mir', quien: '3', partidas: '2' }).fallos[0].includes('jugador 1 o al 2'));
  assert.ok(con({ caso: 'E', nombre: 'Berta Mir', quien: '1', partidas: '7' }).fallos[0].includes('de 1 a 6'));
});
ok('clasificación intermedia: se lee igual, pero queda marcada y el resumen lo dice', async () => {
  const l = await lineasPdf(pdfDe(estilo())), o = P.origen(l), fmt = F.detectar(o);
  fmt.final = false;
  const a = F.analizar(o, fmt);
  assert.strictEqual(a.r.final, false);
  assert.ok(a.resumen.endsWith('Partida 7, intermedia'), a.resumen);
  assert.ok(a.avisos.some((t) => t.includes('Esta clasificación no es la final. Pásala al ranking cuando tengas la última.')));
  assert.deepStrictEqual(a.fallos, []);
});

console.log('PDF: con una elección equivocada, la comprobación o la muestra lo delatan');
const equivocada = async (cambio, elige, re) => {
  const l = await lineasPdf(pdfDe(estilo(cambio))), o = P.origen(l), fmt = F.detectar(o);
  elige(fmt);
  const a = F.analizar(o, fmt);
  if (re) assert.ok([...a.fallos, ...a.avisos].some((t) => re.test(t)), 'no lo delata: ' + JSON.stringify([a.fallos, a.avisos]));
  return a;
};
ok('miles con punto en un archivo con coma: ninguna pareja se lee', async () => {
  const a = await equivocada({ miles: ',' }, (f) => { f.miles.v = 'punto'; }, /ninguna pareja|no se han podido leer/);
  assert.ok(a.fallos.length > 0);
});
ok('fecha en otro orden: «No puedo leer la fecha»', async () => equivocada({ fecha: '03/25/2027' }, (f) => { f.fecha.v = 'dma'; }, /No puedo leer la fecha «03\/25\/2027»/));
ok('la fecha dice otra cosa en letra si el orden es el contrario', async () => {
  const l = await lineasPdf(pdfDe(estilo({ fecha: '03/12/2027' }))), o = P.origen(l), fmt = F.detectar(o);
  const letra = (v) => { fmt.fecha.v = v; return F.analizar(o, fmt).fechaLetra; };
  assert.deepStrictEqual([letra('dma'), letra('mda')], ['3 de diciembre de 2027', '12 de marzo de 2027']);
});
ok('grupos 1/2 elegidos como A/B: las filas se rechazan', async () => equivocada({ g: 'num' }, (f) => { f.grupos.v = 'ab'; }, /ninguna pareja|grupo 1/));
ok('separador « / » elegido como « - »: no se ve a los dos jugadores', async () => equivocada({ sep: ' / ' }, (f) => { f.jugadores.sep = 'guion'; }, /no veo a los dos jugadores/));
ok('«Apellidos, Nombre» elegido como «Nombre Apellidos»: la muestra enseña los nombres al revés', async () => {
  const a = await equivocada({ apn: true }, (f) => { f.jugadores.orden = 'nap'; }, null);
  assert.deepStrictEqual(a.muestra[0].jugadores, ['Roig Mas, Ana', 'Vidal Soler, Pau']);
});
ok('descanso «Bye» sin decirlo: la fila no se lee y lo dice', async () => equivocada({ descanso: 'Bye' }, (f) => { f.descanso.v = 'xxx'; }, /no veo a los dos jugadores/));
ok('descanso XXX con «No hay descanso»: no deja seguir', async () => {
  const a = await equivocada({}, (f) => { f.descanso.v = 'ninguno'; }, /que es el descanso/);
  assert.ok(a.fallos.some((t) => /que es el descanso/.test(t)));
});
ok('una marca de retirada que no está: «No encuentro»', async () => {
  const l = await lineasPdf(pdfDe(estilo())), o = P.origen(l), fmt = F.detectar(o);
  fmt.retiradas.v = 'otro'; fmt.retiradas.txt = '[baja]';
  assert.strictEqual(F.analizar(o, fmt).otros.retiradas, 'No encuentro "[baja]" en el archivo');
});
ok('«Otro» escrito: dice cuántas veces lo encuentra («He encontrado "Bye" en 1 fila»)', async () => {
  const l = await lineasPdf(pdfDe(estilo({ descanso: 'Bye', sep: ' + ', marca: { txt: '[baja]' }, retirada: 3 }))), o = P.origen(l), fmt = F.detectar(o);
  assert.strictEqual(fmt.jugadores.sep, 'guion', 'un separador raro no se detecta solo');
  fmt.descanso.v = 'otro'; fmt.descanso.txt = 'Bye'; fmt.jugadores.sep = 'otro'; fmt.jugadores.sepTxt = '+'; fmt.retiradas.v = 'otro'; fmt.retiradas.txt = '[baja]';
  let a = F.analizar(o, fmt);
  assert.deepStrictEqual([a.otros.descanso, a.otros.sep, a.otros.retiradas], ['He encontrado "Bye" en 1 fila', 'He encontrado "+" en 6 filas', 'He encontrado "[baja]" en 1 fila']);
  fmt.descanso.txt = 'Libre'; a = F.analizar(o, fmt);
  assert.strictEqual(a.otros.descanso, 'No encuentro "Libre" en el archivo');
});
ok('lo que se escribe a mano se toma como texto: «.*» no encuentra nada y no rompe', async () => {
  const l = await lineasPdf(pdfDe(estilo())), o = P.origen(l), fmt = F.detectar(o);
  fmt.descanso.v = 'otro'; fmt.descanso.txt = '.*'; fmt.retiradas.v = 'otro'; fmt.retiradas.txt = '(';
  const a = F.analizar(o, fmt);
  assert.deepStrictEqual([a.otros.descanso, a.otros.retiradas], ['No encuentro ".*" en el archivo', 'No encuentro "(" en el archivo']);
});


console.log('Excel de Access (hoja de siempre): cada formato se detecta y se lee igual');
const refAccess = () => A.leer(hojaAccess(), XLSX);
const accesoOk = (st, cambio) => {
  const libro = hojaAccess(st), o = A.origen(libro, XLSX), fmt = F.detectar(o);
  if (cambio) cambio(fmt);
  return { o, fmt, a: F.analizar(o, fmt) };
};
ok('el Excel de siempre: se detecta tal cual y, aceptando lo detectado, da exactamente lo mismo que leerlo solo', () => {
  const libro = hojaAccess(), o = A.origen(libro, XLSX), fmt = F.detectar(o);
  assert.deepStrictEqual([fmt.miles.v, fmt.fecha.v, fmt.grupos.v, fmt.descanso.v, fmt.licencias.v, fmt.retiradas.v, fmt.jugadores.orden], ['punto', 'dma', 'ab', 'xxx', 'a', 'no', 'nap']);
  assert.deepStrictEqual(A.leer(libro, XLSX, fmt), A.leer(libro, XLSX));
  const a = F.analizar(o, fmt);
  assert.deepStrictEqual(a.fallos, []);
  assert.strictEqual(a.resumen, '7 parejas: 5 en el grupo A y 2 en el B. Descanso: una pareja. Partida 7, final');
  assert.strictEqual(a.fechaLetra, '28 de noviembre de 2026');
});
const variantesXl = [
  ['miles con coma (cifras escritas como texto)', { miles: ',' }, (f) => assert.strictEqual(f.miles.v, 'coma')],
  ['fecha mes/día/año escrita como texto', { fecha: '11/28/2026' }, (f) => assert.strictEqual(f.fecha.v, 'mda')],
  ['grupos 1/2', { g: 'num' }, (f) => assert.strictEqual(f.grupos.v, '12')],
  ['«Apellidos, Nombre»', { apn: true }, (f) => assert.strictEqual(f.jugadores.orden, 'apn')],
  ['descanso «Bye»', { descanso: 'Bye' }, (f) => assert.deepStrictEqual([f.descanso.v, f.descanso.txt], ['otro', 'Bye'])],
  ['licencias 460921', { lic: 'b' }, (f) => assert.strictEqual(f.licencias.v, 'b')],
  ['licencias 921', { lic: 'c' }, (f) => assert.strictEqual(f.licencias.v, 'c')],
  ['licencias que no trae', { lic: 'no' }, (f) => assert.strictEqual(f.licencias.v, 'no')],
  ['licencias 46-0921 (otra forma)', { lic: 'otro' }, (f) => assert.deepStrictEqual([f.licencias.v, f.licencias.txt], ['otro', '46-0921'])],
  ['una retirada marcada con «(R)»', { marca: { txt: '(R)' }, retirada: 3 }, (f) => assert.strictEqual(f.retiradas.v, 'pr')],
];
for (const [nombre, st, comprueba] of variantesXl) {
  ok(`${nombre}: lo detecta y se lee igual que la referencia`, () => {
    const ref = refAccess(), { fmt, a } = accesoOk(st);
    comprueba(fmt);
    const quitar = (x) => sinGeo(x).map((y) => ({ ...y, marcada: undefined, jug: undefined, licOrig: undefined }));
    const sin = st.lic === 'no';
    const exp = (g) => quitar(ref.grupos[g]).map((y) => (sin && !y.ficticia ? { ...y, lic1: 'NO', lic2: 'NO' } : y));
    assert.deepStrictEqual(a.r.lineasMalas, []);
    assert.deepStrictEqual(quitar(a.r.grupos.A), exp('A')); assert.deepStrictEqual(quitar(a.r.grupos.B), exp('B'));
    assert.strictEqual(a.r.datos.fecha, '2026-11-28');
    if (st.marca) assert.deepStrictEqual(a.marcadas.map((m) => m.num), [3]);
    assert.strictEqual(a.r.rellenos, 1);
  });
}
ok('todo junto en el Excel (coma, mes/día/año, 1/2, «Apellidos, Nombre», «Bye», licencias 460921, retirada): se lee bien y la pareja marcada espera respuesta', () => {
  const { a, fmt } = accesoOk({ miles: ',', fecha: '11/28/2026', g: 'num', apn: true, descanso: 'Bye', lic: 'b', marca: { txt: '(R)' }, retirada: 3 });
  assert.deepStrictEqual(a.fallos, ['Pareja 3: dime qué pasó.']);
  assert.deepStrictEqual(a.r.lineasMalas, []);
  assert.strictEqual(fmt.retiradas.v, 'pr');
  assert.deepStrictEqual(a.r.grupos.A.map((x) => [x.puesto, x.num, x.pareja, x.lic1, x.lic2]).slice(0, 2), [[1, 5, 'Ana Roig Mas - Pau Vidal Soler', 921, 922], [2, 3, 'Marta Puig - Toni Serra Vila', 923, 'NO']]);
});
ok('con una elección equivocada el Excel lo delata: miles, fecha, grupos, orden de nombre, licencias, descanso', () => {
  const malo = (st, cambio, re) => { const { a } = accesoOk(st, cambio); assert.ok([...a.fallos, ...a.avisos].some((t) => re.test(t)), JSON.stringify([a.fallos, a.avisos])); return a; };
  malo({ miles: ',' }, (f) => { f.miles.v = 'punto'; }, /no se han podido leer|ninguna pareja/);
  malo({ fecha: '11/28/2026' }, (f) => { f.fecha.v = 'dma'; }, /No puedo leer la fecha «11\/28\/2026»/);
  malo({ g: 'num' }, (f) => { f.grupos.v = 'ab'; }, /ninguna pareja|solo caben/);
  const a = accesoOk({ apn: true }, (f) => { f.jugadores.orden = 'nap'; }).a;
  assert.deepStrictEqual(a.muestra[0].jugadores, ['Roig Mas, Ana', 'Vidal Soler, Pau'], 'la muestra enseña los nombres al revés');
  malo({ lic: 'b' }, (f) => { f.licencias.v = 'a'; }, /licencia «460921» no tiene la forma 46\/0921/);
  malo({ descanso: 'Bye' }, (f) => { f.descanso.v = 'xxx'; f.descanso.txt = ''; }, /falta|no veo a los dos jugadores/);
});
ok('licencia «Otro»: se entiende («provincia 46, número 921») y se cuenta cuántas encajan', () => {
  const { a } = accesoOk({ lic: 'otro' });
  assert.ok(/^Entendido: provincia 46, número 921\. La leo bien en 9 de 9 licencias\.$/.test(a.otros.licencias), a.otros.licencias);
  const mal = accesoOk({ lic: 'otro' }, (f) => { f.licencias.txt = 'V0111'; }).a;
  assert.ok(/número 111 \(sin provincia\)/.test(mal.otros.licencias) && mal.fallos.concat(mal.avisos).some((t) => /licencia/.test(t)), JSON.stringify(mal.otros) + JSON.stringify(mal.fallos));
});
ok('fecha como número de Excel: da igual el orden que se elija', () => {
  const { a } = accesoOk({}, (f) => { f.fecha.v = 'mda'; });
  assert.strictEqual(a.r.datos.fecha, '2026-11-28');
});

console.log('«¿Dónde está cada dato?» y después el formato (una sola columna de jugadores, « / », «Apellidos, Nombre», «Bye»)');
const ASIG = { puesto: -1, num: 0, jug: 1, j1: null, j2: null, grupo: 4, pg: 5, pp: 6, dif: 7, pf: 8, pc: 9, lic1: 2, lic2: 3 };
ok('la tabla se reconoce con miles con coma, y el formato se detecta y se lee bien', () => {
  const t = C.tablaExcel(columnasXl({ retirada: 3 }), XLSX);
  assert.ok(t, 'se reconoce como tabla aunque los miles lleven coma');
  assert.strictEqual(t.datos.fecha, '2026-11-28', 'la fecha 11/28/2026 se reconoce aunque no sea día/mes/año');
});
ok('con las columnas asignadas: formato detectado, lectura igual que la referencia y la marcada pendiente', () => {
  const t = C.tablaExcel(columnasXl({ retirada: 3 }), XLSX), datos = { nombre: NOMBRE, fecha: '11/28/2026' };
  const o = C.origen(t, ASIG, datos), fmt = F.detectar(o);
  assert.deepStrictEqual([fmt.miles.v, fmt.fecha.v, fmt.grupos.v, fmt.jugadores.sep, fmt.jugadores.orden, fmt.descanso.v, fmt.descanso.txt, fmt.retiradas.v, fmt.licencias.v], ['coma', 'mda', '12', 'barra', 'apn', 'otro', 'Bye', 'pr', 'a']);
  const a = F.analizar(o, fmt);
  assert.deepStrictEqual(a.fallos, ['Pareja 3: dime qué pasó.']);
  const ref = refAccess(), quitar = (x) => sinGeo(x).map((y) => ({ ...y, marcada: undefined, jug: undefined, licOrig: undefined, puesto: undefined, nombres: undefined, _donde: undefined }));
  assert.deepStrictEqual(quitar(a.r.grupos.A).map((y) => [y.num, y.pareja, y.pg, y.dif, y.pf, y.pc, y.lic1, y.lic2]), quitar(ref.grupos.A).map((y) => [y.num, y.pareja, y.pg, y.dif, y.pf, y.pc, y.lic1, y.lic2]));
  assert.strictEqual(a.fechaLetra, '28 de noviembre de 2026');
  assert.strictEqual(a.r.rellenos, 1);
});
ok('con una elección equivocada, el paso lo dice con la fila', () => {
  const t = C.tablaExcel(columnasXl(), XLSX), datos = { nombre: NOMBRE, fecha: '11/28/2026' }, o = C.origen(t, ASIG, datos), fmt = F.detectar(o);
  fmt.jugadores.sep = 'guion';
  const a = F.analizar(o, fmt);
  assert.strictEqual(a.r, null);
  assert.ok(a.fallos.some((m) => /Fila 2: en «Pareja» no veo a los dos jugadores/.test(m)), a.fallos.join(' | '));
  fmt.jugadores.sep = 'barra'; fmt.miles.v = 'punto';
  assert.ok(F.analizar(o, fmt).fallos.some((m) => /no es un número entero/.test(m)));
});


console.log('Lo que cambia en la revisión de siempre (assets/resumen.js)');
const conRetirada = async (caso) => {
  const l = await lineasPdf(pdfDe(estilo({ marca: { txt: '(R)' }, retirada: 3 }))), o = P.origen(l), fmt = F.detectar(o);
  fmt.retiradas.casos = { 3: caso };
  return F.analizar(o, fmt);
};
ok('una pareja retirada con menos partidas jugadas no bloquea (ganadas + perdidas = partida de la retirada − 1)', async () => {
  const filas = TORNEO.map((t) => (t[2] === 3 ? [...t.slice(0, 5), 3, 1, t[7], t[8], t[9]] : t));
  const l = await lineasPdf(pdfDe(estilo({ marca: { txt: '(R)' }, retirada: 3 }), filas)), o = P.origen(l), fmt = F.detectar(o);
  fmt.retiradas.casos = { 3: { caso: '10', desde: '5' } };
  const a = F.analizar(o, fmt);
  assert.strictEqual(a.marcadas[0].sugerida, 5, 'sugiere la partida siguiente a las jugadas');
  assert.deepStrictEqual(R.validar(a.r, {}).filter((v) => v.cod === 'R06'), [], JSON.stringify(R.validar(a.r, {})));
  fmt.retiradas.casos = { 3: { caso: '10', desde: '6' } };
  assert.ok(R.validar(F.analizar(o, fmt).r, {}).some((v) => v.cod === 'R06' && v.gravedad === 'bloquea'), 'si no cuadra con la partida de la retirada, sigue bloqueando');
  const j = R.construir(a.r, null).participantes.find((p) => p.id === 3);
  assert.deepStrictEqual([j.ret, j.ret_desde], [true, 5]);
});
ok('9J1 y 9J2 valen como caso de la pareja y no hace falta la partida; la web no la marca retirada', async () => {
  for (const caso of ['9J1', '9J2']) {
    const a = await conRetirada({ caso });
    assert.deepStrictEqual(R.validar(a.r, {}).filter((v) => v.gravedad === 'bloquea'), []);
    const p = R.construir(a.r, null).participantes.find((q) => q.id === 3);
    assert.deepStrictEqual([p.ret, p.ret_desde], [false, null]);
    const b = R.bloque(a.r);
    assert.strictEqual(b.filas.find((f) => f[3] === 'Marta Puig')[11], caso);
  }
});
ok('el bloque del ranking lleva la retirada (columna G) y el caso (L) de la pareja, y el sustituto del caso E', async () => {
  const a = await conRetirada({ caso: 'E', nombre: 'Berta Mir', quien: '2', partidas: '3', lic: '0777' });
  const b = R.bloque(a.r), f = b.filas.find((q) => q[3] === 'Marta Puig');
  assert.deepStrictEqual(f.slice(6), ['', 777, 'Berta Mir', 2, 3, 'E']);
  const nueve = R.bloque((await conRetirada({ caso: '9', desde: '4' })).r).filas.find((q) => q[3] === 'Marta Puig');
  assert.deepStrictEqual([nueve[6], nueve[11]], [4, 9]);
});
ok('con «Apellidos, Nombre» la web recibe el nombre y el primer apellido bien separados', async () => {
  const l = await lineasPdf(pdfDe(estilo({ apn: true }))), o = P.origen(l), a = F.analizar(o, F.detectar(o));
  const p = R.construir(a.r, null).participantes.find((q) => q.id === 5);
  assert.deepStrictEqual([p.j1_nombre, p.j1_apellido1, p.j2_nombre, p.j2_apellido1, p.corto], ['Ana', 'Roig', 'Pau', 'Vidal', 'Roig-Vidal']);
});


console.log('Clasificación intermedia: se publica «en_juego», sin ganador, sin cambiar el contrato');
const CT = require('../assets/contrato.js');
const contrato = (j) => {          // la hoja WEB que saldría de ese JSON, leída y validada por el contrato (sin mesas, como todo lo que viene de otra mesa)
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'ctr-'));
  fs.writeFileSync(path.join(t, 'a.json'), JSON.stringify(j));
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx.py'), path.join(t, 'a.json'), path.join(t, 'a.xlsx')]);
  const r = CT.leer(XLSX.read(fs.readFileSync(path.join(t, 'a.xlsx')), { type: 'buffer', sheets: 'WEB' }).Sheets.WEB);
  return { r, v: CT.validar(r, CT.construir(r, 'x'), { indice: null, actual: null }) };
};
ok('una clasificación intermedia sale con estado «en_juego», sin ganador, y pasa la validación del contrato igual que la final', async () => {
  const l = await lineasPdf(pdfDe(estilo())), o = P.origen(l), fmt = F.detectar(o);
  const final = R.construir(F.analizar(o, fmt).r, null);
  assert.strictEqual(final.torneo.estado, 'terminado');
  fmt.final = false;
  const a = F.analizar(o, fmt), j = R.construir(a.r, null);
  assert.deepStrictEqual([j.torneo.estado, j.torneo.ganador, j.torneo.tipo, j.version, j.jornada.numero, j.jornada.completa], ['en_juego', undefined, 'parejas', '1.0', 7, true]);
  const entrada = CT.indiceNuevo(null, j).torneos[0];
  assert.deepStrictEqual([entrada.estado, entrada.ganador], ['en_juego', null], 'en la portada no se ve ganador');
  assert.deepStrictEqual(j.clasificacion, final.clasificacion, 'las mismas cifras que la final');
  const sinEstado = (x) => { const c = JSON.parse(JSON.stringify(x)); c.torneo.estado = null; return c; };
  assert.deepStrictEqual(sinEstado(j), sinEstado(final), 'solo cambia el estado');
  const dc = contrato(j), df = contrato(final);
  assert.strictEqual(dc.r.meta.estado, 'en_juego');
  assert.deepStrictEqual(dc.v.map((x) => x.cod), df.v.map((x) => x.cod), 'el contrato no encuentra nada nuevo: ni estado, ni jornada, ni fecha');
  assert.ok(!dc.v.some((x) => ['V02', 'V03', 'V04', 'V17', 'V18'].includes(x.cod)));
});


console.log('Aviso del número de partidas para el Excel del ranking');
ok('el aviso lleva el número de partidas, y si no se conoce lo dice y pide mirarlo en el acta', () => {
  assert.strictEqual(F.avisoPartidas(7), 'En tu Excel del ranking, hoja Torneos, escribe 7 en "Nº de partidas" de este torneo. Si la dejas vacía, nadie puntúa.');
  assert.strictEqual(F.avisoPartidas(5), 'En tu Excel del ranking, hoja Torneos, escribe 5 en "Nº de partidas" de este torneo. Si la dejas vacía, nadie puntúa.');
  for (const v of [NaN, null, undefined, 0]) assert.ok(/^No sé cuántas partidas se jugaron\. Mira el número en el acta/.test(F.avisoPartidas(v)) && /Si la dejas vacía, nadie puntúa\.$/.test(F.avisoPartidas(v)));
});

(async () => {
  for (const [nombre, fn] of pendientes) {
    try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 8).join('\n       ')); }
  }
  console.log(`\n${hechos} bien, ${fallos} mal`);
  process.exit(fallos ? 1 : 0);
})();
