// assets/envios.js sin navegador: las 4 últimas cifras de la licencia y la clave de entrada, el resultado canónico, la marca y el sobre.
// Todo inventado. El servidor (intermediario/src) se importa solo para comparar su cálculo con el del navegador; no se llama a ninguna red.
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const E = require('../assets/envios.js');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

(async () => {
  const cripto = await import(pathToFileURL(path.join(__dirname, '../intermediario/src/cripto.js')).href);

  // --- las 4 últimas cifras de la licencia y la clave de entrada (todo con licencias inventadas) ---
  for (const [crudo, esperado] of [['46/1234', '1234'], ['90001', '0001'], [90001, '0001'], ['99/9001', '9001'], [123, '0123'], ['  46 / 1234  ', '1234'], ['1234', '1234'], [7, '0007'], ['00/0042', '0042']])
    assert.strictEqual(E.cuatroCifras(crudo), esperado, String(crudo));
  for (const malo of [null, undefined, '', '   ', 'sin licencia', '/', 0, -5, 1.5, {}, [], true]) assert.strictEqual(E.cuatroCifras(malo), null, String(malo));
  bien('las 4 últimas cifras de una licencia: 46/1234 → 1234, 90001 → 0001, 123 → 0123; sin cifras, vacío o con otra cosa → null');
  for (const [escrito, esperado] of [['1234', '1234'], [' 1234 ', '1234'], ['\t1234\n', '1234'], ['0001', '0001']]) assert.strictEqual(E.normalizar4(escrito), esperado, JSON.stringify(escrito));
  for (const malo of ['12 34', '123', '12345', '12a4', '', '  ', 'abcd', '١٢٣٤', '12-34', null, undefined, 1234, '1234'.repeat(20)]) assert.strictEqual(E.normalizar4(malo), null, String(malo));
  bien('lo que escribe el jugador: exactamente 4 cifras; los espacios de alrededor se quitan (dentro no); menos, más, letras u otra cosa se rechazan');
  const kBytes0 = crypto.randomBytes(32), k0 = await E.claves(new Uint8Array(kBytes0)), tc = 'sp-prueba-abcd';
  const c4 = await E.clave4(k0, tc, '1234');
  assert(cripto.esB64url16(c4), 'la clave es de 16 bytes en base64url (22 caracteres), la forma que acepta el Worker');
  assert.strictEqual(c4, crypto.createHmac('sha256', kBytes0).update(`l|${tc}|1234`).digest().subarray(0, 16).toString('base64url'), 'HMAC(K_env, "l|t|cuatro")[0..16]');
  assert.notStrictEqual(c4, await E.clave4(k0, tc, '1235'), 'otras cifras, otra clave'); assert.notStrictEqual(c4, await E.clave4(k0, 'sp-prueba-otro', '1234'), 'otro campeonato, otra clave');
  assert.notStrictEqual(c4, await E.clave4(await E.claves(new Uint8Array(crypto.randomBytes(32))), tc, '1234'), 'otra K_env, otra clave');
  for (const mal of ['123', '12345', 'abcd', null, 1234]) await assert.rejects(() => E.clave4(k0, tc, mal), String(mal));
  bien('clave4 = HMAC(K_env, "l|" + t + "|" + cuatro)[0..16] en base64url: la calcula el navegador (pantalla y panel con el mismo código) y el Worker nunca ve las cifras');

  // --- el resultado ---
  assert.strictEqual(E.resultado('2-1', 640, 590), 'J|2-1|640-590');
  for (const [p, a, b] of [['3-0', 1, 1], ['2-2', 1, 1], ['2-1', -1, 1], ['2-1', 1.5, 1], ['2-1', 10000, 1], ['2-1', '5', 1], [undefined, 1, 1]]) assert.strictEqual(E.resultado(p, a, b), null, [p, a, b].join());
  for (const t of ['J|3-0|1-1', 'J|2-1|1', 'J|2-1|1-1 ', 'j|2-1|1-1', 'J|2-1|12345-1', '', null]) assert.strictEqual(E.leerResultado(t), null, String(t));
  bien('resultado canónico J|partidas|tantos: solo 2-0, 2-1, 1-2 y 0-2; lo demás, null');
  // M6: la pareja que gana, de 300 a 899 tantos (300 es la no comparecencia, 2-0); la que pierde, de 0 a 898 (lo máximo posible en un 2-1). Lo comprueba resultado(), que es lo que usan la pantalla del jugador y el panel al escribir.
  // leerResultado() sigue aceptando de 0 a 899 / 0 a 898: lo que ya está en el servidor se sigue leyendo como hasta ahora.
  for (const [p, a, b, esperado] of [['2-1', 899, 898, 'J|2-1|899-898'], ['2-0', 899, 0, 'J|2-0|899-0'], ['2-0', 300, 898, 'J|2-0|300-898'], ['1-2', 898, 899, 'J|1-2|898-899'], ['0-2', 0, 899, 'J|0-2|0-899'], ['2-0', 300, 0, 'J|2-0|300-0'], ['2-1', 300, 898, 'J|2-1|300-898']]) assert.strictEqual(E.resultado(p, a, b), esperado, [p, a, b].join());
  for (const [p, a, b] of [['2-1', 900, 898], ['2-1', 899, 899], ['2-1', 9999, 0], ['2-1', 0, 9999], ['2-0', 9999, 9999], ['1-2', 899, 898], ['1-2', 898, 900], ['0-2', 899, 0], ['0-2', 0, 900], ['2-0', 299, 0], ['2-1', 0, 0], ['2-1', 100, 50], ['1-2', 50, 299], ['0-2', 0, 0]]) assert.strictEqual(E.resultado(p, a, b), null, 'fuera de la cota: ' + [p, a, b].join());
  for (const [t, esperado] of [['J|2-1|899-898', { partidas: [2, 1], tantos: [899, 898] }], ['J|1-2|898-899', { partidas: [1, 2], tantos: [898, 899] }], ['J|2-1|0899-0898', { partidas: [2, 1], tantos: [899, 898] }], ['J|2-1|100-50', { partidas: [2, 1], tantos: [100, 50] }]]) assert.deepStrictEqual(E.leerResultado(t), esperado, t);   // CANONICO sigue admitiendo ceros a la izquierda
  for (const t of ['J|2-1|900-0', 'J|2-1|899-899', 'J|2-1|9999-0', 'J|1-2|0-9999', 'J|1-2|899-898', 'J|0-2|0-900']) assert.strictEqual(E.leerResultado(t), null, 'fuera de la cota: ' + t);
  bien('tantos con cota: la pareja ganadora de 300 a 899 y la perdedora de 0 a 898 en resultado() (300-0 y 899-898 pasan; 299 en la ganadora, 900, 899 en la perdedora y 9999 no); leerResultado() sigue leyendo de 0 a 899 / 0 a 898');

  assert.strictEqual(E.TEXTO_TANTOS, 'Resultado incorrecto. La pareja ganadora puede tener de 300 a 899 tantos y la que pierde de 0 a 898 tantos.', 'el texto exacto sale de un solo sitio, para la pantalla y el panel');

  // --- marca y sobre ---
  // K_env es una clave ALEATORIA por campeonato (datos/<id>/envios.json), no sale de la clave de la web: aquí, 32 bytes al azar.
  const kBytes = crypto.randomBytes(32), t = 'sp-prueba-abcd', k = await E.claves(new Uint8Array(kBytes)), k2 = await E.claves(new Uint8Array(crypto.randomBytes(32)));
  const sello = cripto.aB64url(crypto.randomBytes(16));
  const res = 'J|2-1|640-590';
  const m = await E.marca(k, t, 3, 'B', '7', res);
  assert(cripto.esB64url16(m), 'la marca es de 16 bytes en base64url (22 caracteres)');
  // HMAC-SHA-256 con K_env tal cual (sin derivar nada), primeros 16 bytes
  const kEnv = kBytes;
  assert.strictEqual(m, crypto.createHmac('sha256', kEnv).update(`m|${t}|3|B|7|${res}`).digest().subarray(0, 16).toString('base64url'));
  assert.notStrictEqual(m, await E.marca(k, t, 3, 'A', '7', res), 'el grupo entra en la marca');
  assert.notStrictEqual(m, await E.marca(k, t, 4, 'B', '7', res), 'la jornada entra en la marca');
  assert.notStrictEqual(m, await E.marca(k, t, 3, 'B', '8', res), 'la mesa entra en la marca');
  assert.notStrictEqual(m, await E.marca(k, 'sp-prueba-otro', 3, 'B', '7', res), 'el campeonato entra en la marca');
  assert.notStrictEqual(m, await E.marca(k2, t, 3, 'B', '7', res), 'otra clave, otra marca');
  const s = await E.sobre(k, t, 3, 'B', '7', sello, res);
  assert.deepStrictEqual(Object.keys(s).sort(), ['ct', 'iv', 'v']);
  assert(s.v === 1 && /^[A-Za-z0-9+/]{16}$/.test(s.iv) && /^[A-Za-z0-9+/]+={0,2}$/.test(s.ct) && s.ct.length % 4 === 0 && s.ct.length >= 24);   // lo que exige el servidor (jugador.js)
  assert(Buffer.byteLength(JSON.stringify(s)) <= 1024, 'cabe en 1 KB');
  const d = crypto.createDecipheriv('aes-256-gcm', kEnv, Buffer.from(s.iv, 'base64')), c = Buffer.from(s.ct, 'base64');   // se abre con AES-GCM normal y el AAD del servidor
  d.setAAD(Buffer.from(`${t}|3|B|7|${sello}`)); d.setAuthTag(c.subarray(c.length - 16));
  const claro = Buffer.concat([d.update(c.subarray(0, c.length - 16)), d.final()]).toString();
  assert.strictEqual(claro, res.padEnd(32, ' '), 'M2: el texto se rellena con espacios hasta 32 bytes antes de cifrar'); assert.strictEqual(c.length, 32 + 16);
  assert.strictEqual(await E.abrir(k, s, m, t, 3, 'B', '7', sello), res);
  assert.notStrictEqual(JSON.stringify(await E.sobre(k, t, 3, 'B', '7', sello, res)), JSON.stringify(s), 'un IV nuevo en cada envío');
  bien('la marca y el sobre siguen API.md: HMAC y AES-GCM con K_env (la clave aleatoria del campeonato), AAD t|j|grupo|mesa|sello y forma que acepta el servidor');
  for (const [nombre, f] of [['otra jornada', () => E.abrir(k, s, m, t, 4, 'B', '7', sello)], ['otro grupo', () => E.abrir(k, s, m, t, 3, 'A', '7', sello)], ['otra mesa', () => E.abrir(k, s, m, t, 3, 'B', '8', sello)],
    ['otro sello', () => E.abrir(k, s, m, t, 3, 'B', '7', cripto.aB64url(crypto.randomBytes(16)))], ['otra clave', () => E.abrir(k2, s, m, t, 3, 'B', '7', sello)],
    ['otra marca', async () => E.abrir(k, s, await E.marca(k, t, 3, 'B', '7', 'J|2-0|1-1'), t, 3, 'B', '7', sello)], ['sobre roto', () => E.abrir(k, { v: 1, iv: s.iv, ct: s.ct.slice(0, -4) + 'AAAA' }, m, t, 3, 'B', '7', sello)]]) {
    assert.strictEqual(await f(), null, nombre);
  }
  const falso = await E.sobre(k, t, 3, 'B', '7', sello, 'J|2-1|nada');   // un sobre bueno con un resultado que no es canónico tampoco se abre
  assert.strictEqual(await E.abrir(k, falso, await E.marca(k, t, 3, 'B', '7', 'J|2-1|nada'), t, 3, 'B', '7', sello), null);
  bien('un sobre no se abre con otra jornada, grupo, mesa, sello, clave ni marca, ni si está roto o no lleva un resultado canónico');

  // --- I1: K_env sale de datos/<id>/envios.json (aleatoria por campeonato), nunca de la clave de la web ---
  const CK = require('./cripto_prueba.cjs');
  const archivo = (webKey, contenido) => CK.cifrar(webKey, typeof contenido === 'string' ? contenido : JSON.stringify(contenido));   // lo que habría en el repositorio: un sobre cifrado con la clave de la web
  const leerCon = (webKey, sobreArchivo) => async () => JSON.parse(CK.descifrar(webKey, sobreArchivo).toString('utf8'));       // lo que hace web.js: descifrar con la clave de la web y JSON.parse
  const webA = crypto.randomBytes(32), webB = crypto.randomBytes(32), kAleatoria = crypto.randomBytes(32);
  const bueno32 = { version: 1, k_env: kAleatoria.toString('base64url') };
  const kLeida = await E.claveEnvios(leerCon(webA, archivo(webA, bueno32)), 'datos/sp-prueba-abcd/envios.json');
  assert(kLeida instanceof Uint8Array && Buffer.from(kLeida).equals(kAleatoria), 'la pantalla lee K_env del archivo');
  const kDespues = await E.claveEnvios(leerCon(webB, archivo(webB, bueno32)), 'datos/sp-prueba-abcd/envios.json');   // la mesa cambia la contraseña de la web y recifra el archivo
  const kA = await E.claves(kLeida), kB = await E.claves(kDespues), sA = await E.sobre(kA, t, 3, 'B', '7', sello, res);
  assert.strictEqual(await E.marca(kA, t, 3, 'B', '7', res), await E.marca(kB, t, 3, 'B', '7', res), 'la misma marca antes y después de cambiar la contraseña de la web');
  assert.strictEqual(await E.abrir(kB, sA, await E.marca(kA, t, 3, 'B', '7', res), t, 3, 'B', '7', sello), res, 'un sobre de antes se abre con la clave de después');
  const dañados = [['no hay archivo', async () => { throw new Error('datos/x/envios.json 404'); }], ['no descifra con esta clave', async () => { throw new Error('no descifra'); }],
    ['no es un objeto', async () => null], ['es una lista', async () => [bueno32]], ['es un número', async () => 7], ['sin versión', async () => ({ k_env: bueno32.k_env })], ['otra versión', async () => ({ ...bueno32, version: 2 })],
    ['versión en texto', async () => ({ ...bueno32, version: '1' })], ['sin k_env', async () => ({ version: 1 })], ['k_env no es texto', async () => ({ version: 1, k_env: { toString: 1 } })],
    ['k_env de 31 bytes', async () => ({ version: 1, k_env: crypto.randomBytes(31).toString('base64url') })], ['k_env de 33 bytes', async () => ({ version: 1, k_env: crypto.randomBytes(33).toString('base64url') })],
    ['k_env con letras que no son base64url', async () => ({ version: 1, k_env: '*'.repeat(43) })], ['k_env con relleno', async () => ({ version: 1, k_env: kAleatoria.toString('base64') })], ['k_env vacía', async () => ({ version: 1, k_env: '' })]];
  for (const [nombre, leer] of dañados) assert.strictEqual(await E.claveEnvios(leer, 'x'), null, 'archivo dañado o ausente (' + nombre + '): no hay clave');
  assert.strictEqual(await E.claveEnvios(leerCon(webB, archivo(webA, bueno32)), 'x'), null, 'un archivo cifrado con otra clave de la web tampoco vale');
  assert.strictEqual(await E.claveEnvios(leerCon(webA, archivo(webA, 'esto no es json')), 'x'), null, 'ni uno que no sea JSON');
  for (const mala of [null, undefined, new Uint8Array(31), new Uint8Array(33), 'x'.repeat(32)]) await assert.rejects(() => E.claves(mala), 'claves() solo acepta los 32 bytes de K_env (un Uint8Array)');
  const codigoFuente = fs.readFileSync(path.join(__dirname, '../assets/envios.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(!/HKDF|deriveBits|deriveKey|PBKDF2|det\.clave|claveWeb/.test(codigoFuente), 'envios.js no deriva nada de la clave de la web ni la recibe');
  const web = fs.readFileSync(path.join(__dirname, '../assets/web.js'), 'utf8');
  assert(!/resultado-listo[^\n]*clave: CLAVE/.test(web), 'web.js no le pasa a la pantalla del jugador la clave de la web');
  bien('K_env sale de envios.json (aleatoria, versión 1, 32 bytes en base64url): cambiar la contraseña de la web y recifrar el archivo no cambia marcas ni sobres; sin archivo, dañado o de otra clave no hay clave; la clave de la web ya no entra en ninguna derivación');

  // --- I2: «No se ha jugado» (NO-JUGADA, el mismo texto para los dos lados, como en intermediario/test/estados.test.js) ---
  assert.strictEqual(E.NO_JUGADA, 'NO-JUGADA');
  assert.deepStrictEqual(E.leerResultado('NO-JUGADA'), { noJugada: true });
  for (const x of ['no-jugada', 'NO-JUGADA ', ' NO-JUGADA', 'NO-JUGADA|1', 'NO JUGADA', 'NOJUGADA', 'J|NO-JUGADA']) assert.strictEqual(E.leerResultado(x), null, x);
  const mNo = await E.marca(k, t, 3, 'B', '7', E.NO_JUGADA);
  assert.strictEqual(mNo, crypto.createHmac('sha256', kEnv).update(`m|${t}|3|B|7|NO-JUGADA`).digest().subarray(0, 16).toString('base64url'), 'se sella igual que en intermediario/test/ayuda.js: HMAC de «m|t|j|grupo|mesa|NO-JUGADA»');
  assert.notStrictEqual(mNo, await E.marca(k, t, 3, 'B', '7', res), 'no coincide con un resultado');
  assert.notStrictEqual(mNo, await E.marca(k, t, 3, 'A', '7', E.NO_JUGADA), 'sigue atada a su mesa');
  const sNo = await E.sobre(k, t, 3, 'B', '7', sello, E.NO_JUGADA);
  assert.strictEqual(await E.abrir(k, sNo, mNo, t, 3, 'B', '7', sello), 'NO-JUGADA', 'el sobre de «no se ha jugado» se abre');
  assert.strictEqual(await E.abrir(k, sNo, m, t, 3, 'B', '7', sello), null, 'y no con la marca de un resultado');
  bien('«No se ha jugado»: NO-JUGADA se lee, se sella y se abre como en el servidor; no coincide con un resultado ni con otra mesa; variantes (minúsculas, espacios, con otra cosa) no se leen');

  // --- M2: todos los sobres miden igual (no se nota por el tamaño si es un resultado o «no se ha jugado») y lo cifrado sin relleno sigue abriéndose ---
  const tamanos = new Set(); for (const r of ['J|2-0|0-0', 'J|2-1|899-898', 'J|1-2|898-899', 'NO-JUGADA']) tamanos.add((await E.sobre(k, t, 3, 'B', '7', sello, r)).ct.length);
  assert.deepStrictEqual([...tamanos], [64], 'el sobre de cualquier resultado y el de NO-JUGADA tienen el mismo tamaño');
  const viejo = (() => { const iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', kEnv, iv); ci.setAAD(Buffer.from(`${t}|3|B|7|${sello}`)); const ct = Buffer.concat([ci.update(res), ci.final(), ci.getAuthTag()]); return { v: 1, iv: iv.toString('base64'), ct: ct.toString('base64') }; })();
  assert.strictEqual(await E.abrir(k, viejo, m, t, 3, 'B', '7', sello), res, 'un sobre cifrado antes, sin relleno, se sigue abriendo');
  const conBasura = (() => { const iv = crypto.randomBytes(12), ci = crypto.createCipheriv('aes-256-gcm', kEnv, iv); ci.setAAD(Buffer.from(`${t}|3|B|7|${sello}`)); const ct = Buffer.concat([ci.update(res + '  x'), ci.final(), ci.getAuthTag()]); return { v: 1, iv: iv.toString('base64'), ct: ct.toString('base64') }; })();
  assert.strictEqual(await E.abrir(k, conBasura, m, t, 3, 'B', '7', sello), null, 'el relleno solo son espacios al final: otra cosa no se abre');
  bien('sobres con relleno a 32 bytes: el mismo tamaño para todo; abrir() lo quita; un sobre sin relleno (de antes) se sigue abriendo');

  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.stack.split('\n').slice(0, 8).join('\n')); process.exit(1); });
