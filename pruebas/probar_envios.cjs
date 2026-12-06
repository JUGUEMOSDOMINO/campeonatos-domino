// assets/envios.js sin navegador: el código personal (cifra de control, igual que el del servidor), el resultado canónico, la marca y el sobre.
// Todo inventado. El servidor (intermediario/src) se importa solo para comparar su cálculo con el del navegador; no se llama a ninguna red.
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const E = require('../assets/envios.js');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

(async () => {
  const srv = await import(pathToFileURL(path.join(__dirname, '../intermediario/src/codigo.js')).href);
  const cripto = await import(pathToFileURL(path.join(__dirname, '../intermediario/src/cripto.js')).href);

  // --- la cifra de control ---
  for (let i = 0; i < 3000; i++) {
    const c = srv.nuevo();
    assert(E.esCodigo(c) && E.normalizar(c) === c && E.normalizar(c.toLowerCase()) === c, c);
    assert.strictEqual(E.normalizar(` ${c.slice(0, 2).toLowerCase()}-${c.slice(2)} `), c, 'espacios, guion y minúsculas');
  }
  bien('3000 códigos del servidor: todos valen en el navegador, también en minúsculas y con espacios o guion');
  const letras = srv.LETRAS; assert.strictEqual(E.LETRAS, letras);
  let malos = 0;
  for (let i = 0; i < 20000; i++) {   // lo que vale aquí vale en el servidor y al revés, con cualquier texto de la forma de un código
    const t = letras[crypto.randomInt(23)] + letras[crypto.randomInt(23)] + String(crypto.randomInt(10000)).padStart(4, '0');
    assert.strictEqual(E.esCodigo(t), srv.esCodigo(t), t); if (!E.esCodigo(t)) malos++;
  }
  assert(malos > 15000, 'la mayoría de los códigos al azar no pasan la cifra de control');
  bien('20000 textos con forma de código: el navegador y el servidor aceptan y rechazan exactamente los mismos');
  const bueno = srv.nuevo();
  for (let i = 2; i < 6; i++) for (const d of '0123456789') {   // cambiar una cifra siempre se nota
    if (d !== bueno[i]) assert(!E.esCodigo(bueno.slice(0, i) + d + bueno.slice(i + 1)), `${bueno} con ${d} en la posición ${i + 1}`);
  }
  for (const t of ['', 'AB123', 'AB12345', 'A11234', 'AI1234', 'AL1234', 'AO1234', 'AÑ1234', '123456', 'ABCDEF', null, undefined, 12, 'x'.repeat(41), bueno + 'x']) assert.strictEqual(E.normalizar(t), null, String(t));
  assert.strictEqual(E.normalizar(' '.repeat(50) + bueno), null, 'más de 40 caracteres, igual que en el servidor');
  bien('una cifra cambiada, letras prohibidas (I, L, O, Ñ), otra longitud y entradas que no son texto: todo se rechaza');

  // --- el resultado ---
  assert.strictEqual(E.resultado('2-1', 640, 590), 'J|2-1|640-590');
  for (const [p, a, b] of [['3-0', 1, 1], ['2-2', 1, 1], ['2-1', -1, 1], ['2-1', 1.5, 1], ['2-1', 10000, 1], ['2-1', '5', 1], [undefined, 1, 1]]) assert.strictEqual(E.resultado(p, a, b), null, [p, a, b].join());
  assert.deepStrictEqual(E.leerResultado('J|1-2|0-9999'), { partidas: [1, 2], tantos: [0, 9999] });
  for (const t of ['J|3-0|1-1', 'J|2-1|1', 'J|2-1|1-1 ', 'j|2-1|1-1', 'J|2-1|12345-1', '', null]) assert.strictEqual(E.leerResultado(t), null, String(t));
  bien('resultado canónico J|partidas|tantos: solo 2-0, 2-1, 1-2 y 0-2 y tantos de 0 a 9999; lo demás, null');

  // --- marca y sobre ---
  const web = crypto.randomBytes(32), t = 'sp-prueba-abcd', k = await E.claves(new Uint8Array(web), t), k2 = await E.claves(new Uint8Array(web), 'sp-prueba-otro');
  const sello = cripto.aB64url(crypto.randomBytes(16));
  const res = 'J|2-1|640-590';
  const m = await E.marca(k, t, 3, 'B', '7', res);
  assert(cripto.esB64url16(m), 'la marca es de 16 bytes en base64url (22 caracteres)');
  // K_env = HKDF-SHA-256(clave de la web, sal «tumesa-envios-v1», info «envios|t»), HMAC con esa clave, primeros 16 bytes
  const kEnv = Buffer.from(crypto.hkdfSync('sha256', web, 'tumesa-envios-v1', 'envios|' + t, 32));
  assert.strictEqual(m, crypto.createHmac('sha256', kEnv).update(`m|${t}|3|B|7|${res}`).digest().subarray(0, 16).toString('base64url'));
  assert.notStrictEqual(m, await E.marca(k, t, 3, 'A', '7', res), 'el grupo entra en la marca');
  assert.notStrictEqual(m, await E.marca(k, t, 4, 'B', '7', res), 'la jornada entra en la marca');
  assert.notStrictEqual(m, await E.marca(k, t, 3, 'B', '8', res), 'la mesa entra en la marca');
  assert.notStrictEqual(m, await E.marca(k2, t, 3, 'B', '7', res), 'el campeonato entra en la clave');
  const s = await E.sobre(k, t, 3, 'B', '7', sello, res);
  assert.deepStrictEqual(Object.keys(s).sort(), ['ct', 'iv', 'v']);
  assert(s.v === 1 && /^[A-Za-z0-9+/]{16}$/.test(s.iv) && /^[A-Za-z0-9+/]+={0,2}$/.test(s.ct) && s.ct.length % 4 === 0 && s.ct.length >= 24);   // lo que exige el servidor (jugador.js)
  assert(Buffer.byteLength(JSON.stringify(s)) <= 1024, 'cabe en 1 KB');
  const d = crypto.createDecipheriv('aes-256-gcm', kEnv, Buffer.from(s.iv, 'base64')), c = Buffer.from(s.ct, 'base64');   // se abre con AES-GCM normal y el AAD del servidor
  d.setAAD(Buffer.from(`${t}|3|B|7|${sello}`)); d.setAuthTag(c.subarray(c.length - 16));
  assert.strictEqual(Buffer.concat([d.update(c.subarray(0, c.length - 16)), d.final()]).toString(), res);
  assert.strictEqual(await E.abrir(k, s, m, t, 3, 'B', '7', sello), res);
  assert.notStrictEqual(JSON.stringify(await E.sobre(k, t, 3, 'B', '7', sello, res)), JSON.stringify(s), 'un IV nuevo en cada envío');
  bien('la marca y el sobre siguen API.md: HMAC y AES-GCM con K_env derivada de la clave de la web, AAD t|j|grupo|mesa|sello y forma que acepta el servidor');
  for (const [nombre, f] of [['otra jornada', () => E.abrir(k, s, m, t, 4, 'B', '7', sello)], ['otro grupo', () => E.abrir(k, s, m, t, 3, 'A', '7', sello)], ['otra mesa', () => E.abrir(k, s, m, t, 3, 'B', '8', sello)],
    ['otro sello', () => E.abrir(k, s, m, t, 3, 'B', '7', cripto.aB64url(crypto.randomBytes(16)))], ['otra clave', () => E.abrir(k2, s, m, t, 3, 'B', '7', sello)],
    ['otra marca', async () => E.abrir(k, s, await E.marca(k, t, 3, 'B', '7', 'J|2-0|1-1'), t, 3, 'B', '7', sello)], ['sobre roto', () => E.abrir(k, { v: 1, iv: s.iv, ct: s.ct.slice(0, -4) + 'AAAA' }, m, t, 3, 'B', '7', sello)]]) {
    assert.strictEqual(await f(), null, nombre);
  }
  const falso = await E.sobre(k, t, 3, 'B', '7', sello, 'J|2-1|nada');   // un sobre bueno con un resultado que no es canónico tampoco se abre
  assert.strictEqual(await E.abrir(k, falso, await E.marca(k, t, 3, 'B', '7', 'J|2-1|nada'), t, 3, 'B', '7', sello), null);
  bien('un sobre no se abre con otra jornada, grupo, mesa, sello, clave ni marca, ni si está roto o no lleva un resultado canónico');

  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.stack.split('\n').slice(0, 8).join('\n')); process.exit(1); });
