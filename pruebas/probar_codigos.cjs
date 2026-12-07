// assets/codigos.js sin navegador: el generador de códigos de envío, el sello de una persona y el alcance de una regeneración.
// Todo inventado: ninguna persona, licencia ni código reales. El servidor (intermediario/src) se importa solo para comparar su cálculo con el del generador; no se llama a ninguna red.
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const C = require('../assets/codigos.js');
const E = require('../assets/envios.js');
const P = require('../assets/persona.js');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

(async () => {
  const srv = await import(pathToFileURL(path.join(__dirname, '../intermediario/src/codigo.js')).href);
  const cripto = await import(pathToFileURL(path.join(__dirname, '../intermediario/src/cripto.js')).href);

  // --- B: el lote ---
  const lote = C.lote(5000);
  assert.strictEqual(lote.length, 5000);
  assert.strictEqual(new Set(lote).size, 5000, 'sin repeticiones dentro del lote');
  for (const c of lote) {
    assert(/^[A-HJKMNP-Z]{2}\d{4}$/.test(c), c);
    assert(!/[ILOÑ]/.test(c), 'sin I, L, O ni Ñ: ' + c);
    assert(srv.esCodigo(c), 'el servidor lo da por bueno: ' + c);            // la cifra de control cuadra con la que valida el Worker
    assert(E.esCodigo(c), 'y el navegador del jugador también: ' + c);
    assert.strictEqual(srv.normalizar(c.toLowerCase()), c, 'las minúsculas valen');
    assert(+c[5] <= 9 && c.length === 6);
  }
  assert.strictEqual(C.LETRAS, srv.LETRAS, 'mismo alfabeto que el servidor');
  bien('5000 códigos: sin repetir, 2 letras y 4 cifras, sin I, L, O ni Ñ, y la cifra de control la dan por buena el Worker y la pantalla del jugador');

  // lo que acepta el servidor y lo que acepta el generador es lo mismo, con cualquier texto de la forma de un código
  for (let i = 0; i < 20000; i++) {
    const t = srv.LETRAS[crypto.randomInt(23)] + srv.LETRAS[crypto.randomInt(23)] + String(crypto.randomInt(10000)).padStart(4, '0');
    assert.strictEqual(C.esCodigo(t), srv.esCodigo(t), t);
  }
  for (const t of ['', 'AB123', 'AI1234', 'AÑ1234', null, undefined, 7, {}]) assert.strictEqual(C.esCodigo(t), false, String(t));
  bien('20000 textos con forma de código: el generador y el servidor aceptan y rechazan exactamente los mismos');

  // sin repetir los activos que se le pasan (en cualquier forma de escribirlos), y sin repetir entre lotes sucesivos si se van pasando
  const activos = C.lote(3000);
  const escritos = activos.map((c, i) => (i % 3 === 0 ? c.toLowerCase() : i % 3 === 1 ? `${c.slice(0, 2)}-${c.slice(2)}` : ` ${c} `));
  const nuevos = C.lote(5000, { activos: escritos });
  assert.strictEqual(new Set(nuevos).size, 5000);
  const ya = new Set(activos);
  for (const c of nuevos) assert(!ya.has(c), 'repite un activo: ' + c);
  const antes = new Set([...activos, ...nuevos]), mas = C.lote(2000, { activos: [...antes] });
  for (const c of mas) assert(!antes.has(c), 'repite un código de antes');
  assert.deepStrictEqual(C.lote(0), []);
  assert.strictEqual(C.lote(10, { activos: ['no es un código', 5, null, '', 'AB12'] }).length, 10, 'lo que no es un código en la lista de activos se ignora');
  for (const n of [-1, 1.5, '3', NaN, 50001, undefined, null]) assert.throws(() => C.lote(n), RangeError, String(n));
  bien('un lote no repite los códigos activos que se le pasan (en mayúsculas, minúsculas, con guion o con espacios); los textos que no son códigos se ignoran; una cantidad rara se rechaza');

  // sin sesgo: con los 256 valores posibles de un byte una sola vez, cada resultado sale exactamente igual de veces (se descartan los bytes que no caben en un múltiplo)
  for (const n of [23, 10]) {
    let siguiente = 0;
    const relleno = (u) => { for (let i = 0; i < u.length; i++) u[i] = siguiente++ & 255; };
    const azar = C.azar(relleno), veces = new Array(n).fill(0), cuantas = Math.floor(256 / n) * n;
    for (let i = 0; i < cuantas; i++) veces[azar(n)]++;
    assert(veces.every((v) => v === Math.floor(256 / n)), `n=${n}: ${veces}`);
  }
  // los bytes que no caben en un múltiplo se descartan (si no, los primeros resultados saldrían más a menudo): 253 a 255 con 23 posibles, 250 a 255 con 10
  const deLista = (bytes) => { let i = 0; return C.azar((u) => { for (let k = 0; k < u.length; k++) u[k] = bytes[i++ % bytes.length]; }); };
  assert.strictEqual(deLista([255, 254, 253, 252])(23), 252 % 23, '253, 254 y 255 se descartan con 23');
  assert.strictEqual(deLista([255, 254, 253, 252])(23), 22, 'y el siguiente vale');
  assert.strictEqual(deLista([255, 250, 251, 249])(10), 9, '250 a 255 se descartan con 10');
  assert.strictEqual(deLista([252, 7])(23), 252 % 23); assert.strictEqual(deLista([249])(10), 9, 'el último que cabe, vale');
  // y el lote usa lo que se le da como fuente (aquí, una fuente fija y trucada: todo ceros acaba en el único código posible, así que pide más y falla en vez de repetir)
  const cero = (u) => u.fill(0);
  assert.throws(() => C.lote(2, { relleno: cero }), /fuente de azar/, 'una fuente que no varía no puede dar dos códigos distintos');
  const fuente = fs.readFileSync(path.join(__dirname, '../assets/codigos.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert(/crypto\.getRandomValues/.test(fuente) && !/Math\.random/.test(fuente), 'usa crypto.getRandomValues y nunca Math.random');
  assert(!/\brequire\(|\bimport\b|fetch\(|localStorage|sessionStorage|document\.cookie|XMLHttpRequest/.test(fuente), 'sin dependencias, sin red ni almacenamiento');
  // la distribución real: la primera letra y cada cifra, a partes casi iguales (cota holgada: solo caza un sesgo gordo)
  const muestra = C.lote(40000), letra = {}, cifra = {};
  for (const c of muestra) { letra[c[0]] = (letra[c[0]] || 0) + 1; cifra[c[4]] = (cifra[c[4]] || 0) + 1; }
  for (const l of srv.LETRAS) assert(letra[l] > 40000 / 23 * 0.85 && letra[l] < 40000 / 23 * 1.15, 'letra ' + l + ': ' + letra[l]);
  for (const d of '0123456789') assert(cifra[d] > 4000 * 0.9 && cifra[d] < 4000 * 1.1, 'cifra ' + d + ': ' + cifra[d]);
  bien('sin sesgo: con una fuente que da cada byte una vez, cada resultado sale las mismas veces (descartando el resto); usa crypto.getRandomValues, no Math.random; una fuente que no varía no hace un bucle eterno');

  // --- B: el sello de una persona ---
  const kEnv = new Uint8Array(crypto.randomBytes(32)), t1 = 'sp-prueba-abcd', t2 = 'sp-prueba-wxyz';
  const persona = P.nuevo();
  const s1 = await C.sello(kEnv, t1, persona);
  assert(cripto.esB64url16(s1), 'un sello son 16 bytes en base64url (22 caracteres)');
  assert.strictEqual(s1, crypto.createHmac('sha256', Buffer.from(kEnv)).update(`s|${t1}|${persona}`).digest().subarray(0, 16).toString('base64url'), 'HMAC(K_env, "s|"+t+"|"+códigoPersona)[0..16], como dice API.md');
  assert.strictEqual(await C.sello(kEnv, t1, persona), s1, 'el mismo sello cada vez');
  assert.strictEqual(await C.sello(kEnv, t1, persona.toLowerCase()), s1, 'minúsculas');
  assert.strictEqual(await C.sello(kEnv, t1, P.mostrar(persona)), s1, 'con guiones, como lo muestra la web');
  assert.strictEqual(await C.sello(kEnv, t1, ` ${persona.slice(0, 4)} ${persona.slice(4)} `), s1, 'con espacios');
  const s2 = await C.sello(kEnv, t2, persona);
  assert.notStrictEqual(s1, s2, 'la misma persona en dos campeonatos da sellos distintos');
  assert.notStrictEqual(await C.sello(new Uint8Array(crypto.randomBytes(32)), t1, persona), s1, 'con otra clave de envíos, otro sello');
  assert.notStrictEqual(await C.sello(kEnv, t1, P.nuevo()), s1, 'otra persona, otro sello');
  const clave = await C.claveSellos(kEnv);
  assert.strictEqual(await C.sello(clave, t1, persona), s1, 'también con la clave ya importada (para hacer muchos seguidos)');
  for (let i = 0; i < 300; i++) { const p = P.nuevo(); assert.strictEqual(await C.sello(kEnv, t1, p), await C.sello(clave, t1, p)); assert.notStrictEqual(await C.sello(clave, t1, p), await C.sello(clave, t2, p)); }
  // lo que no es un código de persona no tiene sello (y no se inventa uno)
  const malo = persona.slice(0, 8) + P.ALFABETO[(P.ALFABETO.indexOf(persona[8]) + 1) % 31];
  assert(!P.esCodigo(malo));
  for (const x of ['', 'ABC', malo, 'XXXXXXXXX', persona + 'A', 'AB12', null, undefined, 5, {}]) assert.strictEqual(await C.sello(kEnv, t1, x), null, String(x));
  for (const x of ['', 'AB', 'Sp-Prueba', 'sp prueba', 'a'.repeat(61), null, undefined, 3]) await assert.rejects(() => C.sello(kEnv, x, persona), x === undefined ? /campeonato/ : /campeonato/, 'campeonato no válido: ' + String(x));
  for (const k of [null, undefined, new Uint8Array(31), new Uint8Array(33), 'x'.repeat(32), Buffer.alloc(0)]) await assert.rejects(() => C.sello(k, t1, persona), /clave/, 'clave que no vale');
  for (let i = 0; i < 20000; i++) {   // lo que vale como código de persona aquí vale en persona.js y al revés
    const s = Array.from({ length: 9 }, () => P.ALFABETO[crypto.randomInt(31)]).join('');
    assert.strictEqual(C.esPersona(s), P.esCodigo(s), s);
  }
  bien('el sello es HMAC(K_env, "s|"+t+"|"+códigoPersona)[0..16] en base64url (como API.md); vale con minúsculas, guiones y espacios; otro campeonato, otra clave u otra persona dan otro sello; un código de persona que no vale no tiene sello');

  // --- C: el alcance de una regeneración ---
  const p = {}, gen = () => { let c; do c = P.nuevo(); while (Object.values(p).includes(c)); return c; };
  for (const k of ['11', '12', '21', '22', '31', '41', '42', '51', '52', '62', '71', '72']) p[k] = gen();
  const parejas = {
    1: [p[11], p[12]], 2: [p[21], p[22]],
    3: [p[31], null],                                // un jugador sin código de persona
    4: [malo, p[42]],                                // un código que no vale: tampoco entra
    5: [p[51], p[52]],                               // no juega en la jornada (descansa)
    6: [null, p[62]],                                // sin identificar y sin mesa
    7: [p[71].toLowerCase(), P.mostrar(p[72])],      // escritos de otra forma: valen
  };
  const mesas = [
    { grupo: 'A', mesa: '1', izq: [1], dcha: [2] },
    { grupo: 'A', mesa: '2', izq: [3], dcha: [4] },
    { grupo: 'B', mesa: '1', izq: [7], dcha: [99] },  // una pareja que no está en la lista de parejas
  ];
  const mapa = new Map();
  for (const l of Object.values(parejas)) for (const x of l) { const n = P.normalizar(x || ''); if (n) mapa.set(n, await C.sello(kEnv, t1, n)); }
  const selloDe = (x) => mapa.get(x);
  const copia = JSON.stringify({ parejas, mesas });
  const a = C.alcances({ parejas, mesas }, selloDe);
  assert.strictEqual(JSON.stringify({ parejas, mesas }), copia, 'no cambia lo que se le pasa');
  const s = (k) => mapa.get(p[k]);
  assert.deepStrictEqual(a.campeonato, [s(11), s(12), s(21), s(22), s(31), s(42), s(51), s(52), s(62), s(71), s(72)], 'todos los del campeonato, en el orden de las parejas, cada uno una vez');
  assert.deepStrictEqual(a.mesas, { 'A|1': [s(11), s(12), s(21), s(22)], 'A|2': [s(31), s(42)], 'B|1': [s(71), s(72)] }, 'los de cada mesa de la jornada abierta');
  assert.deepStrictEqual(a.parejas, { 1: [s(11), s(12)], 2: [s(21), s(22)], 3: [s(31)], 4: [s(42)], 5: [s(51), s(52)], 6: [s(62)], 7: [s(71), s(72)] }, 'los de cada pareja');
  assert.deepStrictEqual(a.jugadores, Object.fromEntries(['11', '12', '21', '22', '31', '42', '51', '52', '62', '71', '72'].map((k) => [p[k], s(k)])), 'uno solo: por su código de persona');
  assert.deepStrictEqual(a.sinIdentificar, [
    { pareja: '3', puesto: 2, grupo: 'A', mesa: '2' },
    { pareja: '4', puesto: 1, grupo: 'A', mesa: '2' },
    { pareja: '6', puesto: 1, grupo: null, mesa: null },
    { pareja: '99', puesto: null, grupo: 'B', mesa: '1' },
  ], 'sin identificar: el jugador sin código, el código que no vale, el que no juega y la pareja que no está en la lista');
  for (const lista of [a.campeonato, ...Object.values(a.mesas), ...Object.values(a.parejas)]) { assert(lista.every((x) => cripto.esB64url16(x))); assert.strictEqual(new Set(lista).size, lista.length); }
  const enSin = new Set(a.sinIdentificar.map((x) => x.pareja + '|' + x.puesto));
  assert(!a.campeonato.includes(undefined) && !a.campeonato.includes(null), 'ningún sin identificar se cuela como sello');
  assert(enSin.has('3|2') && !a.parejas[3].includes(undefined));
  // una persona repetida (en dos parejas, o dos veces en la lista) sale una sola vez
  const rep = C.alcances({ parejas: { 1: [p[11], p[12]], 2: [p[11], p[21]] }, mesas: [{ grupo: 'A', mesa: '1', izq: [1], dcha: [2] }] }, selloDe);
  assert.deepStrictEqual(rep.campeonato, [s(11), s(12), s(21)]); assert.deepStrictEqual(rep.mesas['A|1'], [s(11), s(12), s(21)]);
  // sin jornada abierta (sin mesas), o sin parejas
  assert.deepStrictEqual(C.alcances({ parejas, mesas: [] }, selloDe).mesas, {});
  assert.deepStrictEqual(C.alcances({ parejas: {}, mesas: [] }, selloDe), { campeonato: [], mesas: {}, parejas: {}, jugadores: {}, sinIdentificar: [] });
  // si el sello no se puede calcular (la función no lo da), tampoco entra
  const sinSello = C.alcances({ parejas: { 1: [p[11], p[12]] }, mesas: [] }, (x) => (x === p[11] ? undefined : mapa.get(x)));
  assert.deepStrictEqual(sinSello.campeonato, [s(12)]); assert.deepStrictEqual(sinSello.sinIdentificar, [{ pareja: '1', puesto: 1, grupo: null, mesa: null }]);
  // entradas rotas
  for (const malo2 of [null, undefined, {}, { parejas: [] }, { parejas: {}, mesas: {} }, { parejas: { 1: 'x' }, mesas: [] }, { parejas: {}, mesas: [{ grupo: 'A' }] }]) assert.throws(() => C.alcances(malo2, selloDe), TypeError, JSON.stringify(malo2));
  assert.throws(() => C.alcances({ parejas: {}, mesas: [] }, null), TypeError);
  bien('alcance: todos los del campeonato, los de cada mesa de la jornada abierta, los de cada pareja y uno solo; el jugador sin código de persona, el código que no vale y la pareja que no está en la lista no entran y salen aparte como «sin identificar» (con su mesa si la tienen); sin repetidos y sin tocar lo que se le pasa');

  // --- el puente con el Worker: lo que sale del generador entra tal cual en POST /codigos (misma forma que valida registrarCodigos) ---
  const sellosLista = await Promise.all(lote.slice(0, 5).map(async (c, i) => ({ codigo: c, sello: await C.sello(kEnv, t1, P.nuevo()) })));
  for (const x of sellosLista) assert(srv.normalizar(x.codigo) === x.codigo && cripto.esB64url16(x.sello));
  bien('cada par {codigo, sello} cumple lo que exige POST /codigos del Worker (código con cifra buena y sello canónico de 16 bytes)');

  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.stack.split('\n').slice(0, 8).join('\n')); process.exit(1); });
