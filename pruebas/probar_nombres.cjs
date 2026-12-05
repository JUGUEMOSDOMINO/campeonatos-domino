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
  for (const t of ['', 'no es json', '[]', '{"version":2,"jugadores":{},"no_federados":[]}', '{"version":1,"jugadores":[],"no_federados":[]}',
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

console.log(`\n${hechos} bien, ${fallos} mal.`);
process.exit(fallos ? 1 : 0);
