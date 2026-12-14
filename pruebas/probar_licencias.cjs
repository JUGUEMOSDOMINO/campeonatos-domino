// Ninguna licencia legible en ningún archivo del repositorio público. Solo viven dentro de un sobre cifrado: las del ranking (`licencia`) y, desde el contrato 1.2,
// las de cada participante de un campeonato (`j1_licencia` y `j2_licencia`). En claro, nunca.
// Recorre los JSON de prueba en claro (pruebas/datos), los mismos descifrados (datos/_prueba) y los publicados (datos/, tal cual).
// Uso: node pruebas/probar_licencias.cjs
const assert = require('assert');
const fs = require('fs'), path = require('path');
const K = require('./cripto_prueba.cjs');

const raiz = path.join(__dirname, '..');
const LICENCIA = /46\s*\/\s*\d{3,4}|"licencia(_ant)?"\s*:/; // el formato de la FVD o la clave del ranking
// contrato 1.2: j1_licencia / j2_licencia con valor (null no es una licencia). Solo vale dentro del sobre cifrado de un campeonato.
const LIC_CAMP = /"j[12]_licencia"\s*:\s*(?!null\b)[^\s,}]/;
const vista = (t) => LICENCIA.test(t) || LIC_CAMP.test(t);
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const archivos = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const json = (f) => archivos(f).filter((x) => x.endsWith('.json'));
const tipoDe = (j) => (j && j.torneo ? j.torneo.tipo : null);
// Dentro de «iv» y «ct» de un sobre cifrado solo hay base64 al azar: «46/3063» puede salir por casualidad y no es una licencia. Se busca en el resto del archivo.
const legible = (t) => t.replace(/"(iv|ct)"\s*:\s*"[A-Za-z0-9+/=]*"/g, '');
// Un archivo publicado en datos/: un sobre cifrado (salvo clave.json) y ninguna licencia legible fuera de iv y ct.
function comprobarPublicado(t, rel, esClave) {
  assert(!vista(legible(t)), rel + ': se ve una licencia');
  if (!esClave) assert(K.esSobre(t), rel + ': no está cifrado');
}

// 1. En claro: solo el JSON de tipo ranking puede llevar licencias (y lleva alguna, si no la prueba no prueba nada)
let ranking = 0;
for (const f of json(path.join(__dirname, 'datos'))) {
  const t = fs.readFileSync(f, 'utf8'), j = JSON.parse(t), rel = path.relative(raiz, f);
  if (tipoDe(j) === 'ranking') { assert(LICENCIA.test(t), rel + ': el ranking de prueba no lleva licencias'); ranking++; }
  else assert(!vista(t), rel + ': un JSON que no es del ranking, o sin cifrar, lleva una licencia');
}
assert(ranking > 0, 'no hay ningún ranking de prueba');
bien(`pruebas/datos: licencias solo en el JSON del ranking (${ranking})`);

// 2. Los mismos, cifrados en datos/_prueba: descifrados, igual; y en el archivo tal cual no se ve ninguna
const clave = K.clavePrueba();
assert(clave, 'datos/_prueba/clave.json no abre con la contraseña de prueba');
let vistos = 0;
for (const f of json(K.DIR_PRUEBA).filter((x) => path.basename(x) !== 'clave.json')) {
  const t = fs.readFileSync(f, 'utf8'), rel = path.relative(raiz, f);
  assert(K.esSobre(t), rel + ': no está cifrado');
  assert(!vista(legible(t)), rel + ': se ve una licencia sin descifrar');
  const plano = K.descifrar(clave, JSON.parse(t)).toString('utf8');
  assert.strictEqual(LICENCIA.test(plano), tipoDe(JSON.parse(plano)) === 'ranking', rel + ': licencias fuera del ranking (o un ranking sin ellas)');
  vistos++;
}
bien(`datos/_prueba: ${vistos} archivos cifrados; descifrados, licencias solo en el ranking`);

// 3. La web publicada (datos/, sin _prueba): todo cifrado salvo clave.json, y ninguna licencia legible en ningún archivo
const publicados = archivos(path.join(raiz, 'datos')).filter((x) => !x.startsWith(K.DIR_PRUEBA + path.sep) && path.basename(x) !== '.gitkeep');
for (const f of publicados) {
  const t = fs.readFileSync(f, 'utf8'), rel = path.relative(raiz, f);
  comprobarPublicado(t, rel, path.basename(f) === 'clave.json');
}
bien(`datos/: ${publicados.length} archivos publicados, todos cifrados (salvo clave.json) y sin ninguna licencia legible`);

// 4. Regresión: el texto cifrado de un sobre puede llevar «46/3063» por azar (pasó con datos/ranking-2026-27/actual.json) y eso no es una licencia legible;
//    una licencia en claro, en cualquier otro campo, sí lo es; y un JSON de datos/ sin cifrar sigue fallando.
const unSobre = fs.readFileSync(path.join(K.DIR_PRUEBA, fs.readdirSync(K.DIR_PRUEBA).find((d) => fs.statSync(path.join(K.DIR_PRUEBA, d)).isDirectory()), 'actual.json'), 'utf8');
const sobre = JSON.parse(unSobre);
const conAzar = JSON.stringify({ ...sobre, ct: 'p6hJYHwt46/3063PNsklf4m' + sobre.ct });          // un sobre de verdad con «46/3063» dentro de su ct
assert(LICENCIA.test(conAzar), 'la trampa tiene que existir: sin quitar iv y ct, se vería como licencia');
comprobarPublicado(conAzar, 'sobre con 46/3063 al azar en ct', false);
assert.throws(() => comprobarPublicado(JSON.stringify({ ...sobre, nota: 'jugador 46/3063' }), 'sobre con una licencia en otro campo', false), /se ve una licencia/);
assert.throws(() => comprobarPublicado(JSON.stringify({ ...sobre, licencia: 3063 }), 'sobre con la clave «licencia» en claro', false), /se ve una licencia/);
assert.throws(() => comprobarPublicado('{"torneo":{"id":"x"},"jugador":"46/3063"}', 'JSON en claro con 46/3063', false), /se ve una licencia/);
assert.throws(() => comprobarPublicado('{"torneo":{"id":"x"},"clasificacion":[]}', 'JSON en claro sin licencias', false), /no está cifrado/);
bien('regresión: un 46/3063 al azar dentro de iv o ct no falla; una licencia legible en cualquier otro campo, o un JSON de datos/ sin cifrar, sí');

// 5. Contrato 1.2: las licencias de un campeonato (inventadas, 90001 a 99999 y 99/9001) solo valen dentro del sobre cifrado.
const camp = JSON.stringify({ version: '1.2', torneo: { id: 'campeonato-de-ejemplo', tipo: 'parejas' }, participantes: [{ id: 1, j1_licencia: 90001, j2_licencia: '99/9001' }, { id: 2, j1_licencia: null, j2_licencia: null }] }, null, 1);
assert(LIC_CAMP.test(camp), 'la trampa tiene que existir: un campeonato con j1_licencia con valor');
assert(!LIC_CAMP.test(camp.replace(/90001/, 'null').replace(/"99\/9001"/, 'null')), 'null no es una licencia');
assert.throws(() => comprobarPublicado(camp, 'campeonato con licencias en claro', false), /se ve una licencia/);
assert.throws(() => comprobarPublicado(JSON.stringify({ ...sobre, j1_licencia: 90001 }), 'sobre con j1_licencia en claro', false), /se ve una licencia/);
const cerrado = K.sobreTexto(clave, camp);
comprobarPublicado(cerrado, 'campeonato con licencias, cifrado', false);
assert(!/90001|9001/.test(legible(cerrado).replace(/"[A-Za-z0-9+/=]*"/g, '"x"')), 'el sobre no deja ver la licencia');
const abierto = K.descifrar(clave, JSON.parse(cerrado)).toString('utf8');
assert(LIC_CAMP.test(abierto) && JSON.parse(abierto).participantes[0].j2_licencia === '99/9001', 'descifrado, las licencias están');
bien('contrato 1.2: j1_licencia y j2_licencia con valor fallan en claro (también en un sobre con la clave añadida fuera) y valen dentro de un sobre cifrado');

// 6. Las licencias de PRUEBA de los archivos del repositorio público (pruebas/oro/ y pruebas/tabla_ejemplo.cjs) tienen que llevar la marca de ficticio: vacía o NO, de 90001 a 99999, o
//    «46/ 9001» a «46/ 9999» (con o sin espacio tras la barra; también «99/ 9001»). MANTENER IGUAL que es_ficticio de pruebas/probar_sin_personas_reales.cjs (que además juzga los nombres).
//    Una licencia fuera de TODAS las marcas, aunque sea inventada, hace fallar la prueba: podría ser la de una persona real.
const ficticia = (v) => {
  if (v === null || v === undefined) return true;
  const l = String(v).trim();
  return l === '' || /^no$/i.test(l) || (/^\d{5}$/.test(l) && +l >= 90001) || (/^(46|99)\/ ?9\d{3}$/.test(l) && +l.slice(-4) >= 9001);
};
const FORMA_LIC = /^\d{2}\s*\/\s*\d{3,4}$/, CLAVE_LIC = /^(j[12]_)?licencia|^lic[12]?$|licorig/i;
// Todas las licencias que se ven en un valor: lo que cuelga de una clave «licencia…» y cualquier texto con la forma NN/NNNN
function licenciasDe(x, clave, out) {
  out = out || [];
  if (Array.isArray(x)) x.forEach((y) => licenciasDe(y, clave, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) licenciasDe(v, k, out);
  else if (x !== null && x !== undefined && (CLAVE_LIC.test(clave || '') || (typeof x === 'string' && FORMA_LIC.test(x.trim())))) out.push(x);
  return out;
}
const fueraDeMarca = (x) => licenciasDe(x).filter((v) => !ficticia(v));
for (const v of [90001, '99999', '46/ 9001', '46/9999', '99/ 9001', '', null, 'NO']) assert(ficticia(v), 'tiene que valer: ' + v);
for (const v of ['46/ 9000', '46/ 0101', 12345, 90000, 100000, '12/ 9001', '46/ 12345', 'ABC']) assert(!ficticia(v), 'no tiene que valer: ' + v);
assert.deepStrictEqual(fueraDeMarca({ participantes: [{ j1_licencia: '46/ 9001', j2_licencia: 90001 }, { j1_licencia: 12345, licOrig: ['', '46/ 9000'], nota: '46/ 0101' }] }), [12345, '46/ 9000', '46/ 0101'], 'la trampa: tres licencias de prueba fuera de todas las marcas');
let oros = 0;
for (const f of json(path.join(__dirname, 'oro'))) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8')), rel = path.relative(raiz, f);
  assert.deepStrictEqual(fueraDeMarca(j), [], rel + ': una licencia de prueba sin marca de ficticia (campos: licencia, j1_licencia, j2_licencia, licOrig)');
  oros++;
}
assert(oros > 0, 'no hay pruebas/oro');
// pruebas/tabla_ejemplo.cjs: los literales con la forma NN/NNNN, y las celdas de las columnas «Licencia…» de todos los libros que fabrica
const XLSX = require('../assets/xlsx.mini.min.js'), T = require('./tabla_ejemplo.cjs');
const fuente = fs.readFileSync(path.join(__dirname, 'tabla_ejemplo.cjs'), 'utf8');
const literales = (fuente.match(/(?<![\d/])\d{2}\s*\/\s*\d{3,4}(?![\d/])/g) || []);
assert.deepStrictEqual(literales.filter((v) => !ficticia(v)), [], 'pruebas/tabla_ejemplo.cjs: un literal con forma de licencia sin marca de ficticia');
assert.deepStrictEqual(['const l = "46/ 9000";', 'const l = "12/ 9001";'].flatMap((t) => t.match(/(?<![\d/])\d{2}\s*\/\s*\d{3,4}(?![\d/])/g)).filter((v) => !ficticia(v)), ['46/ 9000', '12/ 9001'], 'la trampa: un literal sin marca se ve');
const celdasLic = (libro) => libro.SheetNames.flatMap((h) => {
  const filas = XLSX.utils.sheet_to_json(libro.Sheets[h], { header: 1, raw: true, defval: null }), cab = filas[0] || [];
  return cab.flatMap((c, j) => (/licencia/i.test(String(c)) ? filas.slice(1).map((f) => f[j]) : []));
});
const libros = [T.plantilla(), T.plantilla({ puestos: { 1: 1 } }), T.libroVarios(), T.libroVarios({ formaJug: 'jugador' }), T.libro(T.CAB_PP, T.filasPP())];
let celdas = 0;
for (const l of libros) { const c = celdasLic(l); celdas += c.length; assert.deepStrictEqual(c.filter((v) => !ficticia(v)), [], 'pruebas/tabla_ejemplo.cjs: una celda de licencia sin marca de ficticia'); }
assert(celdas > 100, 'la prueba tiene que mirar las licencias de los libros de ejemplo');
const malo = T.libro(['Pareja', 'Licencia 1', 'Jugador 1'], [[1, '46/ 9000', 'Aino Aomar Aorda'], [2, 12345, 'Bino Bomar Borda'], [3, '46/ 9001', 'Cino Comar Corda']]);
assert.deepStrictEqual(celdasLic(malo).filter((v) => !ficticia(v)), ['46/ 9000', 12345], 'la trampa: una celda de licencia fuera de las marcas se ve');
bien(`pruebas/oro (${oros}) y pruebas/tabla_ejemplo.cjs (${celdas} celdas): toda licencia de prueba lleva la marca de ficticio; una fuera de todas las marcas falla`);

console.log(`\n${ok} comprobaciones bien`);
