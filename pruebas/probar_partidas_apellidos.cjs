// Prueba de partidas.js (Excel de varias partidas: hojas WEB, _WEBC, _R1…_Rn y P.1…P.n) con el segundo apellido del contrato 1.1.
// _WEBC puede traer las columnas j1_apellido2 y j2_apellido2 (se buscan por su cabecera exacta en la fila 1, estén donde estén); si no están, todo sigue como antes.
// Excel inventado (hacer_xlsx_partidas.py) al que se le añaden esas columnas aquí. Uso: node pruebas/probar_partidas_apellidos.cjs
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const XLSX = require('../assets/xlsx.mini.min.js');
const C = require('../assets/contrato.js');
const P = require('../assets/partidas.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'partidas-ap2-'));
const PE = path.join(__dirname, 'datos', 'parejas-ejemplo-2026-11-14');
let fallos = 0, hechos = 0;
const ok = (nombre, fn) => { try { fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };

// segundo apellido inventado de cada participante (id → [jugador 1, jugador 2])
const AP2 = { 1: ['Soler', 'Mas Gil'], 2: ['Vidal', null], 3: [null, 'Roca'], 4: [null, null], 5: ['Pons', 'Mora'] };
const poner = (ws, ref, v) => { ws[ref] = { t: typeof v === 'number' ? 'n' : 's', v }; };
/* Un libro con la partida 2 en WEB. enWeb: columnas de la hoja WEB (fila 3) donde poner las cabeceras; enWebc: columnas de _WEBC (fila 1). null = no se ponen. */
function libro({ enWeb = ['BA', 'BB'], enWebc = ['BC', 'BD'] } = {}) {
  const xl = path.join(tmp, 'p' + Math.random().toString(36).slice(2) + '.xlsx');
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_partidas.py'), PE, '2', xl]);
  const bytes = fs.readFileSync(xl), wb = XLSX.read(bytes, { type: 'array', sheets: 'WEB' });
  if (enWeb) {
    const ws = wb.Sheets.WEB;
    poner(ws, 'A1', '1.1'); poner(ws, enWeb[0] + '3', 'j1_apellido2'); poner(ws, enWeb[1] + '3', 'j2_apellido2');
    for (let f = 4; f <= 203; f++) { const id = ws['D' + f] && ws['D' + f].v; if (AP2[id]) AP2[id].forEach((v, i) => v && poner(ws, enWeb[i] + f, v)); }
  }
  const raw = C.leer(wb.Sheets.WEB), n = C.construir(raw, null).torneo.n_jornadas;
  const hojas = P.leerHojas(XLSX, bytes, wb, n);
  if (enWebc) {
    poner(hojas._WEBC, enWebc[0] + '1', 'j1_apellido2'); poner(hojas._WEBC, enWebc[1] + '1', 'j2_apellido2');
    for (const id of Object.keys(AP2)) AP2[id].forEach((v, i) => v && poner(hojas._WEBC, enWebc[i] + (+id + 1), v));
  }
  return { raw, hojas };
}
const ap2De = (j) => j.participantes.map((p) => [p.id, p.j1_apellido2, p.j2_apellido2]);
const esperado = Object.entries(AP2).map(([id, [a, b]]) => [+id, a || null, b || null]);

console.log('Excel de varias partidas con segundo apellido');
ok('con las columnas en WEB y en _WEBC salen la 1 y la 2, sin aviso, y cada jugador con su segundo apellido en las dos', () => {
  const l = libro(), r = P.listar(l.raw, l.hojas);
  assert.strictEqual(r.aviso, null);
  assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
  for (const p of r.partidas) assert.deepStrictEqual(ap2De(p.json), esperado);
});
ok('las columnas se buscan por su cabecera: en otras letras, y en otro orden, también', () => {
  for (const [w, c] of [[['BA', 'BB'], ['AZ', 'BE']], [['BB', 'BA'], ['BE', 'AZ']], [['N', 'BB'], ['BC', 'CA']]]) {
    const l = libro({ enWeb: w, enWebc: c }), r = P.listar(l.raw, l.hojas);
    assert.strictEqual(r.aviso, null, JSON.stringify([w, c]));
    assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
    for (const p of r.partidas) assert.deepStrictEqual(ap2De(p.json), esperado);        // cada columna es la de su cabecera, esté en la letra que esté
  }
});
ok('«ap2» de _WEBC (el primer apellido del jugador 2) no se confunde con j2_apellido2', () => {
  const l = libro(), r = P.listar(l.raw, l.hojas);
  assert.ok(l.hojas._WEBC.X1.v === 'ap2' && r.partidas[0].json.participantes.every((p) => p.j2_apellido1 !== p.j2_apellido2 || p.j2_apellido1 === null));
});
ok('sin las columnas ni en WEB ni en _WEBC, sigue como antes: dos partidas, sin aviso y sin las claves nuevas', () => {
  const l = libro({ enWeb: null, enWebc: null }), r = P.listar(l.raw, l.hojas);
  assert.strictEqual(r.aviso, null);
  assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
  for (const p of r.partidas) assert.ok(p.json.participantes.every((x) => !('j1_apellido2' in x) && !('j2_apellido2' in x)));
});
ok('con las columnas solo en _WEBC (WEB las ignora): lo mismo que sin ellas', () => {
  const l = libro({ enWeb: null }), r = P.listar(l.raw, l.hojas);
  assert.strictEqual(r.aviso, null); assert.deepStrictEqual(r.partidas.map((p) => p.k), [1, 2]);
  for (const p of r.partidas) assert.ok(p.json.participantes.every((x) => !('j1_apellido2' in x)));
});
ok('con las columnas en WEB y no en _WEBC no se puede comprobar: solo sale la de WEB y lo dice (como cuando algo no coincide)', () => {
  const l = libro({ enWebc: null }), r = P.listar(l.raw, l.hojas);
  assert.deepStrictEqual(r.partidas.map((p) => p.k), [2]);
  assert.ok(/no coincide con la hoja WEB/.test(r.aviso), r.aviso);
  assert.deepStrictEqual(ap2De(r.partidas[0].json), esperado);
});
ok('un segundo apellido distinto en _WEBC y en WEB (algo no cuadra): solo sale la de WEB y se avisa', () => {
  const l = libro(); poner(l.hojas._WEBC, 'BC2', 'Otro');
  const r = P.listar(l.raw, l.hojas);
  assert.deepStrictEqual(r.partidas.map((p) => p.k), [2]); assert.ok(/no coincide/.test(r.aviso));
});

console.log(`\n${hechos} bien, ${fallos} mal`);
process.exit(fallos ? 1 : 0);
