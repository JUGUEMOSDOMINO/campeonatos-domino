// Prueba del contrato: crea un .xlsx con la hoja WEB a partir de los JSON de pruebas/datos (los de datos/_prueba, en claro),
// lo lee con SheetJS como hará publicar.html y comprueba que sale el mismo JSON.
// Uso: node pruebas/probar_contrato.cjs
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const XLSX = require('../assets/xlsx.mini.min.js');
const C = require('../assets/contrato.js');
const P = require('../assets/partidas.js');

const raiz = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tumesa-'));
const ids = ['sp-ejemplo', 'parejas-ejemplo-2026-11-14', 'individual-ejemplo-2026-11-14', 'sp-ejemplo-anterior'];
let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 6).join('\n       ')); } };

function hoja(id) {
  const xl = path.join(tmp, id + '.xlsx');
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx.py'), path.join(__dirname, 'datos', id, 'actual.json'), xl]);
  const wb = XLSX.read(fs.readFileSync(xl), { type: 'buffer', sheets: 'WEB' });
  return { wb, ws: wb.Sheets.WEB, xl };
}
const sinJornadas = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.jornadas; delete c.publicado; return c; };

console.log('Lectura y construcción (ida y vuelta con los JSON de prueba)');
for (const id of ids) {
  const { wb, ws } = hoja(id);
  ok(`${id}: solo se lee la hoja WEB`, () => assert.deepStrictEqual(Object.keys(wb.Sheets), ['WEB']));
  const r = C.leer(ws);
  const esperado = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', id, 'actual.json'), 'utf8'));
  ok(`${id}: JSON idéntico al de referencia`, () => assert.deepStrictEqual(sinJornadas(C.construir(r, 'x')), sinJornadas(esperado)));
  ok(`${id}: orden de claves y texto idénticos`, () => {
    const a = C.aTexto(C.construir(r, esperado.publicado));
    const { jornadas, ...resto } = esperado; // actual.json trae 'jornadas'; el de jornada_NN.json no
    assert.strictEqual(a, C.aTexto(resto));
  });
  ok(`${id}: sin bloqueos`, () => {
    const v = C.validar(r, C.construir(r, 'x'), { indice: null, actual: null });
    const bl = v.filter((x) => x.gravedad === 'bloquea');
    assert.deepStrictEqual(bl, []);
  });
  ok(`${id}: ni teléfonos ni licencias en el JSON`, () => {
    const s = C.aTexto(C.construir(r, 'x'));
    for (const malo of ['LIC-', '6' + '12' + '345' + '678', '6' + '98 11' + ' 22 33', 'Soriano ']) assert(!s.includes(malo), malo);
  });
}

console.log('Validaciones');
function con(id, cambiar, pub) {
  const { ws } = hoja(id);
  cambiar(ws);
  const r = C.leer(ws);
  return C.validar(r, C.construir(r, 'x'), pub || {});
}
const cod = (v, c) => v.filter((x) => x.cod === c).map((x) => x.gravedad);
const poner = (ws, ref, val, t) => { ws[ref] = { t: t || (typeof val === 'number' ? 'n' : 's'), v: val }; };
const SP = 'sp-ejemplo';
const celda = (clave) => 'B' + (4 + C.CLAVES_META.indexOf(clave));
ok('V02 versión distinta', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'A1', '2.0')), 'V02'), ['bloquea']));
ok('V02 versión como número', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'A1', 1)), 'V02'), ['bloquea']));
ok('V02b versión menor mayor', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'A1', '1.3')), 'V02b'), ['avisa']));
ok('V03 cabecera cambiada', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'Q3', 'idd')), 'V03'), ['bloquea']));
ok('V04 id no válido', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('id'), 'Sp Ejemplo')), 'V04'), ['bloquea']));
ok('V04 id usado por otro tipo', () => assert.deepStrictEqual(cod(con(SP, () => {}, { indice: { torneos: [{ id: 'sp-ejemplo', tipo: 'parejas', nombre: 'X' }] } }), 'V04'), ['bloquea']));
ok('V04b mismo id otro nombre', () => assert.deepStrictEqual(cod(con(SP, () => {}, { indice: { torneos: [{ id: 'sp-ejemplo', tipo: 'sp', nombre: 'OTRO' }] } }), 'V04b'), ['confirma']));
// V20: los nombres de archivo y carpeta de la web no delatan a nadie (el id va en la ruta datos/<id>/ y no se cifra)
ok('V20 id con un apellido de un participante', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('id'), 'final-escriva-2026')), 'V20'), ['bloquea']));
ok('V20 id con nombre y apellido', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('id'), 'pareja-pons-mas')), 'V20'), ['bloquea']));
ok('V20 un id normal no salta', () => assert.deepStrictEqual(cod(con(SP, () => {}), 'V20'), []));
ok('V20 una sílaba suelta no salta (mas en «master»)', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('id'), 'master-2026')), 'V20'), []));
ok('V05 celda con error', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'Z9', '#N/A', 'e')), 'V05'), ['bloquea']));
ok('V05 ¿LICENCIA?', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'G5', '¿LICENCIA?')), 'V05'), ['bloquea']));
ok('V19 texto de más de 300 caracteres', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('lugar'), 'x'.repeat(301))), 'V19'), ['bloquea']));
ok('V06 teléfono en la zona', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'J5', '6' + '12 345' + ' 678')), 'V06'), ['bloquea']));
ok('V06 cifra en un nombre', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'E5', 'Nuria2')), 'V06'), ['bloquea']));
ok('V06 teléfono en el lugar', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('lugar'), 'Llamar al ' + '6' + '12' + '345' + '678')), 'V06'), ['bloquea']));
ok('V06 número con decimales', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'W4', 1450.5)), 'V06'), ['bloquea']));
ok('V06 número de 6 cifras', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'W4', 123456)), 'V06'), ['bloquea']));
ok('V07 pareja que no sale en mesas', () => assert.deepStrictEqual(cod(con(SP, (w) => { delete w['AH4']; }), 'V07'), ['bloquea']));
ok('V07 mesa repetida', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'AD5', 1)), 'V07'), ['bloquea']));
ok('V07 puesto salteado', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'P6', 9)), 'V07'), ['bloquea']));
ok('V07 n_participantes', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('n_participantes'), 7)), 'V07'), ['bloquea']));
ok('V07 grupo B sin hay_b', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'K5', 'B')), 'V07'), ['bloquea']));
ok('V07b mesa individual con 1+1', () => assert.deepStrictEqual(cod(con('individual-ejemplo-2026-11-14', (w) => { delete w['AG4']; }), 'V07b'), ['bloquea']));
ok('V07b individual: mesa con ausencia y un asiento vacío (2+1) vale', () => assert.deepStrictEqual(cod(con('individual-ejemplo-2026-11-14', (w) => { poner(w, 'AJ5', 'ausencia'); delete w['AI5']; }), 'V07b'), []));
ok('V07b individual: jugada con un asiento vacío bloquea', () => assert.deepStrictEqual(cod(con('individual-ejemplo-2026-11-14', (w) => { poner(w, 'AJ4', 'jugada'); delete w['AI4']; }), 'V07b'), ['bloquea']));
ok('V07b parejas: no_cuenta 1+0 (retirada que descansaba) vale', () => assert.deepStrictEqual(cod(con('parejas-ejemplo-2026-11-14', (w) => { poner(w, 'AJ5', 'no_cuenta'); delete w['AH5']; }), 'V07b'), []));
ok('V08 dt no cuadra', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, 'Y4', 999)), 'V08'), ['bloquea']));
ok('V08 mesa jugada sin tantos', () => assert.deepStrictEqual(cod(con(SP, (w) => { delete w['AN5']; }), 'V08'), ['bloquea']));
ok('V08b resultado raro', () => assert.deepStrictEqual(cod(con(SP, (w) => { poner(w, 'AL5', 3); poner(w, 'AM5', 0); }), 'V08b'), ['avisa']));
ok('V09 jornada anterior a la publicada', () => assert.deepStrictEqual(cod(con(SP, () => {}, { actual: { torneo: { id: 'sp-ejemplo' }, jornada: { numero: 5 }, jornadas: [] } }), 'V09'), ['confirma']));
ok('V10 saltos de jornada', () => assert.deepStrictEqual(cod(con(SP, () => {}, { actual: { torneo: { id: 'sp-ejemplo' }, jornada: { numero: 1 }, jornadas: [{ numero: 1, completa: true }] } }), 'V10'), ['avisa']));
ok('V11 jornada anterior sin completar', () => assert.deepStrictEqual(cod(con(SP, () => {}, { actual: { torneo: { id: 'sp-ejemplo' }, jornada: { numero: 2 }, jornadas: [{ numero: 2, completa: false }] } }), 'V11'), ['avisa']));
ok('V12 menos resultados que lo publicado', () => assert.deepStrictEqual(cod(con(SP, () => {}, { existente: { jornada: { mesas_pendientes: 0 } } }), 'V12'), ['confirma']));
ok('V13 errores en la hoja', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('errores'), 2)), 'V13'), ['confirma']));
ok('V14 sin sortear', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('sin_sortear'), 1)), 'V14'), ['confirma']));
ok('V16 normativa sin https', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('normativa_url'), 'http://x.es/n.pdf')), 'V16'), ['bloquea']));
ok('V17 fecha mala en parejas', () => assert.deepStrictEqual(cod(con('parejas-ejemplo-2026-11-14', (w) => poner(w, celda('fecha'), '2026-02-30')), 'V17'), ['bloquea']));
ok('V18 jornada mayor que n_jornadas', () => assert.deepStrictEqual(cod(con(SP, (w) => poner(w, celda('jornada'), 15)), 'V18'), ['bloquea']));

console.log('Licencias (contrato 1.2): j1_licencia y j2_licencia, solo con datos inventados (90001 a 99999)');
const PAR = 'parejas-ejemplo-2026-11-14';
// BF y BG con sus cabeceras en la fila 3; las licencias de la primera fila de participantes (BE queda libre)
const con12 = (ws, l1, l2, ver) => {
  poner(ws, 'A1', ver || '1.2'); poner(ws, 'BF3', 'j1_licencia'); poner(ws, 'BG3', 'j2_licencia');
  if (l1 !== undefined) poner(ws, 'BF4', l1); if (l2 !== undefined) poner(ws, 'BG4', l2);
  return ws;
};
const lic = (l1, l2, ver, id) => { const { ws } = hoja(id || PAR); con12(ws, l1, l2, ver); const r = C.leer(ws); const j = C.construir(r, 'x'); return { r, j, v: C.validar(r, j, {}), p: j.participantes.find((x) => x.id === 1) }; };
ok('la versión del contrato de datos es 1.2', () => assert.deepStrictEqual(C.VERSION, { mayor: 1, menor: 2 }));
ok('1.2: lee las dos formas tal cual vengan, sin convertir una en otra (número y NN/NNNN)', () => {
  const a = lic(90001, '99/9001'); assert.deepStrictEqual([a.p.j1_licencia, a.p.j2_licencia], [90001, '99/9001']);
  const b = lic('99/9002', 99999); assert.deepStrictEqual([b.p.j1_licencia, b.p.j2_licencia], ['99/9002', 99999]);
  assert.deepStrictEqual(a.v.filter((x) => x.gravedad === 'bloquea' || x.cod === 'V02b'), []);
  assert.strictEqual(a.j.version, '1.2');
});
ok('1.2: sin licencia en la celda sale null; los demás participantes también, con las dos claves', () => {
  const a = lic(90001, undefined);
  assert.deepStrictEqual([a.p.j1_licencia, a.p.j2_licencia], [90001, null]);
  for (const x of a.j.participantes.filter((q) => q.id !== 1)) assert.deepStrictEqual([x.j1_licencia, x.j2_licencia], [null, null]);
});
ok('1.2 sin las columnas: las dos claves salen null', () => {
  const { ws } = hoja(PAR); poner(ws, 'A1', '1.2'); const j = C.construir(C.leer(ws), 'x');
  for (const x of j.participantes) assert.deepStrictEqual([x.j1_licencia, x.j2_licencia], [null, null]);
});
ok('1.0 y 1.1: aunque las columnas estén, no se leen y el JSON no trae las claves (equivale a null)', () => {
  for (const ver of ['1.0', '1.1']) {
    const a = lic(90001, '99/9001', ver);
    assert.ok(a.j.participantes.every((x) => !('j1_licencia' in x) && !('j2_licencia' in x)), ver);
    assert.deepStrictEqual(a.v.filter((x) => x.gravedad === 'bloquea'), [], ver);
  }
});
ok('1.2 se acepta sin aviso de versión; 1.3 avisa (V02b) y 2.0 bloquea (V02)', () => {
  assert.deepStrictEqual(lic(90001, null).v.filter((x) => x.cod === 'V02b' || x.cod === 'V02'), []);
  assert.deepStrictEqual(lic(90001, null, '1.3').v.filter((x) => x.cod === 'V02b').map((x) => x.gravedad), ['avisa']);
  assert.deepStrictEqual(lic(90001, null, '2.0').v.filter((x) => x.cod === 'V02').map((x) => x.gravedad), ['bloquea']);
});
ok('V21 valen: 1, 999999, 90001, «99/9001»', () => { for (const l of [1, 999999, 90001, '99/9001', '12/3456']) assert.deepStrictEqual(lic(l, null).v.filter((x) => x.cod === 'V21'), [], String(l)); });
ok('V21 bloquea cualquier otra forma (cifras de más o de menos, espacios, decimales, texto, arroba, teléfono, booleano)', () => {
  const tel = '6' + '12' + '345' + '678';
  for (const l of [0, -5, 1000000, 90001.5, '99 / 9001', '99/ 9001', '9/9001', '99/900', '99/90011', '9900/9001', 'LIC-9001', 'a@b.es', tel, 612345678, '90001 ']) {
    // '90001 ' lo recorta la lectura (valor()) y vale: se prueba aparte
    if (l === '90001 ') continue;
    assert.deepStrictEqual(lic(l, null).v.filter((x) => x.cod === 'V21').map((x) => x.gravedad), ['bloquea'], JSON.stringify(l));
  }
  const { ws } = hoja(PAR); con12(ws); ws.BG5 = { t: 'b', v: true };
  const r = C.leer(ws); assert.deepStrictEqual(C.validar(r, C.construir(r, 'x'), {}).filter((x) => x.cod === 'V21').map((x) => x.gravedad), ['bloquea']);
});
ok('V21 dice la celda (BF4) y no repite el número de licencia', () => {
  const m = lic('mala', null).v.find((x) => x.cod === 'V21'); assert.ok(m.msg.includes('BF4') && !m.msg.includes('mala'), m.msg);
});
ok('V21b avisa si dos participantes comparten licencia (sin bloquear)', () => {
  const { ws } = hoja(PAR); con12(ws, 90001, 90002); poner(ws, 'BF5', '90001');
  const r = C.leer(ws), v = C.validar(r, C.construir(r, 'x'), {});
  assert.deepStrictEqual(v.filter((x) => x.cod === 'V21b').map((x) => x.gravedad), ['avisa']);
  assert.deepStrictEqual(v.filter((x) => x.gravedad === 'bloquea'), []);
  assert.deepStrictEqual(lic(90001, 90002).v.filter((x) => x.cod === 'V21b'), []);
});
ok('V20 ampliada: el id del torneo no puede llevar una licencia (ni la parte de 4 cifras de NN/NNNN)', () => {
  const idc = (ws, id) => poner(ws, celda('id'), id);
  for (const [l, id] of [[90001, 'torneo-90001-2026'], ['99/9001', 'torneo-9001-2026'], ['99/9001', 'torneo-99-9001-2026'], [93456, 'torneo-93456']]) {
    const { ws } = hoja(PAR); con12(ws, l, null); idc(ws, id); const r = C.leer(ws);
    assert.deepStrictEqual(C.validar(r, C.construir(r, 'x'), {}).filter((x) => x.cod === 'V20').map((x) => x.gravedad), ['bloquea'], id);
  }
  const { ws } = hoja(PAR); con12(ws, 90001, '99/9001'); const r = C.leer(ws);
  assert.deepStrictEqual(C.validar(r, C.construir(r, 'x'), {}).filter((x) => x.cod === 'V20'), []);
  // el mensaje de una licencia es propio: dice que el id no puede llevarla y no repite el número; el de nombres sigue como estaba
  for (const [l, id] of [[90001, 'torneo-90001-2026'], ['99/9001', 'torneo-9001-2026'], ['99/9001', 'torneo-99-9001-2026']]) {
    const w = hoja(PAR).ws; con12(w, l, null); idc(w, id); const rr = C.leer(w);
    const m = C.validar(rr, C.construir(rr, 'x'), {}).find((x) => x.cod === 'V20').msg;
    assert.ok(/no puede llevar una licencia/.test(m) && !/90001|9001/.test(m) && !m.includes(id), m);
  }
  { const w = hoja(PAR).ws; con12(w, 90001, null); idc(w, 'final-orts-2026'); const rr = C.leer(w); const m = C.validar(rr, C.construir(rr, 'x'), {}).find((x) => x.cod === 'V20').msg;
    assert.ok(/nombre o el apellido de un participante/.test(m) && !/licencia/.test(m), m); }
});
ok('el índice y el nombre de las rutas no llevan licencias; el JSON del campeonato sí (irá cifrado)', () => {
  const { j } = lic(90001, '99/9001');
  const ind = C.aTexto(C.indiceNuevo(null, j));
  assert.ok(!/90001|9001|licencia/i.test(ind), ind);
  const act = C.aTexto(C.conJornadas(j, C.jornadasNuevas(j, null)));
  assert.ok(act.includes('"j1_licencia": 90001') && act.includes('"j2_licencia": "99/9001"'));
  assert.deepStrictEqual(C.jornadasNuevas(j, null).map((x) => Object.keys(x)), [['numero', 'completa', 'publicado']]);
  assert.ok(!/licen/i.test(String(j.torneo.id)));
});

console.log('Archivos a escribir');
ok('actual.json lleva "jornadas" tras "jornada" y fusiona con lo publicado', () => {
  const { ws } = hoja(SP);
  const j = C.construir(C.leer(ws), '2026-11-14T18:30:00Z');
  const prev = { torneo: { id: 'sp-ejemplo' }, jornadas: [{ numero: 1, completa: true, publicado: 'a' }, { numero: 3, completa: false, publicado: 'viejo' }] };
  const l = C.jornadasNuevas(j, prev);
  assert.deepStrictEqual(l, [{ numero: 1, completa: true, publicado: 'a' }, { numero: 3, completa: false, publicado: '2026-11-14T18:30:00Z' }]);
  const a = C.conJornadas(j, l);
  const k = Object.keys(a);
  assert.strictEqual(k[k.indexOf('jornada') + 1], 'jornadas');
});
ok('indice.json: añade, reemplaza y ordena por fecha', () => {
  const j = C.construir(C.leer(hoja(SP).ws), '2026-11-14T18:30:00Z');
  const ind = { version: '1.0', publicado: 'a', torneos: [{ id: 'otro', fecha: '2027-01-01' }, { id: 'sp-ejemplo', fecha: '2020-01-01' }, { id: 'viejo', fecha: '2019-01-01' }] };
  const n = C.indiceNuevo(ind, j);
  assert.deepStrictEqual(n.torneos.map((x) => x.id), ['otro', 'sp-ejemplo', 'viejo']);
  assert.strictEqual(n.torneos[1].fecha, '2026-10-13');
  assert.strictEqual(n.torneos[1].ganador, null);
});
ok('indice.json: un torneo que ya estaba conserva su sitio (el orden de portada lo decide la mesa)', () => {
  const j = C.construir(C.leer(hoja(SP).ws), '2026-11-14T18:30:00Z');
  const ind = { version: '1.0', publicado: 'a', torneos: [{ id: 'viejo', fecha: '2019-01-01' }, { id: 'sp-ejemplo', fecha: '2020-01-01' }, { id: 'otro', fecha: '2027-01-01' }] };
  assert.deepStrictEqual(C.indiceNuevo(ind, j).torneos.map((x) => x.id), ['viejo', 'sp-ejemplo', 'otro']);
});
ok('indice.json: un torneo nuevo entra por fecha, el más reciente primero', () => {
  const j = C.construir(C.leer(hoja(SP).ws), '2026-11-14T18:30:00Z');
  const ind = { version: '1.0', publicado: 'a', torneos: [{ id: 'otro', fecha: '2027-01-01' }, { id: 'viejo', fecha: '2019-01-01' }] };
  assert.deepStrictEqual(C.indiceNuevo(ind, j).torneos.map((x) => x.id), ['otro', 'sp-ejemplo', 'viejo']);
});

console.log('Índice: quitar, añadir y editar entradas (mesa de control)');
const T = (id, estado, fecha) => ({ id, nombre: 'N ' + id, tipo: 'sp', temporada: '2026-27', fecha: fecha || '2026-01-01', estado, jornada_actual: 1, n_jornadas: 2, n_participantes: 4, ganador: null });
const IND = { version: '1.0', publicado: 'a', torneos: [T('aaa', 'en_juego'), T('bbb', 'terminado'), T('ccc', 'en_juego'), T('ddd', 'en_juego')] };
const idsDe = (i) => i.torneos.map((x) => x.id);
ok('indiceSin quita una entrada y deja el resto como estaba', () => {
  const n = C.indiceSin(IND, 'ccc', 'p');
  assert.deepStrictEqual(idsDe(n), ['aaa', 'bbb', 'ddd']);
  assert.strictEqual(n.publicado, 'p'); assert.strictEqual(n.version, '1.0');
  assert.deepStrictEqual(idsDe(IND), ['aaa', 'bbb', 'ccc', 'ddd']); // no toca el original
  assert.deepStrictEqual(idsDe(C.indiceSin(null, 'x', 'p')), []);
});
ok('indiceCon añade por fecha y, si ya estaba, la reemplaza en su sitio', () => {
  assert.deepStrictEqual(idsDe(C.indiceCon(IND, T('nueva', 'en_juego', '2027-01-01'), 'p')), ['nueva', 'aaa', 'bbb', 'ccc', 'ddd']);
  const n = C.indiceCon(IND, { ...T('ccc', 'terminado'), nombre: 'otro' }, 'p');
  assert.deepStrictEqual(idsDe(n), ['aaa', 'bbb', 'ccc', 'ddd']); assert.strictEqual(n.torneos[2].nombre, 'otro');
  assert.deepStrictEqual(idsDe(C.indiceCon(null, T('x', 'en_juego'), 'p')), ['x']);
});
ok('posicionEnGrupo cuenta solo los de su mismo estado', () => {
  assert.strictEqual(C.posicionEnGrupo(IND, 'ccc'), 2);
  assert.strictEqual(C.posicionEnGrupo(IND, 'bbb'), 1);
  assert.strictEqual(C.posicionEnGrupo(IND, 'zzz'), 0);
});
ok('indiceEditado cambia nombre, temporada y estado y coloca la entrada en su grupo', () => {
  const n = C.indiceEditado(IND, 'ddd', { nombre: 'Nuevo', temporada: null, estado: 'en_juego', orden: 1 }, 'p');
  assert.deepStrictEqual(idsDe(n), ['ddd', 'aaa', 'bbb', 'ccc']);
  assert.strictEqual(n.torneos[0].nombre, 'Nuevo'); assert.strictEqual(n.torneos[0].temporada, null);
  assert.deepStrictEqual(idsDe(C.indiceEditado(IND, 'aaa', { nombre: 'N aaa', temporada: '2026-27', estado: 'en_juego', orden: 3 }, 'p')), ['bbb', 'ccc', 'ddd', 'aaa']);
  assert.deepStrictEqual(idsDe(C.indiceEditado(IND, 'aaa', { nombre: 'N aaa', temporada: '2026-27', estado: 'en_juego', orden: 99 }, 'p')), ['bbb', 'ccc', 'ddd', 'aaa']);
  assert.deepStrictEqual(idsDe(C.indiceEditado(IND, 'ccc', { nombre: 'N ccc', temporada: '2026-27', estado: 'en_juego', orden: 0 }, 'p')), ['ccc', 'aaa', 'bbb', 'ddd']);
});
ok('indiceEditado: al cambiar de estado, entra en el grupo nuevo en el puesto pedido y el ganador solo vale si terminó', () => {
  const g = { id: 1, corto: 'A-B' };
  const t = C.indiceEditado(IND, 'aaa', { nombre: 'N aaa', temporada: '2026-27', estado: 'terminado', orden: 2, ganador: g }, 'p');
  assert.deepStrictEqual(idsDe(t), ['bbb', 'aaa', 'ccc', 'ddd']);
  assert.deepStrictEqual(t.torneos[1].ganador, g); assert.strictEqual(t.torneos[1].estado, 'terminado');
  const e = C.indiceEditado(t, 'aaa', { nombre: 'N aaa', temporada: '2026-27', estado: 'en_juego', orden: 1 }, 'p');
  assert.strictEqual(e.torneos.find((x) => x.id === 'aaa').ganador, null);
  assert.throws(() => C.indiceEditado(IND, 'zzz', { nombre: 'x', temporada: null, estado: 'en_juego', orden: 1 }, 'p'));
});
ok('indice.json: ganador cuando el torneo está terminado', () => {
  const j = C.construir(C.leer(hoja('sp-ejemplo-anterior').ws), 'x');
  const e = C.indiceNuevo(null, j).torneos[0];
  assert.strictEqual(e.estado, 'terminado');
  assert.deepStrictEqual(e.ganador, { id: 3, corto: 'Pons-Giner' });
});

console.log('\nVarias partidas de un mismo Excel (hojas _WEBC, _R1…_Rn y P.1…P.n)');
{
  const PE = path.join(__dirname, 'datos', 'parejas-ejemplo-2026-11-14');
  // La referencia son los JSON de prueba, hechos a mano. El descanso lleva el lado derecho vacío, como lo da la hoja WEB real.
  const ref = (k) => {
    const j = JSON.parse(fs.readFileSync(path.join(PE, `jornada_0${k}.json`), 'utf8')); delete j.publicado;
    for (const m of j.emparejamientos) if (m.estado === 'descanso') { m.p_dcha = null; m.t_dcha = null; }
    return j;
  };
  const libro = (k0, ...sinDatos) => {
    const xl = path.join(tmp, `partidas-${k0}-${sinDatos.join('')}.xlsx`);
    execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_partidas.py'), PE, String(k0), xl, ...sinDatos.map(String)]);
    const bytes = fs.readFileSync(xl), wb = XLSX.read(bytes, { type: 'array', sheets: 'WEB' });
    const raw = C.leer(wb.Sheets.WEB);
    return { raw, hojas: () => P.leerHojas(XLSX, bytes, wb, C.construir(raw, null).torneo.n_jornadas) };
  };
  const sin = (j) => { const c = JSON.parse(JSON.stringify(j)); delete c.publicado; return c; };
  ok('con la partida 2 en WEB salen la 1 y la 2, y cada JSON es el de referencia', () => {
    const l = libro(2), r = P.listar(l.raw, l.hojas());
    assert.strictEqual(r.aviso, null);
    assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
    for (const p of r.partidas) assert.deepStrictEqual(sin(p.json), ref(p.k));
  });
  ok('con la partida 1 en WEB salen las mismas dos', () => {
    const l = libro(1), r = P.listar(l.raw, l.hojas());
    assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
    for (const p of r.partidas) assert.deepStrictEqual(sin(p.json), ref(p.k));
  });
  ok('la partida seleccionada sale igual que la de la hoja WEB (mismo objeto, no uno parecido)', () => {
    const l = libro(2), r = P.listar(l.raw, l.hojas());
    assert.deepStrictEqual(sin(r.partidas.find((p) => p.k === 2).json), sin(C.construir(l.raw, null)));
  });
  ok('una partida sin ningún resultado no se ofrece', () => {
    const l = libro(1, 2), r = P.listar(l.raw, l.hojas()); // la 2 está en los JSON, pero sin datos en el Excel
    assert.deepStrictEqual(r.partidas.map((p) => p.k), [1]);
    assert.strictEqual(r.aviso, null);
  });
  ok('un Excel que solo trae la hoja WEB ofrece una partida, sin aviso', () => {
    const { wb, ws } = hoja('parejas-ejemplo-2026-11-14'), raw = C.leer(ws);
    const r = P.listar(raw, null);
    assert.deepStrictEqual(r.partidas.map((p) => p.k), [2]); assert.strictEqual(r.aviso, null);
  });
  ok('si lo que sale de las hojas de datos no es igual a la hoja WEB, solo se ofrece la de WEB y se avisa', () => {
    const l = libro(2), h = l.hojas();
    h._R2.AT2.v += 1; // un tanto de más en una pareja de la partida 2
    const r = P.listar(l.raw, h);
    assert.deepStrictEqual(r.partidas.map((p) => p.k), [2]);
    assert(/no coincide con la hoja WEB/.test(r.aviso), r.aviso);
  });
  ok('una partida con resultados que no se puede sacar (sorteo sin saber si está hecho) no se ofrece y queda en «omitidas»', () => {
    const l = libro(2), h = l.hojas();
    h.semillas = { A: null, B: null }; h._R1.CD28.v = 0; // la partida 1 sin fijar y sin saber la semilla
    const r = P.listar(l.raw, h);
    assert.deepStrictEqual([r.partidas.map((p) => p.k), r.omitidas], [[2], [1]]);
  });
  ok('solo se leen WEB, _WEBC, _R y P: nunca LICENCIAS', () => {
    const l = libro(2), h = l.hojas();
    assert.deepStrictEqual(Object.keys(h).filter((x) => !/^(_WEBC|_R\d+|P\.\d+|semillas)$/.test(x)), []);
  });
  ok('las columnas de _R salen de las fórmulas de _WEBC: si cambian de sitio, sigue dando lo mismo', () => {
    const l = libro(2), h = l.hojas();
    // mueve la columna de «ganadas» de AS a CA en todas las _R y en la fórmula de _WEBC
    for (let k = 1; k <= 7; k++) for (let f = 2; f <= 201; f++) { const c = h['_R' + k]['AS' + f]; if (c) { h['_R' + k]['CA' + f] = c; delete h['_R' + k]['AS' + f]; } }
    h._WEBC.M2.f = h._WEBC.M2.f.replace(/!AS2/g, '!CA2');
    const r = P.listar(l.raw, h);
    assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
    for (const p of r.partidas) assert.deepStrictEqual(sin(p.json), ref(p.k));
  });
  // Contrato 1.2: las licencias (inventadas) solo están en la hoja WEB y tienen que ir en todas las partidas que se sacan de las hojas de datos.
  for (const [tipo, carpeta] of [['parejas', 'parejas-ejemplo-2026-11-14'], ['individual', 'individual-ejemplo-2026-11-14']]) {
    ok(`1.2 ${tipo}: con la partida 2 en WEB salen la 1 y la 2, cada participante con las licencias de la hoja WEB`, () => {
      const xl = path.join(tmp, `partidas-lic-${tipo}.xlsx`);
      execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_partidas.py'), path.join(__dirname, 'datos', carpeta), '2', xl, '--licencias']);
      const bytes = fs.readFileSync(xl), wb = XLSX.read(bytes, { type: 'array', sheets: 'WEB' }), raw = C.leer(wb.Sheets.WEB);
      const r = P.listar(raw, P.leerHojas(XLSX, bytes, wb, raw.meta.n_jornadas));
      assert.strictEqual(r.aviso, null);
      assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
      const par = tipo === 'parejas';
      for (const p of r.partidas) for (const x of p.json.participantes) {
        assert.deepStrictEqual([x.j1_licencia, x.j2_licencia], x.id === 3 ? [null, null] : [90000 + x.id, par ? '99/' + (9000 + x.id) : null], `partida ${p.k}, participante ${x.id}`);
      }
    });
  }
  // Súper Prestigio: hojas de datos mínimas hechas aquí. En la pareja 1, el jugador 1 entra como sustituto en la jornada 2 (la de WEB); en la 1 jugó el titular.
  ok('1.2 SP: la licencia de la hoja WEB va solo con su jugador; en la jornada en que jugó otro (sustitución), null', () => {
    const { ws } = hoja('sp-ejemplo'), raw = C.leer(ws);
    const fila = raw.participantes.find((x) => x.id === 1);
    Object.assign(raw, { conLic: true, sustituciones: [{ id: 1, desde: 2, sale_nombre: 'Titular', sale_apellido1: fila.j1_apellido1, entra_nombre: fila.j1_nombre, entra_apellido1: fila.j1_apellido1 }] });
    Object.assign(raw.meta, { jornada: 2, jornada_b: null, hay_b: 0 });
    Object.assign(fila, { j1_licencia: 90001, j2_licencia: '99/9001' });
    const cols = ['grp', 'ckey', 'crank', 'x1', 'x2', 'ap1', 'ap2'], webc = { E2: { t: 'n', v: 1 } }, celda = (v) => ({ t: typeof v === 'number' ? 'n' : 's', v });
    cols.forEach((h, i) => { const l = C.letra(i + 6); webc[l + '1'] = celda(h); webc[l + '2'] = { t: 'n', v: 0, f: `CHOOSE(J_WEB,'_R1'!${l}2,'_R2'!${l}2)` }; });
    const hojaR = (x1) => Object.fromEntries(['A', 'A|1', 1, x1, 0, fila.j1_apellido1, fila.j2_apellido1].map((v, i) => [C.letra(i + 6) + '2', celda(v)]));
    const H = { _WEBC: webc, _R1: hojaR(0), _R2: hojaR(2001), semillas: { A: 1 } };
    const uno = (k) => { const d = P.derivar(raw, H, k); assert.strictEqual(d.motivo, undefined); const x = d.participantes[0]; return [x.j1_nombre, x.j1_licencia, x.j2_licencia]; };
    assert.deepStrictEqual(uno(2), [fila.j1_nombre, 90001, '99/9001']);
    assert.deepStrictEqual(uno(1), ['Titular', null, '99/9001']);
  });
  ok('jornadasNuevas acepta varias a la vez y conserva las demás', () => {
    const mk = (n, pub) => ({ torneo: { id: 'x' }, jornada: { numero: n, completa: true }, publicado: pub });
    const prev = { torneo: { id: 'x' }, jornadas: [{ numero: 1, completa: true, publicado: 'a' }, { numero: 5, completa: false, publicado: 'a' }] };
    assert.deepStrictEqual(C.jornadasNuevas([mk(3, 'b'), mk(5, 'b')], prev).map((x) => [x.numero, x.publicado]), [[1, 'a'], [3, 'b'], [5, 'b']]);
    assert.deepStrictEqual(C.jornadasNuevas(mk(2, 'b'), null).map((x) => x.numero), [2]);
  });
  ok('V10 no avisa de las partidas que se suben a la vez, y V11 tampoco de la incompleta que se vuelve a subir', () => {
    const { ws } = hoja('parejas-ejemplo-2026-11-14'); const r = C.leer(ws), j = C.construir(r, 'x');
    const act = { torneo: { id: j.torneo.id }, jornada: { numero: 0 }, jornadas: [{ numero: 1, completa: false }] };
    j.jornada.numero = 4;
    const cod = (pub) => C.validar(r, j, pub).map((x) => x.cod).filter((c) => /^V1[01]/.test(c));
    assert.deepStrictEqual(cod({ actual: act }), ['V10', 'V11']);
    assert.deepStrictEqual(cod({ actual: act, tambien: [1, 2, 3] }), []);
    assert.deepStrictEqual(cod({ actual: act, tambien: [2] }), ['V10', 'V11']); // la 1 sigue incompleta y no se vuelve a subir
    assert.deepStrictEqual(cod({ actual: act, tambien: [1, 2] }), ['V10']);
  });
}

console.log('Ranking FVD (contrato 1.4, assets/ranking.js)');
{
  const R = require('../assets/ranking.js');
  const RK = path.join(__dirname, 'datos', 'ranking-ejemplo', 'actual.json');
  const esperado = JSON.parse(fs.readFileSync(RK, 'utf8'));
  const libroRk = (extra = []) => {
    const xl = path.join(tmp, 'ranking' + extra.join('') + '.xlsx');
    execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), RK, xl, ...extra]);
    return XLSX.read(fs.readFileSync(xl), { type: 'buffer', sheets: 'WEB' });
  };
  const wb = libroRk(), ws = wb.Sheets.WEB;
  const sinPub = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.publicado; return c; };
  const lee = (n) => { const x = path.join(tmp, n + '.xlsx'); execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), path.join(__dirname, 'datos', n, 'actual.json'), x]);
      const w = XLSX.read(fs.readFileSync(x), { type: 'buffer', sheets: 'WEB' }); return { rr: R.leer(w.Sheets.WEB), json: JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', n, 'actual.json'), 'utf8')) }; };
  ok('ranking: se reconoce por la hoja WEB (1.4, tipo ranking); los campeonatos no', () => {
    assert.strictEqual(R.es(ws), true);
    assert.strictEqual(R.es(hoja('sp-ejemplo').ws), false);
  });
  ok('ranking: solo se lee la hoja WEB', () => assert.deepStrictEqual(Object.keys(wb.Sheets), ['WEB']));
  const r = R.leer(ws);
  ok('ranking: JSON idéntico al de referencia (el de web_export.py)', () => assert.deepStrictEqual(sinPub(r.doc), sinPub(esperado)));
  ok('ranking: orden de claves y texto idénticos', () => assert.strictEqual(R.aTexto({ ...r.doc, publicado: esperado.publicado }), fs.readFileSync(RK, 'utf8')));
  ok('ranking: sin bloqueos', () => assert.deepStrictEqual(R.validar(r, {}), []));
  const falla = (cod, cambia, pub) => { const x = JSON.parse(JSON.stringify(r)); cambia(x.doc, x); assert(R.validar(x, pub || {}).some((v) => v.cod === cod && v.gravedad === 'bloquea'), cod + ' no salta'); };
  ok('VR0: versión, tipo, id, una columna de puntos por torneo y estructura de la hoja', () => {
    falla('VR0', (d) => { d.version = '1.0'; });
    falla('VR0', (d) => { d.torneo.id = 'Ranking 2026'; });
    falla('VR0', (d) => { d.ranking[0].puntos.pop(); });
    falla('VR0', (d, x) => { x.estructura.push('L3'); });
  });
  ok('VR0: el mensaje de versión nombra las versiones que acepta (1.4, 1.5 y 1.6), no solo la 1.4', () => {
    const x = JSON.parse(JSON.stringify(r)); x.doc.version = '1.3';
    const m = R.validar(x, {}).find((v) => v.cod === 'VR0' && /versi/.test(v.msg));
    assert(m && /1\.4/.test(m.msg) && /1\.5/.test(m.msg) && /1\.6/.test(m.msg), m && m.msg);
    for (const ok of ['1.4', '1.5', '1.6']) { const y = JSON.parse(JSON.stringify(r)); y.doc.version = ok; assert(!R.validar(y, {}).some((v) => /versi/.test(v.msg)), ok); }
  });
  ok('VR7: la marca de abandono es de un torneo jugado en el que puntuó 0; el Excel con la hoja WEB en 1.3 ya no se publica', () => {
    falla('VR7', (d) => { d.ranking[0].abandonos = [0]; });                      // puntuó en ese torneo
    falla('VR7', (d) => { d.ranking[0].abandonos = [99]; });
    const ab = lee('ranking-abandono');
    assert.deepStrictEqual(R.validar(ab.rr, {}), []);
    assert.deepStrictEqual(sinPub(ab.rr.doc), sinPub(ab.json));                  // el Excel (hoja WEB) da el mismo JSON, con abandonos
    assert.deepStrictEqual(ab.rr.doc.ranking.filter((f) => f.abandonos.length).map((f) => [f.nombre, f.abandonos]), [['Marta', [1]]]);
    assert(R.validar(lee('ranking-v13').rr, {}).some((v) => v.cod === 'VR0'));
  });
  ok('VR0: el id ya lo usa un campeonato de otro tipo', () => falla('VR0', () => {}, { indice: { torneos: [{ id: 'ranking-ejemplo', tipo: 'sp' }] } }));
  ok('VR0: el id lleva el nombre o el apellido de un jugador (las carpetas no se cifran)', () => falla('VR0', (d) => { d.torneo.id = 'ranking-roig-2026'; }));
  ok('VR1: licencia con otra forma', () => { falla('VR1', (d) => { d.ranking[0].licencia = '9201'; }); falla('VR1', (d) => { d.ranking[1].licencia_ant = '46/ 12345'; }); });
  ok('VR2: nombre, apellido o asociación con cifras, «@» o más de 60', () => {
    falla('VR2', (d) => { d.ranking[0].nombre = 'Ana 2'; }); falla('VR2', (d) => { d.ranking[1].apellido1 = 'x@y'; }); falla('VR2', (d) => { d.ranking[2].asociacion = 'A'.repeat(61); });
  });
  ok('1.5: otros_nombres es opcional; con él (y la versión 1.5) no hay bloqueos, y un ranking 1.4 sin el campo se lee igual', () => {
    const x = JSON.parse(JSON.stringify(r)); x.doc.version = '1.5';
    x.doc.ranking[0].otros_nombres = [{ nombre: 'Maty R.', campeonatos: ['5º VENTA DEL MORO', '2º CULLERA'] }];
    assert.deepStrictEqual(R.validar(x, {}), []);
    x.doc.ranking[0].otros_nombres = [{ nombre: 'Matilde Ruiz Soler', campeonatos: ['2º CULLERA'] }, { nombre: 'M'.repeat(80), campeonatos: [] }];   // con segundo apellido, hasta 80 letras
    assert.deepStrictEqual(R.validar(x, {}), []);
    assert.strictEqual('otros_nombres' in r.doc.ranking[0], false);
    assert.deepStrictEqual(R.validar(r, {}), []);
  });
  ok('VR2 y VR0: otros_nombres con cifras, «@», demasiado largo o con otra forma no vale', () => {
    const malo = (cambia, cod) => { const x = JSON.parse(JSON.stringify(r)); x.doc.version = '1.5'; x.doc.ranking[0].otros_nombres = [{ nombre: 'Maty R.', campeonatos: ['2º CULLERA'] }]; cambia(x.doc.ranking[0].otros_nombres, x.doc.ranking[0]);
      assert(R.validar(x, {}).some((v) => v.cod === cod && v.gravedad === 'bloquea'), cod + ' no salta'); };
    malo((o) => { o[0].nombre = 'Maty 46/ 0101'; }, 'VR2'); malo((o) => { o[0].nombre = 'maty@x.es'; }, 'VR2'); malo((o) => { o[0].nombre = 'M'.repeat(81); }, 'VR2');
    malo((o, f) => { f.otros_nombres = 'Maty R.'; }, 'VR0'); malo((o) => { o[0].campeonatos = 'CULLERA'; }, 'VR0'); malo((o) => { o[0].campeonatos = [7]; }, 'VR0');
    malo((o) => { o[0].campeonatos = ['C'.repeat(121)]; }, 'VR0'); malo((o) => { o[0].extra = 1; }, 'VR0'); malo((o) => { o.push(...Array.from({ length: 21 }, (_, i) => ({ nombre: 'Forma ' + 'x'.repeat(i), campeonatos: ['C'] }))); }, 'VR0');
  });
  ok('VR3: el total no es la suma de las mejores', () => falla('VR3', (d) => { d.ranking[0].total += 1; }));
  ok('VR4: puestos en orden y empates coherentes', () => {
    falla('VR4', (d) => { d.ranking[0].puesto = 9; }); falla('VR4', (d) => { d.ranking[1].empate = true; }); falla('VR4', (d) => { d.ranking[0].empate = true; });
    const prov = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-provisional', 'actual.json'), 'utf8'));          // este sí tiene dos empatados en el puesto 2
    assert.deepStrictEqual(prov.ranking.filter((f) => f.empate).length, 2);
  });
  ok('VR5: más plazas del ranking de las que tocan, la marca de plaza que no es la suma de las tres y más de 4 plazas SP o 2 plazas Open', () => {
    falla('VR5', (d) => { d.torneo.plazas_ranking = 2; });
    falla('VR5', (d) => { d.ranking[0].plaza_ce = false; });
    falla('VR5', (d) => { for (const f of d.ranking.slice(0, 5)) { f.plaza_sp = 1; f.plaza_ce = true; } });
    falla('VR5', (d) => { for (const f of d.ranking.slice(0, 3)) { f.plaza_open = 1; f.plaza_ce = true; } });
    falla('VR5', (d) => { d.ranking[0].plaza_sp = 0.3; });                       // solo 0, ½ o entera
  });
  ok('ranking 1.3: ½ plaza (dos medias suman una), plaza por repartir y plazas vacías del SP y del Open; un Excel 1.2 ya no se publica', () => {
    const m = lee('ranking-medias');
    assert.deepStrictEqual(R.validar(m.rr, {}), []);
    assert.deepStrictEqual(sinPub(m.rr.doc), sinPub(m.json));
    assert.deepStrictEqual(m.rr.doc.ranking.filter((f) => f.plaza_sp === 0.5).length, 2);
    const p = lee('ranking-repartir');
    assert.deepStrictEqual(R.validar(p.rr, {}), []);
    assert.deepStrictEqual(sinPub(p.rr.doc), sinPub(p.json));
    const pend = p.rr.doc.ranking.filter((f) => f.por_repartir);
    assert.deepStrictEqual(pend.map((f) => [f.por_repartir, f.pareja_n]), [['sp', 6], ['sp', 6]]);      // los dos jugadores de la pareja 6 del SP: nada dicho aún
    const v12 = lee('ranking-v12');                               // un Excel con la hoja WEB de antes: se reconoce, pero se pide el actualizado
    assert(R.validar(v12.rr, {}).some((v) => v.cod === 'VR0'));
  });
  ok('ranking: las tres marcas de plaza y lo que dicen del SP y el Open (ejemplo con los dos jugados, con el Open sin jugar y con renuncias)', () => {
    const cuenta = (d, k) => d.ranking.filter((f) => f[k]).length, t = r.doc.torneo;
    assert.deepStrictEqual([cuenta(r.doc, 'plaza_sp'), cuenta(r.doc, 'plaza_open'), cuenta(r.doc, 'plaza_ranking'), t.sp_jugado, t.open_jugado, t.plazas_provisionales, t.plazas_vacias], [4, 2, 6, true, true, false, 0]);
    const pr = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-provisional', 'actual.json'), 'utf8')).torneo;
    assert.deepStrictEqual([pr.sp_jugado, pr.open_jugado, pr.plazas_provisionales], [true, false, true]);
    const va = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-vacias', 'actual.json'), 'utf8')).torneo;
    assert.deepStrictEqual([va.plazas_vacias, va.plazas_ranking], [4, 6]);
  });
  ok('VR6: el Excel tiene errores', () => assert(R.validar(R.leer(libroRk(['--errores', '2']).Sheets.WEB), {}).some((v) => v.cod === 'VR6')));
  ok('ranking: entrada de indice.json con tipo ranking y sin licencias', () => {
    const e = R.entradaIndice(r.doc);
    assert.deepStrictEqual(e, { id: 'ranking-ejemplo', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-23', estado: 'en_juego',
      jornada_actual: 5, n_jornadas: 5, n_participantes: 14, ganador: null });
  });
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${hechos} pruebas bien, ${fallos} con fallo`);
process.exit(fallos ? 1 : 0);
