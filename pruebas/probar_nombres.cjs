// Prueba de la parte sin navegador de los nombres de los jugadores (assets/nombres.js): recordar identificaciones, proponerlas, formas con su campeonato,
// otras formas del nombre en el ranking (el nombre del ranking es el del Excel de la Federación, no cambia), mezcla de dos subidas y primer relleno desde el Excel del ranking.
// Todo inventado («Matilde Ruiz Soler» que luego se registra como «Maty Ruiz»). Uso: node pruebas/probar_nombres.cjs
const assert = require('assert');
const N = require('../assets/nombres.js');
const LP = require('../assets/leerpdf.js');
const Persona = require('../assets/persona.js');

let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };

// La lista del ranking, como la deja LP.leerJugadores.
const jug = (codigo, nombre, ap1, ap2, lics) => ({ codigo, nombre, ap1, ap2, vigente: null, lics: lics.map((l) => ({ lic: l, desde: 2020, hasta: null })),
  completo: LP.norm(`${nombre} ${ap1} ${ap2}`), corto: LP.norm(`${nombre} ${ap1}`), sinAp2: LP.norm(ap2) === '' });
const IX = { jugadores: [jug('J0001', 'Matilde', 'Ruiz', 'Soler', [101]), jug('J0002', 'Pau', 'Vidal', 'Gil', [102]), jug('J0003', 'Lola', 'Mora', 'Pons', [103]), jug('J0004', 'Eloy', 'Sanz', 'Roca', [104])], errores: [], avisos: [] };

const A = { c: '1º Torneo de prueba', f: '2026-10-10' }, B = { c: '2º Torneo de prueba', f: '2026-11-20' }, Cc = { c: '3º Torneo de prueba', f: '2026-12-05' };
const pdf = (cam, parejas) => ({ origen: 'pdf', datos: { nombre: cam.c, fecha: cam.f }, grupos: { A: parejas.map((p, i) => ({ puesto: i + 1, num: i + 1, pareja: p })), B: [] } });
const sinCodigos = (d) => { const c = JSON.parse(JSON.stringify(d)); delete c.personas; for (const x of c.no_federados) delete x.p; return c; };   // los códigos de persona son al azar: se comparan aparte
const sinPend = (r, ix, dec) => { const b = LP.armar(r, ix, dec); return { b, ids: N.identificar(r, ix, dec, LP, new Set(b.pendientes.map((p) => p.clave))) }; };

console.log('Formato del archivo');
ok('vacío es válido y se escribe y se lee igual', () => {
  const t = N.aTexto(N.vacio());
  assert.deepStrictEqual(N.leer(t).datos, N.vacio());
  assert.ok(t.endsWith('\n'));
});
ok('rechaza lo que no es un archivo de nombres, sin tocarlo', () => {
  for (const t of ['', 'no es json', '[]', '{"version":3,"jugadores":{},"no_federados":[]}', '{"version":1,"jugadores":[],"no_federados":[]}',
    JSON.stringify({ version: 1, jugadores: { J1: { formas: [{ t: 'Ana 5551234', n: 'Ana', a: 'X', c: 'c', f: '2026-01-01' }] } }, no_federados: [] }),
    JSON.stringify({ version: 1, jugadores: { 'a b': { formas: [] } }, no_federados: [] })]) assert.ok(N.leer(t).error, t);
});

console.log('Recordar y proponer (regla 1)');
// Subida 1: «Matilde Ruiz Soler» y «Pau Vidal Gil» salen solos por su nombre.
const r1 = pdf(A, ['Matilde Ruiz Soler - Pau Vidal Gil', 'Lola Mora - Pepe Gil']);
let datos = N.vacio();
ok('una identificación sale con su jugador, la forma tal como venía y el campeonato', () => {
  const dec = { 'A:2:2': 'NO' };
  const { ids } = sinPend(r1, IX, dec);
  const m = ids.find((x) => x.texto === 'Matilde Ruiz Soler');
  assert.strictEqual(m.cod, 'J0001');
  assert.strictEqual(ids.find((x) => x.texto === 'Pepe Gil').cod, null);                   // no federado decidido
  const ops = N.registros(ids, IX, A);
  datos = N.aplicar(N.vacio(), ops);
  assert.deepStrictEqual(datos.jugadores.J0001.formas, [{ t: 'Matilde Ruiz Soler', n: 'Matilde', a: 'Ruiz', ...A }]);
  assert.deepStrictEqual(sinCodigos(datos).no_federados, [{ t: 'Pepe Gil', ...A, e: 1 }]);
  assert.ok(Persona.esCodigo(datos.no_federados[0].p) && datos.personas[datos.no_federados[0].p].nf === 1, 'el no federado recibe su código de persona');
});
ok('la subida siguiente propone la identificación ya marcada y dice dónde se eligió', () => {
  const ops = N.registros([{ texto: 'Maty Ruiz', cod: 'J0001', elegido: true }], IX, B);
  datos = N.aplicar(datos, ops);
  const p = N.proponer(datos, 'maty  RUIZ');                                               // mayúsculas y espacios no importan
  assert.deepStrictEqual([p.que, p.cod, p.c, p.e], ['jugador', 'J0001', B.c, 1]);
  assert.strictEqual(N.proponer(datos, 'Otra Persona'), null);
});
ok('un no federado recordado se propone como tal', () => {
  const p = N.proponer(datos, 'pepe gil');
  assert.deepStrictEqual([p.que, p.c], ['nofed', A.c]);
});
ok('si una forma se decidió dos veces, manda la del campeonato más reciente (aunque se subiera antes)', () => {
  let d = N.aplicar(N.vacio(), [{ op: 'nofed', t: 'Eloy Sanz', ...B }]);
  d = N.aplicar(d, N.registros([{ texto: 'Eloy Sanz', cod: 'J0004', elegido: true }], IX, A));   // el campeonato viejo se sube después
  assert.strictEqual(N.proponer(d, 'Eloy Sanz').que, 'nofed');
  d = N.aplicar(d, N.registros([{ texto: 'Eloy Sanz', cod: 'J0004', elegido: true }], IX, Cc));
  assert.strictEqual(N.proponer(d, 'Eloy Sanz').cod, 'J0004');
});
ok('volver a subir el mismo campeonato no duplica, y lo último que se decide manda', () => {
  const ops = N.registros([{ texto: 'Pepe Gil', cod: 'J0002', elegido: true }], IX, A);       // antes lo había marcado como no federado
  const d = N.aplicar(datos, ops);
  assert.strictEqual(d.no_federados.some((x) => N.norm(x.t) === 'pepe gil'), false);
  assert.strictEqual(N.proponer(d, 'Pepe Gil').cod, 'J0002');
  assert.deepStrictEqual(N.aplicar(d, ops), d);
});
ok('no se da por buena sola: sin decisión del árbitro, la forma recordada sigue pendiente en el bloque', () => {
  const r = pdf(Cc, ['Maty Ruiz - Pau Vidal Gil']);
  const b = LP.armar(r, IX, {});
  assert.deepStrictEqual(b.pendientes.map((p) => [p.clave, p.texto]), [['A:1:1', 'Maty Ruiz']]);
});

console.log('Formas, página del campeonato y ranking (reglas 2 y 3)');
ok('un jugador con dos formas las enseña con el campeonato de cada una, la más reciente primero', () => {
  const f = N.formasDe(datos, 'J0001');
  assert.deepStrictEqual(f.map((x) => [x.t, x.c]), [['Maty Ruiz', B.c], ['Matilde Ruiz Soler', A.c]]);
  assert.deepStrictEqual([f[0].n, f[0].a], ['Maty', 'Ruiz']);
});
ok('en la página del campeonato, por defecto sale la forma del archivo (no se cambia nada)', () => {
  const r = pdf(B, ['Maty Ruiz - Pau Vidal Gil']);
  const { ids } = sinPend(r, IX, { 'A:1:1': 'J0001' });
  assert.strictEqual(ids[0].texto, 'Maty Ruiz');
  assert.strictEqual(N.formasDe(datos, 'J0001').length, 2);                              // elegir otra es cosa del árbitro, no del archivo
});
ok('el último registro ya no decide ningún nombre del ranking: no hay nombre del ranking en el archivo de nombres', () => {
  assert.strictEqual(N.nombreRanking, undefined);
  assert.strictEqual(N.preguntaFijado, undefined);
});

console.log('Un archivo con nombre fijado (de antes) se lee sin error y ya no se usa');
const conFijado = () => ({ version: 1, jugadores: { J0001: { formas: [{ t: 'Maty Ruiz', n: 'Maty', a: 'Ruiz', c: 'Torneo viejo', f: '2026-10-01' }], fijado: { n: 'Matilde', a: 'Ruiz' } } }, no_federados: [] });
ok('se lee sin error, se vuelve a escribir igual y las operaciones nuevas no lo pierden ni lo piden', () => {
  const l = N.leer(JSON.stringify(conFijado()));
  assert.strictEqual(l.error, undefined);
  assert.deepStrictEqual(l.datos.jugadores.J0001.fijado, { n: 'Matilde', a: 'Ruiz' });
  assert.deepStrictEqual(N.leer(N.aTexto(l.datos)).datos, l.datos);
  const d = N.aplicar(l.datos, N.registros([{ texto: 'Mati Ruiz', cod: 'J0001', elegido: true }], IX, Cc));
  assert.deepStrictEqual(d.jugadores.J0001.fijado, { n: 'Matilde', a: 'Ruiz' });
  assert.strictEqual(d.jugadores.J0001.formas.length, 2);
});
ok('las operaciones «fijar» y «soltar» ya no hacen nada', () => {
  const d = N.aplicar(datos, [{ op: 'fijar', cod: 'J0001', n: 'Matilde', a: 'Ruiz' }, { op: 'soltar', cod: 'J0001' }]);
  assert.deepStrictEqual(d, datos);
});

console.log('Cambiar un nombre no cambia a quién pertenecen los puntos (regla 5)');
ok('el ranking sale con el nombre del Excel (el de la Federación): publicar no cambia ningún nombre, y las filas se unen por la licencia, no por el nombre', () => {
  const doc = { ranking: [{ puesto: 1, nombre: 'Matilde', apellido1: 'Ruiz', licencia: '46/ 0101', licencia_ant: null, total: 900 }, { puesto: 2, nombre: 'Otra', apellido1: 'Cosa', licencia: '46/ 0777', licencia_ant: null, total: 800 },
    { puesto: 3, nombre: 'Pau', apellido1: 'Vidal', licencia: '46/ 0102', licencia_ant: null, total: 700 }] };
  const r = N.aplicarARanking(doc, IX, datos);
  assert.deepStrictEqual(r.doc.ranking.map((f) => [f.nombre, f.apellido1, f.licencia, f.total]), doc.ranking.map((f) => [f.nombre, f.apellido1, f.licencia, f.total]));
  assert.strictEqual(r.cambios, undefined);
  assert.deepStrictEqual(r.doc.ranking[0].otros_nombres, [{ nombre: 'Maty Ruiz', campeonatos: [B.c] }]);       // «Matilde Ruiz Soler» es el nombre de la Federación: no cuenta como otra forma
  assert.strictEqual('otros_nombres' in r.doc.ranking[1], false);
});
ok('si la licencia no está en la lista, o es de dos personas, el nombre se queda como viene', () => {
  const doble = { jugadores: [...IX.jugadores, jug('J0009', 'Otra', 'Gente', 'X', [101])] };
  const doc = { ranking: [{ puesto: 1, nombre: 'Matilde', apellido1: 'Ruiz', licencia: '46/ 0101', licencia_ant: null }] };
  assert.deepStrictEqual(N.aplicarARanking(doc, doble, datos).doc.ranking[0], doc.ranking[0]);
});

console.log('Otras formas del nombre en el ranking');
{
  const nf = N.aplicar(N.vacio(), [
    ...N.registros([{ texto: 'Matilde Ruiz Soler', cod: 'J0001' }, { texto: 'Pau Vidal Gil', cod: 'J0002' }, { texto: 'Pepe Gil', cod: null, elegido: true }], IX, { c: '2º CULLERA', f: '2026-09-01' }),
    ...N.registros([{ texto: 'Maty R.', cod: 'J0001', elegido: true }], IX, { c: '5º VENTA DEL MORO', f: '2026-10-01' }),
    ...N.registros([{ texto: 'Matilde Ruiz Soler', cod: 'J0001' }, { texto: 'Pau Vidal Gil', cod: 'J0002' }], IX, { c: '6º TORRENT', f: '2026-10-20' }),
    ...N.registros([{ texto: 'Maty Ruiz', cod: 'J0001', elegido: true }, { texto: 'Paulino Vidal Gil', cod: 'J0002', elegido: true }], IX, { c: '9º SEGLE XXI', f: '2026-11-10' }),
    ...N.registros([{ texto: 'maty  RUIZ', cod: 'J0001' }, { texto: 'Pepe Gil', cod: null, elegido: true }], IX, { c: '10º ALZIRA', f: '2026-11-20' })]);
  const doc = { version: '1.4', ranking: [
    { puesto: 1, nombre: 'Matilde', apellido1: 'Ruiz', licencia: '46/ 0101', licencia_ant: null, total: 900 },
    { puesto: 2, nombre: 'Pau', apellido1: 'Vidal', licencia: '46/ 0102', licencia_ant: null, total: 800 },
    { puesto: 3, nombre: 'Otra', apellido1: 'Cosa', licencia: '46/ 0777', licencia_ant: null, total: 700 },
    { puesto: 4, nombre: 'Lola', apellido1: 'Mora', licencia: '46/ 0103', licencia_ant: null, total: 600 }] };
  const copia = JSON.stringify(doc);
  const r = N.aplicarARanking(doc, IX, nf);
  ok('el ranking sale con el nombre del Excel («Matilde Ruiz»), aunque el último registro sea «Maty Ruiz»', () => {
    assert.deepStrictEqual(r.doc.ranking.map((f) => [f.nombre, f.apellido1]), [['Matilde', 'Ruiz'], ['Pau', 'Vidal'], ['Otra', 'Cosa'], ['Lola', 'Mora']]);
  });
  ok('cada jugador lleva sus otras formas, con el campeonato donde salió así; la más reciente primero; las que solo difieren en tildes, mayúsculas o espacios son una', () => {
    assert.deepStrictEqual(r.doc.ranking[0].otros_nombres, [{ nombre: 'maty RUIZ', campeonatos: ['10º ALZIRA', '9º SEGLE XXI'] }, { nombre: 'Maty R.', campeonatos: ['5º VENTA DEL MORO'] }]);
  });
  ok('no sale el nombre de la Federación («Matilde Ruiz Soler», «Pau Vidal Gil») ni el que sale en el ranking, ni «no federado»; otra forma con segundo apellido sí', () => {
    assert.ok(!r.doc.ranking[0].otros_nombres.some((x) => /^matilde ruiz( soler)?$/i.test(x.nombre)));
    assert.deepStrictEqual(r.doc.ranking[1].otros_nombres, [{ nombre: 'Paulino Vidal Gil', campeonatos: ['9º SEGLE XXI'] }]);
    assert.ok(!JSON.stringify(r.doc).includes('Pepe Gil'));
  });
  ok('sin licencia en la lista la fila queda como venía; un jugador de la lista sin nada en el archivo solo suma su segundo apellido', () => {
    assert.deepStrictEqual(r.doc.ranking[2], doc.ranking[2]);
    assert.deepStrictEqual(r.doc.ranking[3], { ...doc.ranking[3], apellido2: 'Pons' });
  });
  ok('cada fila reconocida lleva su segundo apellido tal como viene en la hoja Jugadores y el código de persona del archivo; el nombre y el primer apellido no cambian', () => {
    assert.deepStrictEqual(r.doc.ranking.map((f) => f.apellido2), ['Soler', 'Gil', undefined, 'Pons']);
    assert.deepStrictEqual(r.doc.ranking.map((f) => f.codigo), [N.codigoDeJ(nf, 'J0001'), N.codigoDeJ(nf, 'J0002'), undefined, undefined]);
    assert.ok(Persona.esCodigo(r.doc.ranking[0].codigo) && r.doc.ranking[0].codigo !== r.doc.ranking[1].codigo);
    assert.deepStrictEqual(N.aplicarARanking(doc, IX, null).doc.ranking.map((f) => [f.codigo, f.apellido2]), [[undefined, 'Soler'], [undefined, 'Gil'], [undefined, undefined], [undefined, 'Pons']], 'sin archivo de nombres, solo el segundo apellido');
    assert.deepStrictEqual(N.opsRanking(doc, IX), [{ op: 'persona', j: 'J0001' }, { op: 'persona', j: 'J0002' }, { op: 'persona', j: 'J0003' }]);
    const con = N.aplicar(nf, N.opsRanking(doc, IX));
    assert.ok(N.aplicarARanking(doc, IX, con).doc.ranking[3].codigo, 'una orden de persona da código a un jugador sin formas');
  });
  ok('no se toca el documento que llega', () => assert.strictEqual(JSON.stringify(doc), copia));
  ok('las otras formas no llevan licencias ni números: solo nombre y campeonato', () => {
    for (const f of r.doc.ranking) for (const o of f.otros_nombres || []) assert.deepStrictEqual(Object.keys(o).sort(), ['campeonatos', 'nombre']);
  });
  ok('el ejemplo: licencia «Matilde Ruiz Soler», registrada en un torneo como «Maty Ruiz»: el ranking dice «Matilde Ruiz» y la ficha «Maty Ruiz» con su campeonato', () => {
    const d = N.aplicar(N.vacio(), N.registros([{ texto: 'Maty Ruiz', cod: 'J0001', elegido: true }], IX, { c: '4º NAVIDAD - CLUB SEGLE XXI', f: '2026-11-28' }));
    const f = N.aplicarARanking({ ranking: [{ puesto: 1, nombre: 'Matilde', apellido1: 'Ruiz', licencia: '46/ 0101' }] }, IX, d).doc.ranking[0];
    assert.deepStrictEqual([f.nombre, f.apellido1, f.otros_nombres], ['Matilde', 'Ruiz', [{ nombre: 'Maty Ruiz', campeonatos: ['4º NAVIDAD - CLUB SEGLE XXI'] }]]);
  });
}

console.log('Dos subidas casi a la vez (sha)');
ok('las operaciones se aplican sobre lo último que hay: nadie pierde nombres', () => {
  const base = N.aplicar(N.vacio(), N.registros([{ texto: 'Matilde Ruiz Soler', cod: 'J0001' }], IX, A));
  const mia = N.registros([{ texto: 'Maty Ruiz', cod: 'J0001', elegido: true }], IX, B);
  const suya = N.registros([{ texto: 'Lola Mora', cod: 'J0003' }, { texto: 'Pepe Gil', cod: null, elegido: true }], IX, Cc);
  const remoto = N.aplicar(base, suya);                                                     // la otra mesa guardó primero
  const unido = N.aplicar(remoto, mia);                                                     // se relee, se mezcla y se vuelve a intentar
  assert.deepStrictEqual(sinCodigos(unido), sinCodigos(N.aplicar(N.aplicar(base, mia), suya)));   // el orden no cambia el resultado
  assert.strictEqual(unido.jugadores.J0001.formas.length, 2);
  assert.strictEqual(unido.jugadores.J0003.formas.length, 1);
  assert.strictEqual(unido.no_federados.length, 1);
});

console.log('Lo que se dice en el plan');
ok('cuenta los nombres nuevos, y no cuenta como nuevos los que ya estaban en otro campeonato', () => {
  const antes = N.aplicar(N.vacio(), N.registros([{ texto: 'Matilde Ruiz Soler', cod: 'J0001' }], IX, A));
  const ops = [...N.registros([{ texto: 'Matilde Ruiz Soler', cod: 'J0001' }, { texto: 'Lola Mora', cod: 'J0003' }, { texto: 'Pepe Gil', cod: null, elegido: true }, { texto: 'Mati Ruiz', cod: 'J0001', elegido: true }], IX, B),
    { op: 'fijar', cod: 'J0001', n: 'Matilde', a: 'Ruiz' }];                                  // ya no hace nada
  const c = N.resumenCambios(antes, N.aplicar(antes, ops));
  assert.deepStrictEqual([c.nuevos, c.registros, c.fijados], [3, 1, undefined]);
  assert.deepStrictEqual(N.textoPlan(c, null), ['Se guardan 3 nombres nuevos.', 'Se anota el campeonato de 1 nombre que ya estaba.', 'Se da código a 2 personas.']);
  assert.deepStrictEqual(N.textoPlan(N.resumenCambios(antes, antes), null), ['No hay nombres nuevos que guardar.']);
  assert.deepStrictEqual(N.textoPlan({ nuevos: 1, registros: 0, fijados: 0 }, null), ['Se guarda 1 nombre nuevo.']);
});

console.log('Formas que faltan, sacadas del Excel del ranking (todos los torneos)');
ok('una forma «falta» solo se añade si ese jugador no la tiene ya con esa fecha (aunque el campeonato se llame de otra manera), y no pisa lo que ya había', () => {
  const base = N.aplicar(N.vacio(), [{ op: 'forma', cod: 'J0001', t: 'Maty Ruiz', n: 'Maty', a: 'Ruiz', c: 'Nombre oficial del torneo', f: '2026-11-01', e: 1 }, ]);
  base.jugadores.J0001.fijado = { n: 'Matilde', a: 'Ruiz' };                              // de antes: se conserva
  const ops = [{ op: 'forma', falta: 1, cod: 'J0001', t: 'maty  ruiz', n: 'Maty', a: 'Ruiz', c: '2º TORNEO', f: '2026-11-01' },       // ya está con esa fecha
    { op: 'forma', falta: 1, cod: 'J0001', t: 'Matilde Ruiz Soler', n: 'Matilde', a: 'Ruiz', c: '1º TORNEO', f: '2026-10-01' }];   // falta
  const d = N.aplicar(base, ops);
  assert.deepStrictEqual(d.jugadores.J0001.formas.map((x) => [x.t, x.c, x.e || 0]), [['Maty Ruiz', 'Nombre oficial del torneo', 1], ['Matilde Ruiz Soler', '1º TORNEO', 0]]);
  assert.deepStrictEqual(d.jugadores.J0001.fijado, { n: 'Matilde', a: 'Ruiz' });
  assert.deepStrictEqual(N.aplicar(d, ops), d);
});
ok('el plan habla de «formas nuevas» cuando se le pide', () => {
  assert.deepStrictEqual(N.textoPlan({ nuevos: 3, registros: 0, fijados: 0 }, null, 'formas'), ['Se guardan 3 formas nuevas.']);
  assert.deepStrictEqual(N.textoPlan({ nuevos: 1, registros: 0, fijados: 0 }, null, 'formas'), ['Se guarda 1 forma nueva.']);
});

console.log('Primer relleno desde el Excel del ranking');
// Un «Excel» inventado con las hojas Jugadores, Licencias, Torneos y Resultados (el bloque del torneo k empieza en la fila 6 + 203·(k − 1)).
const hoja = (celdas) => Object.fromEntries(Object.entries(celdas).map(([k, v]) => [k, { v }]));
const wbRanking = () => {
  const J = { A2: 'Código', B2: 'Nombre', C2: '1er apellido', D2: '2º apellido' }, L = { A2: 'Licencia', B2: 'Código de jugador' };
  IX.jugadores.forEach((j, i) => { const r = 3 + i; Object.assign(J, { ['A' + r]: j.codigo, ['B' + r]: j.nombre, ['C' + r]: j.ap1, ['D' + r]: j.ap2 }); Object.assign(L, { ['A' + r]: j.lics[0].lic, ['B' + r]: j.codigo, ['D' + r]: 2020 }); });
  const T = { B3: '1º TORNEO', C3: '10/10/2026', B4: '2º TORNEO', C4: '2026-11-20' };
  const R = { A6: 'A', B6: 1, C6: 101, D6: 'Matilde Ruiz', E6: 102, F6: 'Pau Vidal', A7: 'A', B7: 2, C7: 'NO', D7: 'Pepe Gil', E7: 103, F7: 'Lola Mora', A8: 'A', B8: 3, C8: 'NO', D8: 'XXX XXX', E8: 'NO', F8: 'ZZZ ZZZ' };
  Object.assign(R, { A209: 'A', B209: 1, C209: 101, D209: 'Maty Ruiz', E209: 104, F209: 'Eloy Sanz', H209: 102, I209: 'Pau V' });
  return { Sheets: { Jugadores: hoja(J), Licencias: hoja(L), Torneos: hoja(T), Resultados: hoja(R) } };
};
ok('crea las formas y los no federados de los torneos ya cargados, con su campeonato y su fecha', () => {
  const r = N.desdeExcel(wbRanking(), null, LP);
  assert.deepStrictEqual(r.errores, []);
  const d = N.aplicar(N.vacio(), r.ops);
  assert.deepStrictEqual(d.jugadores.J0001.formas.map((x) => [x.t, x.n, x.a, x.c, x.f]), [['Matilde Ruiz', 'Matilde', 'Ruiz', '1º TORNEO', '2026-10-10'], ['Maty Ruiz', 'Maty', 'Ruiz', '2º TORNEO', '2026-11-20']]);
  assert.deepStrictEqual(d.jugadores.J0002.formas.map((x) => x.t), ['Pau Vidal', 'Pau V']);
  assert.deepStrictEqual(d.no_federados.map((x) => x.t), ['Pepe Gil']);                    // la pareja de relleno «XXX XXX» no es nadie
  assert.deepStrictEqual([r.jugadores, r.torneos], [3 + 1, 2]);
});
ok('con { faltan: true } solo da formas de jugadores (con licencia), marcadas como «falta»', () => {
  const r = N.desdeExcel(wbRanking(), null, LP, { faltan: true });
  assert.ok(r.ops.length && r.ops.every((o) => o.op === 'forma' && o.falta === 1));
  assert.strictEqual(N.aplicar(N.vacio(), r.ops).no_federados.length, 0);
});
ok('un Excel que no es el del ranking no da nada y lo dice', () => {
  const r = N.desdeExcel({ Sheets: {} }, null, LP);
  assert.deepStrictEqual(r.ops, []);
  assert.ok(r.errores.length);
});

console.log('Personas: unir, separar, nombre y licencia');
// Una base: Matilde (J0001) con dos formas, Pau (J0002), y dos no federados («Pepe Gil» en el torneo B y «José Gil» en el C, que son la misma persona sin saberlo el programa).
const SW = { c: 'Torneo W', f: '2026-12-05' };
const base = () => N.aplicar(N.vacio(), [
  { op: 'forma', cod: 'J0001', t: 'Matilde Ruiz Soler', n: 'Matilde', a: 'Ruiz', ...A, w: 'torneo-a-2026-10-10', u: 1, q: 1 },
  { op: 'forma', cod: 'J0001', t: 'Maty Ruiz', n: 'Maty', a: 'Ruiz', ...B, w: 'torneo-b-2026-11-20', u: 4, q: 2 },
  { op: 'forma', cod: 'J0002', t: 'Pau Vidal Gil', n: 'Pau', a: 'Vidal', ...A, w: 'torneo-a-2026-10-10', u: 2, q: 1 },
  { op: 'nofed', t: 'Pepe Gil', ...B, w: 'torneo-b-2026-11-20', u: 4, q: 1 },
  { op: 'nofed', t: 'José Gil', ...Cc, w: 'torneo-c-2026-12-05', u: 7, q: 1 },
  { op: 'nofed', t: 'Rosa Sol', ...Cc, w: 'torneo-c-2026-12-05', u: 7, q: 2 }]);
const cod = (d, j) => N.codigoDeJ(d, j);
const nf = (d, t) => d.no_federados.find((x) => x.t === t).p;
ok('unir dos no federados: queda un código, el otro pasa a alias y sus formas pasan al que queda; repetirlo no cambia nada', () => {
  const d0 = base(), a = nf(d0, 'Pepe Gil'), b = nf(d0, 'José Gil');
  assert.notStrictEqual(a, b);
  const d1 = N.aplicar(d0, [{ op: 'unir', a, b }]);
  assert.strictEqual(nf(d1, 'José Gil'), a); assert.strictEqual(nf(d1, 'Pepe Gil'), a);
  assert.deepStrictEqual(d1.personas[a].alias, [b]); assert.strictEqual(d1.personas[b], undefined);
  assert.deepStrictEqual(N.aliasMapa(d1), { [b]: a });
  assert.deepStrictEqual(N.aplicar(d1, [{ op: 'unir', a, b }]), d1, 'repetir');
  assert.deepStrictEqual(N.aplicar(d1, [{ op: 'unir', a: b, b: a }]), d1, 'unir al revés con el alias tampoco cambia nada');
  assert.strictEqual(N.codigoVigente(d1, Persona.mostrar(b).toLowerCase()), a, 'un código escrito de cualquier manera vale, también el que se unió');
});
ok('unir un no federado con un jugador de la lista: se queda el código del jugador y las formas van a su ficha, con su campeonato y su sitio', () => {
  const d0 = base(), j = cod(d0, 'J0001'), p = nf(d0, 'Pepe Gil');
  for (const [a, b] of [[j, p], [p, j]]) {
    const d1 = N.aplicar(d0, [{ op: 'unir', a, b }]);
    assert.strictEqual(cod(d1, 'J0001'), j); assert.deepStrictEqual(d1.personas[j].alias, [p]);
    const f = d1.jugadores.J0001.formas.find((x) => x.t === 'Pepe Gil');
    assert.deepStrictEqual([f.n, f.a, f.c, f.f, f.w, f.u, f.q], ['Pepe', 'Gil', B.c, B.f, 'torneo-b-2026-11-20', 4, 1]);
    assert(!d1.no_federados.some((x) => x.t === 'Pepe Gil'));
    assert.deepStrictEqual(N.asignaciones(d1, 'torneo-b-2026-11-20', [{ id: 4, nombres: ['Pepe Gil', 'Maty Ruiz'] }]).mapa, { 4: [j, j] });
  }
});
ok('dos jugadores de la lista del ranking no se unen nunca', () => {
  const d0 = base(), d1 = N.aplicar(d0, [{ op: 'unir', a: cod(d0, 'J0001'), b: cod(d0, 'J0002') }]);
  assert.deepStrictEqual(d1, d0);
});
ok('separar: las formas elegidas pasan a una persona nueva con código nuevo; el resto se queda, y el código que se unió se va con ellas', () => {
  const d0 = base(), j = cod(d0, 'J0001'), p = nf(d0, 'Pepe Gil');
  const d1 = N.aplicar(d0, [{ op: 'unir', a: j, b: p }]);
  const d2 = N.aplicar(d1, [{ op: 'separar', cod: j, formas: [{ t: 'Pepe Gil', c: B.c, f: B.f }] }]);
  const n = nf(d2, 'Pepe Gil');
  assert(Persona.esCodigo(n) && n !== j && n !== p, 'código nuevo, distinto del viejo');
  assert.deepStrictEqual(d2.jugadores.J0001.formas.map((x) => x.t).sort(), ['Matilde Ruiz Soler', 'Maty Ruiz']);
  const x = d2.no_federados.find((z) => z.t === 'Pepe Gil');
  assert.deepStrictEqual([x.c, x.f, x.w, x.u, x.q], [B.c, B.f, 'torneo-b-2026-11-20', 4, 1]);
  assert.deepStrictEqual([d2.personas[j].alias, d2.personas[n].alias], [undefined, [p]], 'el código que se unió pasa a la persona nueva (por defecto)');
  assert.strictEqual(N.codigoVigente(d2, p), n, 'y un «Soy yo» guardado con ese código marca a la persona nueva, no a la que conserva el código');
  assert.deepStrictEqual(N.aplicar(d2, [{ op: 'separar', cod: j, formas: [{ t: 'Pepe Gil', c: B.c, f: B.f }] }]), d2, 'repetir no crea otra persona');
  assert.strictEqual(Object.keys(d2.personas).length, Object.keys(d1.personas).length + 1);
});
ok('nombre: cada campeonato y el ranking se corrigen por separado; escribir lo mismo que traía quita la corrección; lo inválido no se guarda', () => {
  const d0 = base(), j = cod(d0, 'J0001');
  const de = { n: 'Maty', a: 'Ruiz' };
  let d = N.aplicar(d0, [{ op: 'nombre', cod: j, en: 'torneo-b-2026-11-20', de, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }]);
  assert.deepStrictEqual(d.personas[j].nom, { t: { 'torneo-b-2026-11-20': { de, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } } } });
  d = N.aplicar(d, [{ op: 'nombre', cod: j, en: 'rk', de: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' }, a: { n: 'Mati', a: 'Ruiz', a2: 'Soler' } }]);
  assert.deepStrictEqual(Object.keys(d.personas[j].nom).sort(), ['rk', 't']);
  assert.deepStrictEqual(N.torneosDe(d, j).map((x) => [x.w, x.corr && x.corr.a.n]), [['torneo-b-2026-11-20', 'Matilde'], ['torneo-a-2026-10-10', null]], 'cada torneo con su corrección; la de otro no le afecta');
  assert.deepStrictEqual(N.correccionDe(d, 'torneo-b-2026-11-20', 4, 2).a, { n: 'Matilde', a: 'Ruiz', a2: 'Soler' }); assert.strictEqual(N.correccionDe(d, 'torneo-a-2026-10-10', 1, 1), null);
  assert.deepStrictEqual(N.aplicar(d, [{ op: 'nombre', cod: j, en: 'torneo-b-2026-11-20', de, a: de }]).personas[j].nom && Object.keys(N.aplicar(d, [{ op: 'nombre', cod: j, en: 'torneo-b-2026-11-20', de, a: de }]).personas[j].nom), ['rk']);
  assert.strictEqual(N.aplicar(d, [{ op: 'nombre', cod: j, en: 'rk', de: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' }, a: null }, { op: 'nombre', cod: j, en: 'torneo-b-2026-11-20', a: null }]).personas[j].nom, undefined);
  for (const mal of [{ n: 'Mat1lde', a: 'Ruiz' }, { n: '', a: 'Ruiz' }, { n: 'Ana', a: 'a@b' }]) assert.deepStrictEqual(N.aplicar(d0, [{ op: 'nombre', cod: j, en: 'rk', de, a: mal }]), d0, JSON.stringify(mal));
  assert.deepStrictEqual(N.aplicar(d0, [{ op: 'nombre', cod: j, en: 'Torneo Mal', de, a: { n: 'Ana', a: 'Sol' } }]), d0);
  assert.deepStrictEqual(N.aplicar(d0, [{ op: 'nombre', cod: 'ZZZZZZZZZ', en: 'rk', de, a: { n: 'Ana', a: 'Sol' } }]), d0);
  assert.deepStrictEqual(N.leer(N.aTexto(d)).datos, d, 'se guarda y se lee igual');
});
ok('nombre: un cambio de solo tildes o mayúsculas también se guarda, se aplica al campeonato publicado y al ranking, y no cambia la versión del archivo', () => {
  const d0 = base(), j = cod(d0, 'J0001'), W = 'torneo-b-2026-11-20';
  const de = { n: 'Matilde', a: 'Ruiz' }, a = { n: 'Matílde', a: 'RUIZ' };
  const d = N.aplicar(d0, [{ op: 'nombre', cod: j, en: W, de, a }, { op: 'nombre', cod: j, en: 'rk', de, a }]);
  assert.deepStrictEqual(d.personas[j].nom, { rk: { de, a }, t: { [W]: { de, a } } });
  assert.strictEqual(d.version, d0.version);
  assert.deepStrictEqual(N.aplicar(d, [{ op: 'nombre', cod: j, en: W, de, a: { n: ' Matilde ', a: 'Ruiz' } }]).personas[j].nom, { rk: { de, a } }, 'lo mismo que traía quita la corrección');
  const json = { participantes: [{ id: 4, j1_nombre: 'Matilde', j1_apellido1: 'Ruiz', j2_nombre: 'Pau', j2_apellido1: 'Vidal', corto: 'Ruiz-Vidal' }] };
  const r = N.conNombresEnJson(json, [{ u: 4, q: 1, de: 'Matilde Ruiz', a }]);
  assert.deepStrictEqual([r.cambio, r.json.participantes[0].j1_nombre, r.json.participantes[0].j1_apellido1], [true, 'Matílde', 'RUIZ']);
  assert.strictEqual(N.conNombresEnJson(r.json, [{ u: 4, q: 1, de: 'Matilde Ruiz', a }]).cambio, false, 'repetirlo no cambia nada');
  const f = N.aplicarARanking({ ranking: [{ puesto: 1, nombre: 'Matilde', apellido1: 'Ruiz', licencia: '46/ 0101' }] }, IX, d).doc.ranking[0];
  assert.deepStrictEqual([f.nombre, f.apellido1], ['Matílde', 'RUIZ']);
});
ok('un nombre corregido en un campeonato sigue reconociendo a la persona al revisar y al calcular los códigos', () => {
  const d0 = base(), j = cod(d0, 'J0001');
  const d = N.aplicar(d0, [{ op: 'nombre', cod: j, en: 'torneo-b-2026-11-20', de: { n: 'Maty', a: 'Ruiz' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }]);
  const slot = (texto) => ({ clave: 'torneo-b-2026-11-20|4|2', w: 'torneo-b-2026-11-20', c: B.c, f: B.f, num: 4, quien: 2, texto });
  for (const t of ['Maty Ruiz', 'Matilde Ruiz Soler']) { const r = N.reconocer([slot(t)], IX, d, LP, {}); assert.strictEqual(r.pendientes.length, 0, t); assert.strictEqual(r.listos[0].cod, 'J0001'); }
  assert.deepStrictEqual(N.asignaciones(d, 'torneo-b-2026-11-20', [{ id: 4, nombres: ['Pepe Gil', 'Matilde Ruiz Soler'] }]).mapa, { 4: [nf(d, 'Pepe Gil'), j] });
  assert.strictEqual(N.asignaciones(d, 'torneo-b-2026-11-20', [{ id: 4, nombres: ['Pepe Gil', 'Maty Ruiz'] }]).sin, 0);
  assert.strictEqual(N.asignaciones(d, 'torneo-b-2026-11-20', [{ id: 4, nombres: ['Pepe Gil', 'Otra Persona'] }]).sin, 1, 'otro nombre que ninguno de los dos: sin código');
});
ok('lic: se guardan las licencias corregidas y se buscan; con números que no valen o vacías no queda nada', () => {
  const d0 = base(), j = cod(d0, 'J0001');
  const d = N.aplicar(d0, [{ op: 'lic', cod: j, actual: 555, anterior: 321 }]);
  assert.deepStrictEqual(d.personas[j].lic, { actual: 555, anterior: 321 });
  assert.deepStrictEqual(N.buscarPersonas(d, IX, '46/ 0555').map((x) => x.cod), [j]);
  assert.deepStrictEqual(N.aplicar(d, [{ op: 'lic', cod: j, actual: null, anterior: null }]).personas[j].lic, undefined);
  assert.deepStrictEqual(N.aplicar(d0, [{ op: 'lic', cod: j, actual: -4, anterior: 'abc' }]), d0);
  assert.deepStrictEqual(N.aplicar(d0, [{ op: 'lic', cod: j, actual: 1.5 }]), d0);
});
ok('buscar por nombre (palabras en cualquier orden, a medias), por licencia o por código, con alias', () => {
  const d0 = base(), j = cod(d0, 'J0001'), p = nf(d0, 'Pepe Gil'), b = nf(d0, 'José Gil');
  const d = N.aplicar(d0, [{ op: 'unir', a: p, b }]);
  const q = (t) => N.buscarPersonas(d, IX, t).map((x) => x.cod);
  assert.deepStrictEqual(q('ruiz mat'), [j]); assert.deepStrictEqual(q('maty'), [j], 'por otra forma suya');
  assert.deepStrictEqual(q('gil').sort(), [p, cod(d, 'J0002')].sort());
  assert.deepStrictEqual(q('46/ 0101'), [j]); assert.deepStrictEqual(q('101'), [j]); assert.deepStrictEqual(q('0102'), [cod(d, 'J0002')]);
  assert.deepStrictEqual(q(Persona.mostrar(j).toLowerCase()), [j]); assert.deepStrictEqual(q(Persona.mostrar(b)), [p], 'el código de la que se unió encuentra a la que quedó');
  assert.deepStrictEqual(q('nadie por aquí'), []); assert.deepStrictEqual(q('   '), []);
  const f = N.buscarPersonas(d, IX, 'matilde')[0];
  assert.deepStrictEqual([f.nombre, f.j.codigo, f.formas.length], ['Matilde Ruiz Soler', 'J0001', 2]);
});
ok('el ranking: la corrección de nombre y las licencias se aplican por código; si el Excel trae otro nombre del que corregiste, se avisa y se publica el del Excel salvo que se elija', () => {
  const d0 = N.aplicar(base(), [{ op: 'persona', j: 'J0001' }]), j = cod(d0, 'J0001');
  const jx = (lic, nom) => ({ ...IX.jugadores[0], lics: [{ lic, desde: 2020, hasta: null }], nombre: nom || 'Matilde' });
  const ix = { jugadores: [jx(101)] };
  const doc = (nombre, ap) => ({ version: '1.4', ranking: [{ puesto: 1, nombre, apellido1: ap, licencia: '46/ 0101', licencia_ant: null, total: 900 }] });
  const d = N.aplicar(d0, [{ op: 'nombre', cod: j, en: 'rk', de: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' }, a: { n: 'Mati', a: 'Ruiz' } }]);              // sin segundo apellido
  let r = N.aplicarARanking(doc('Matilde', 'Ruiz'), ix, d);
  assert.deepStrictEqual([r.doc.ranking[0].nombre, r.doc.ranking[0].apellido1, 'apellido2' in r.doc.ranking[0], r.conflictos.length], ['Mati', 'Ruiz', false, 0]);
  assert.strictEqual(r.doc.ranking[0].codigo, j);
  assert.strictEqual(r.doc.ranking[0].total, 900, 'los puntos no cambian');
  assert.deepStrictEqual(N.aplicarARanking(r.doc, ix, d).doc, r.doc, 'repetir no cambia nada');
  r = N.aplicarARanking(doc('Matilda', 'Ruiz'), ix, d);                                        // el Excel de ahora trae «Matilda»: no es lo que corregiste
  assert.deepStrictEqual([r.doc.ranking[0].nombre, r.conflictos.map((x) => [x.cod, x.excel, x.de.n, x.a.n])], ['Matilda', [[j, 'Matilda Ruiz Soler', 'Matilde', 'Mati']]]);
  assert.strictEqual(N.aplicarARanking(doc('Matilda', 'Ruiz'), ix, d, { [j]: 'corr' }).doc.ranking[0].nombre, 'Mati', 'si el árbitro elige su corrección, se aplica');
  const dl = N.aplicar(d0, [{ op: 'lic', cod: j, actual: 777 }]);
  assert.deepStrictEqual([N.aplicarARanking(doc('Matilde', 'Ruiz'), ix, dl).doc.ranking[0].licencia, N.aplicarARanking(doc('Matilde', 'Ruiz'), ix, d0).doc.ranking[0].licencia], ['46/ 0777', '46/ 0101']);
});

console.log('Versión 2, campos desconocidos y registros con código propio');
ok('al escribir «personas» el archivo sube a la versión 2 (un panel anterior, que solo lee la 1, lo rechaza); se leen la 1 y la 2 y no otras', () => {
  const d = N.aplicar(N.vacio(), [{ op: 'forma', cod: 'J0001', t: 'Matilde Ruiz', n: 'Matilde', a: 'Ruiz', ...A }]);
  const t = N.aTexto(d), j = JSON.parse(t);
  assert.strictEqual(j.version, 2);
  assert.ok(j.personas, 'lleva personas');
  const panelAnterior = (texto) => JSON.parse(texto).version === 1;                              // lo único que mira el panel de antes: «version !== 1» → lo rechaza
  assert.ok(!panelAnterior(t));
  assert.ok(N.leer(t).datos && N.leer(JSON.stringify({ ...j, version: 1 })).datos, 'la 2 y la 1 se leen');
  assert.ok(N.leer(JSON.stringify({ ...j, version: 3 })).error && N.leer(JSON.stringify({ ...j, version: 0 })).error, 'otras no');
  assert.strictEqual(JSON.parse(N.aTexto(N.vacio())).version, 1, 'sin personas no hay nada que proteger');
  assert.strictEqual(N.VERSION, 2);
});
ok('los campos de primer nivel que no conozco se conservan al leer, aplicar y escribir', () => {
  const d = N.aplicar(N.vacio(), [{ op: 'forma', cod: 'J0001', t: 'Matilde Ruiz', n: 'Matilde', a: 'Ruiz', ...A }]);
  const j = { ...JSON.parse(N.aTexto(d)), futuro: { x: [1, 2] }, nota: 'a mano' };
  const l = N.leer(JSON.stringify(j));
  const d2 = N.aplicar(l.datos, [{ op: 'forma', cod: 'J0002', t: 'Pau Vidal', n: 'Pau', a: 'Vidal', ...B }]);
  const fuera = JSON.parse(N.aTexto(d2));
  assert.deepStrictEqual([fuera.futuro, fuera.nota, fuera.version], [{ x: [1, 2] }, 'a mano', 2]);
  assert.deepStrictEqual(Object.keys(fuera).slice(0, 4), ['version', 'jugadores', 'no_federados', 'personas'], 'lo conocido va primero, en el mismo orden');
});
ok('un registro no federado que ya trae su código lo conserva aunque falte su persona (archivo que un panel anterior reescribió sin «personas»)', () => {
  const cod = Persona.nuevo();
  const base = JSON.stringify({ version: 1, jugadores: {}, no_federados: [{ t: 'Pepe Gil', ...A, e: 1, p: cod }, { t: 'pepe  gil', ...B, p: cod }] });
  const d = N.aplicar(N.leer(base).datos, []);
  assert.deepStrictEqual(d.no_federados.map((x) => x.p), [cod, cod], 'los dos registros siguen siendo la misma persona, con el mismo código');
  assert.deepStrictEqual(d.personas[cod], { nf: 1 });
  const d2 = N.aplicar(d, [{ op: 'nofed', t: 'Pepe Gil', ...A }]);
  assert.strictEqual(d2.no_federados.find((x) => x.c === A.c).p, cod, 'volver a anotarlo tampoco le cambia el código');
  assert.deepStrictEqual(Object.keys(d2.personas), [cod]);
  const otro = Persona.nuevo();                                                                 // un código que es alias de otra persona no se reutiliza
  const raro = N.leer(JSON.stringify({ version: 2, jugadores: {}, no_federados: [{ t: 'Rosa Gil', ...A, p: otro }], personas: { [cod]: { nf: 1, alias: [otro] } } })).datos;
  assert.notStrictEqual(N.aplicar(raro, []).no_federados[0].p, otro);
});

console.log('Separar y los códigos que se unieron');
const unidos = () => {
  let d = N.aplicar(N.vacio(), [{ op: 'nofed', t: 'Pepe Gil', ...A }, { op: 'nofed', t: 'Pepe Gill', ...B }, { op: 'nofed', t: 'Pepa Gil', ...Cc }]);
  const [x, y, z] = d.no_federados.map((f) => f.p);
  d = N.aplicar(d, [{ op: 'unir', a: x, b: y }, { op: 'unir', a: x, b: z }]);
  return { d, x, y, z };
};
ok('separar: el código que se unió se va con la persona nueva (por defecto el último), no se queda en la que conserva el código; el «Soy yo» antiguo sigue a su dueño', () => {
  const { d, x, y, z } = unidos();
  assert.deepStrictEqual(d.personas[x].alias, [y, z], 'el que se unió último va al final');
  const s = N.aplicar(d, [{ op: 'separar', cod: x, formas: [{ t: 'Pepa Gil', c: Cc.c, f: Cc.f }] }]);
  const n = Object.keys(s.personas).find((c) => c !== x);
  assert.deepStrictEqual([s.personas[n].alias, s.personas[x].alias], [[z], [y]]);
  assert.deepStrictEqual([N.codigoVigente(s, z), N.codigoVigente(s, y)], [n, x]);
  assert.deepStrictEqual(N.aliasMapa(s), { [y]: x, [z]: n });
  assert.ok(N.leer(N.aTexto(s)).datos, 'el archivo resultante vale (ningún código repetido)');
});
ok('separar: el árbitro puede elegir qué códigos se lleva la persona nueva (ninguno, uno o varios); lo que no es de esa persona se ignora', () => {
  const { d, x, y, z } = unidos(), forma = [{ t: 'Pepe Gill', c: B.c, f: B.f }];
  const con = (alias) => { const s = N.aplicar(d, [{ op: 'separar', cod: x, formas: forma, alias }]); const n = Object.keys(s.personas).find((c) => c !== x); return { s, n }; };
  let r = con([]);
  assert.deepStrictEqual([r.s.personas[r.n].alias, r.s.personas[x].alias], [undefined, [y, z]], 'ninguno: todos se quedan');
  r = con([y, z]);
  assert.deepStrictEqual([r.s.personas[r.n].alias, r.s.personas[x].alias], [[y, z], undefined]);
  r = con([y, Persona.nuevo(), x]);
  assert.deepStrictEqual([r.s.personas[r.n].alias, r.s.personas[x].alias], [[y], [z]], 'un código ajeno o el propio no se mueven');
  assert.ok(N.leer(N.aTexto(r.s)).datos);
  const sin = N.aplicar(N.aplicar(N.vacio(), [{ op: 'nofed', t: 'Ana Gil', ...A }, { op: 'nofed', t: 'Eva Gil', ...B }]), []);
  const e = Object.keys(sin.personas)[0];
  assert.doesNotThrow(() => N.aplicar(sin, [{ op: 'separar', cod: e, formas: [{ t: 'Ana Gil', c: A.c, f: A.f }] }]), 'sin alias no hay nada que mover');
});

console.log('Ids de campeonato con nombre de propiedad');
ok('un campeonato que se llama «constructor» no rompe nada: correcciones, torneosDe, correccionDe, asignaciones y unir', () => {
  for (const W of ['constructor']) {
    let d = N.aplicar(N.vacio(), [
      { op: 'forma', cod: 'J0001', t: 'Matilde Ruiz', n: 'Matilde', a: 'Ruiz', ...A, w: 'otro-torneo-2026-10-10', u: 1, q: 1 },
      { op: 'forma', cod: 'J0001', t: 'Maty Ruiz', n: 'Maty', a: 'Ruiz', ...B, w: W, u: 2, q: 1 }]);
    const j = N.codigoDeJ(d, 'J0001');
    d = N.aplicar(d, [{ op: 'nombre', cod: j, en: 'otro-torneo-2026-10-10', de: { n: 'Matilde', a: 'Ruiz' }, a: { n: 'Mati', a: 'Ruiz' } }]);              // «nom.t» existe, con otro campeonato
    assert.strictEqual(N.torneosDe(d, j).find((x) => x.w === W).corr, null, `torneosDe ${W}`);
    assert.strictEqual(N.correccionDe(d, W, 2, 1), null, `correccionDe ${W}`);
    assert.deepStrictEqual(N.asignaciones(d, W, [{ id: 2, nombres: ['Maty Ruiz', ''] }]).mapa, { 2: [j, null] }, `asignaciones ${W}`);
    const d2 = N.aplicar(d, [{ op: 'nombre', cod: j, en: W, de: { n: 'Maty', a: 'Ruiz' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }]);
    assert.deepStrictEqual(N.correccionDe(d2, W, 2, 1).a, { n: 'Matilde', a: 'Ruiz', a2: 'Soler' });
    assert.deepStrictEqual(N.asignaciones(d2, W, [{ id: 2, nombres: ['Matilde Ruiz Soler', ''] }]).mapa, { 2: [j, null] });
    assert.deepStrictEqual(N.leer(N.aTexto(d2)).datos, d2);
    // unir con otra persona que también tiene corrección en ese campeonato: no se pierde ni se confunde
    const e = N.aplicar(d2, [{ op: 'nofed', t: 'Pepe Gil', ...Cc, w: 'otro-torneo-2026-12-05', u: 3, q: 1 }]);
    const pepe = e.no_federados.find((x) => x.t === 'Pepe Gil').p;
    const f = N.aplicar(e, [{ op: 'nombre', cod: pepe, en: 'otro-torneo-2026-12-05', de: { n: 'Pepe', a: 'Gil' }, a: { n: 'José', a: 'Gil' } }, { op: 'unir', a: j, b: pepe }]);
    assert.strictEqual(N.torneosDe(f, j).find((x) => x.w === W).corr.a.n, 'Matilde');
    assert.strictEqual(N.torneosDe(f, j).find((x) => x.w === 'otro-torneo-2026-12-05').corr.a.n, 'José');
    const g = N.aplicar(d2, [{ op: 'nombre', cod: j, en: W, de: { n: 'Maty', a: 'Ruiz' }, a: null }]);
    assert.strictEqual(N.correccionDe(g, W, 2, 1), null, 'quitar la corrección');
  }
});

console.log('Dos no federados con el mismo nombre');
const pepes = (ops = []) => N.aplicar(N.vacio(), [{ op: 'nofed', t: 'Pepe Gil', ...A }, { op: 'nofed', t: 'pepe  GIL', ...B }, ...ops]);
ok('el mismo nombre sin licencia en dos campeonatos NO se une solo: son dos personas, con dos códigos, hasta que el árbitro conteste', () => {
  const d = pepes();
  const [x, y] = d.no_federados.map((f) => f.p);
  assert.ok(Persona.esCodigo(x) && Persona.esCodigo(y) && x !== y);
  assert.deepStrictEqual(Object.keys(d.personas).sort(), [x, y].sort());
  const otra = N.aplicar(d, [{ op: 'nofed', t: 'Pepe Gil', ...A }]);
  assert.strictEqual(otra.no_federados.find((f) => f.c === A.c).p, x);
  const dudas = N.dudasNoFederados(d);
  assert.strictEqual(dudas.length, 1);
  assert.deepStrictEqual([dudas[0].k, dudas[0].personas.map((p) => p.campeonatos.map((c) => c.c))], ['pepe gil', [[A.c], [B.c]]], 'dice en qué campeonato se vio cada una');
  assert.deepStrictEqual(N.dudasNoFederados(N.aplicar(N.vacio(), [{ op: 'nofed', t: 'Ana Gil', ...A }, { op: 'nofed', t: 'Eva Gil', ...B }])), [], 'nombres distintos no se preguntan');
});
ok('«es la misma persona»: se unen (un solo código, el otro pasa a alias) y no se vuelve a preguntar, ni al repetir ni al volver a subir el campeonato', () => {
  const d0 = pepes(), [x, y] = d0.no_federados.map((f) => f.p);
  const d = N.aplicar(d0, [{ op: 'mismo', t: 'Pepe Gil', si: true }]);
  assert.deepStrictEqual([d.no_federados.map((f) => f.p), d.personas[x].alias], [[x, x], [y]]);
  assert.deepStrictEqual(N.dudasNoFederados(d), []);
  const otra = N.aplicar(d, [{ op: 'nofed', t: 'Pepe Gil', ...B }, { op: 'mismo', t: 'Pepe Gil', si: true }]);
  assert.deepStrictEqual(otra.no_federados.map((f) => f.p), [x, x], 'subir otra vez el campeonato B conserva el código');
  assert.deepStrictEqual(N.dudasNoFederados(otra), []);
  assert.strictEqual(N.aTexto(N.aplicar(otra, [])), N.aTexto(otra));
});
ok('«son personas distintas»: queda anotado, cada una conserva su código y no se vuelve a preguntar; un campeonato nuevo con ese nombre pregunta solo por la persona nueva', () => {
  const d0 = pepes(), [x, y] = d0.no_federados.map((f) => f.p);
  const d = N.aplicar(d0, [{ op: 'mismo', t: 'Pepe Gil', si: false }]);
  assert.deepStrictEqual(d.no_federados.map((f) => f.p), [x, y]);
  assert.deepStrictEqual(N.dudasNoFederados(d), []);
  assert.ok(N.leer(N.aTexto(d)).datos, 'el archivo vale');
  const re = N.aplicar(d, [{ op: 'nofed', t: 'Pepe Gil', ...A }, { op: 'nofed', t: 'Pepe Gil', ...B }]);
  assert.deepStrictEqual(N.dudasNoFederados(re), [], 'lo contestado no se vuelve a preguntar');
  const c3 = N.aplicar(d, [{ op: 'nofed', t: 'Pepe Gil', ...Cc }]);
  const dudas = N.dudasNoFederados(c3);
  assert.strictEqual(dudas.length, 1);
  assert.deepStrictEqual(dudas[0].personas.map((p) => p.campeonatos.map((c) => c.c)), [[A.c], [B.c], [Cc.c]]);
  const z = c3.no_federados.find((f) => f.c === Cc.c).p;
  const si = N.aplicar(c3, [{ op: 'mismo', t: 'Pepe Gil', si: true }]);
  assert.strictEqual(new Set(si.no_federados.map((f) => f.p)).size, 1, 'si luego dice que sí, se unen los tres');
  assert.deepStrictEqual([...si.personas[x].alias].sort(), [y, z].sort());
  assert.strictEqual(si.personas[x].distinta, undefined, 'y ya no queda el «distintas» de antes');
  assert.ok(N.leer(N.aTexto(si)).datos);
});
ok('unir a mano dos que se habían dicho distintas las deja unidas y sin la marca; lo que apuntaba a un código que pasa a alias apunta al que queda', () => {
  let d = N.aplicar(N.vacio(), [{ op: 'nofed', t: 'Pepe Gil', ...A }, { op: 'nofed', t: 'Pepe Gil', ...B }, { op: 'nofed', t: 'Rosa Gil', ...A }]);
  d = N.aplicar(d, [{ op: 'mismo', t: 'Pepe Gil', si: false }]);
  const [x, y] = d.no_federados.filter((f) => f.t === 'Pepe Gil').map((f) => f.p), r = d.no_federados.find((f) => f.t === 'Rosa Gil').p;
  assert.deepStrictEqual(d.personas[x].distinta, [y]);
  assert.strictEqual(N.aplicar(d, [{ op: 'unir', a: x, b: y }]).personas[x].distinta, undefined);
  const f = N.aplicar(d, [{ op: 'unir', a: r, b: y }]);
  assert.deepStrictEqual(f.personas[x].distinta, [r], 'y pasó a alias de r: «distinta de y» ahora es «distinta de r»');
  assert.ok(N.leer(N.aTexto(f)).datos);
  assert.ok(N.leer(JSON.stringify({ version: 2, jugadores: {}, no_federados: [], personas: { [x]: { nf: 1, distinta: ['no'] } } })).error, 'una marca que no es un código no vale');
});

console.log(`\n${hechos} bien, ${fallos} mal.`);
process.exit(fallos ? 1 : 0);
