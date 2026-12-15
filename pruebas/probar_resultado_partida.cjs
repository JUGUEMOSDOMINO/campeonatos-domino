// resultado.html con un campeonato de PAREJAS de los sábados: cada encuentro es UNA sola partida (resultado «P|izq-dcha»), grupos A y B con numeración global de mesas,
// textos con «partida» (nunca «jornada» ni «ronda»), TIEMPO no cierra (los envíos los cierra la mesa de control) y la pantalla espera sola a la siguiente partida.
// Contra un intermediario SIMULADO aquí mismo (page.route): nunca se llama a la red real. Datos inventados; solo las 4 últimas cifras de licencias inventadas.
// Uso: node pruebas/probar_resultado_partida.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const E = require('../assets/envios.js');
const base = process.argv[2] || 'http://localhost:8765';
const T = 'parejas-envios-prueba', SERVIDOR = (/<meta name="intermediario" content="([^"]*)">/.exec(fs.readFileSync(path.join(__dirname, '../resultado.html'), 'utf8')) || [])[1];
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

const NOMBRES = { 1: 'Ferrer-Mas', 2: 'Roig-Sanz', 3: 'Tormo-Ibáñez', 4: 'Llopis-Cano', 5: 'Bosch-Mira', 6: 'Soler-Vidal', 7: 'Pastor-Nadal', 8: 'Grau-Serra' };
// La B sigue la numeración de la A: las mesas 3 y 4 son la 1 y la 2 DEL GRUPO B (mesa_grupo), pero para el Worker y el Excel son la 3 y la 4.
const mesa = (grupo, n, ng, izq, dcha, estado = 'pendiente') => ({ grupo, mesa: n, mesa_grupo: ng, izq: [izq], dcha: [dcha], estado, ausentes: [], p_izq: null, p_dcha: null, t_izq: null, t_dcha: null });
const datos = (j, emp, o = {}) => ({
  version: '1.2', publicado: '2026-12-19T10:00:00Z', jornadas: [], sustituciones: [], clasificacion: [],
  torneo: { id: T, nombre: 'CAMPEONATO DE PAREJAS DE PRUEBA', tipo: 'parejas', temporada: '2026-27', n_jornadas: 8, estado: 'en_juego', hay_b: true, jornada_b: 5, n_b: 4 },
  jornada: { numero: j, completa: false, mesas_pendientes: emp.length, sorteo: null, sin_sortear: false, emparejamiento: null, plazo_desde: null, plazo_hasta: null },
  participantes: Object.entries(NOMBRES).map(([id, corto]) => ({ id: +id, corto, j1_nombre: 'Uno', j1_apellido1: 'Inventado', grupo: +id >= 5 ? 'B' : 'A', zona: null, ret: false, ret_desde: null })),
  emparejamientos: emp, ...o });
const EMP5 = [mesa('A', 1, 1, 1, 2), mesa('A', 2, 2, 3, 4), mesa('B', 3, 1, 5, 6), mesa('B', 4, 2, 7, 8)];
const EMP6 = [mesa('A', 1, 1, 2, 5), mesa('A', 2, 2, 1, 6), mesa('B', 3, 1, 3, 8), mesa('B', 4, 2, 4, 7)];
// Dónde juega cada persona (P1 = pareja 1…) en cada partida: [grupo, mesa, lado]
const SITIO = { 5: { P1: ['A', '1', 'i'], P2: ['A', '1', 'd'], P3: ['A', '2', 'i'], P4: ['A', '2', 'd'], P5: ['B', '3', 'i'], P6: ['B', '3', 'd'], P7: ['B', '4', 'i'], P8: ['B', '4', 'd'] },
  6: { P1: ['A', '2', 'i'], P2: ['A', '1', 'i'], P3: ['B', '3', 'i'], P4: ['B', '4', 'i'], P5: ['A', '1', 'd'], P6: ['A', '2', 'd'], P7: ['B', '4', 'd'], P8: ['B', '3', 'd'] } };

const kEnv = crypto.randomBytes(32), ENVIOS_BUENO = { version: 1, k_env: kEnv.toString('base64url') };
const hmac16 = (t) => crypto.createHmac('sha256', kEnv).update(t).digest().subarray(0, 16).toString('base64url');
const cifras = (n) => String(1000 + 111 * (+n.slice(1)));
const sellos = {};
function mundo() {
  const w = { personas: {}, envios: new Map(), estado: { 5: 'abierta', 6: 'abierta' }, peticiones: [], actual: datos(5, EMP5), actualPedido: 0 };
  for (const n of Object.keys(SITIO[5])) w.personas[n] = { codigo: cifras(n), clave: hmac16(`l|${T}|${cifras(n)}`), sello: sellos[n] || (sellos[n] = crypto.randomBytes(16).toString('base64url')) };
  w.abrirSobre = (e, j) => {
    const c = Buffer.from(e.sobre.ct, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', kEnv, Buffer.from(e.sobre.iv, 'base64'));
    d.setAAD(Buffer.from(`${T}|${j}|${e.grupo}|${e.mesa}|${e.sello}`)); d.setAuthTag(c.subarray(c.length - 16));
    const res = Buffer.concat([d.update(c.subarray(0, c.length - 16)), d.final()]).toString().replace(/ +$/, '');
    assert.strictEqual(hmac16(`m|${T}|${j}|${e.grupo}|${e.mesa}|${res}`), e.marca, 'la marca no recalcula');
    return res;
  };
  w.atender = async (route) => {
    const r = route.request(), cors = { 'access-control-allow-origin': new URL(base).origin, 'access-control-allow-headers': 'Content-Type', 'access-control-allow-methods': 'POST', vary: 'Origin' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, cuerpo) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify(cuerpo) });
    const url = new URL(r.url()), m = new RegExp(`^/v1/t/${T}/j/(\\d+)/(yo|envio)$`).exec(url.pathname);
    assert(m && r.method() === 'POST', 'ruta inesperada: ' + url.pathname);
    const j = +m[1], b = JSON.parse(r.postData());
    w.peticiones.push({ ruta: m[2], j });
    const p = Object.values(w.personas).find((x) => x.clave === b.clave);
    if (!p) return json(401, { error: 'licencia_no_valida' });
    const n = Object.keys(w.personas).find((k) => w.personas[k] === p), [g, mm, lado] = (SITIO[j] || {})[n] || [null, null, null], k = `${j}|${g}|${mm}|${p.sello}`, e = w.envios.get(k);
    if (m[2] === 'yo') return json(200, { jornada: w.estado[j] || 'sin_abrir', sello: p.sello, grupo: g, mesa: mm, lado, envio: e ? { version: e.version, sobre: e.sobre, marca: e.marca, estado: e.estado, motivo: e.motivo, hora: e.hora } : null });
    if (w.estado[j] === 'cerrada') return json(409, { error: 'jornada_cerrada' });
    if (w.estado[j] !== 'abierta') return json(409, { error: 'jornada_no_abierta' });
    if (e) return json(409, { error: 'ya_enviado' });
    const nuevo = { grupo: g, mesa: mm, lado, sello: p.sello, sobre: b.sobre, marca: b.marca, hora: Date.UTC(2026, 11, 19, 10, 30), version: 1, estado: 'revision', motivo: 'falta_pareja' };
    w.visto = { j, g, mm, resultado: w.abrirSobre(nuevo, j) };   // se abre con la clave de envíos y su marca recalcula
    w.envios.set(k, nuevo);
    return json(200, { version: 1, estado: 'revision', motivo: 'falta_pareja', lado });
  };
  return w;
}
async function abrirPagina(b, w, { ancho = 320, reloj = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: 800 } });
  await K.recordarPrueba(ctx);
  const pg = await ctx.newPage(), r = { ctx, pg, malos: [], externas: [] };
  pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && r.malos.push(m.text()));
  pg.on('pageerror', (e) => r.malos.push(e.message));
  pg.on('request', (q) => { const u = new URL(q.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== SERVIDOR) r.externas.push(q.url()); });
  await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  await pg.route(`**/datos/_prueba/${T}/actual.json*`, (rt) => { w.actualPedido++; return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(w.actual))) }); });
  await pg.route(`**/datos/_prueba/${T}/envios.json*`, (rt) => (w.sinEnvios ? rt.fulfill({ status: 404, body: 'no hay' }) : rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(ENVIOS_BUENO))) })));
  await pg.route(`${SERVIDOR}/**`, (rt) => w.atender(rt));
  if (reloj) await pg.clock.install();
  await pg.goto(`${base}/resultado.html?t=${T}&d=datos/_prueba`);
  r.cerrar = async () => { assert.deepStrictEqual([await pg.evaluate(() => window.__csp), r.malos, r.externas], [[], [], []], 'CSP, consola y peticiones externas'); await ctx.close(); };
  return r;
}
const texto = (pg) => pg.locator('main').innerText().then((t) => t.replace(/\s+/g, ' '));
async function entrar(pg, n) { await pg.fill('#licencia', cifras(n)); await pg.click('#form-licencia button[type=submit]'); await pg.waitForFunction(() => !document.querySelector('#form-licencia')); }
async function sinCortes(pg, donde) {
  const m = await pg.evaluate(() => {
    const ancho = window.innerWidth, malos = [];
    if (document.documentElement.scrollWidth > ancho) malos.push('scroll horizontal ' + document.documentElement.scrollWidth);
    for (const e of document.querySelectorAll('header *, main *, footer *')) {
      const r = e.getBoundingClientRect(); if (!r.width && !r.height) continue;
      if (r.right > ancho + 0.5 || r.left < -0.5) malos.push(`${e.tagName}.${e.className} sale (${Math.round(r.left)}..${Math.round(r.right)})`);
      const cs = getComputedStyle(e);
      if (!['INPUT', 'BUTTON', 'SELECT'].includes(e.tagName) && /hidden|clip/.test(cs.overflowX + cs.overflow) && e.scrollWidth > e.clientWidth + 1) malos.push(`${e.tagName}.${e.className} recorta`);
    }
    return malos;
  });
  assert.deepStrictEqual(m, [], donde + ': a 320 px se corta algo');
}
const enviar = async (pg, favor, contra) => { await pg.fill('#tantos-mios', String(favor)); await pg.fill('#tantos-otros', String(contra)); await pg.click('#form-envio button[type=submit]'); };
const aviso = (pg) => pg.locator('#form-envio p[role=status]').innerText();

(async () => {
  assert(SERVIDOR && /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(SERVIDOR), 'resultado.html no lleva <meta name="intermediario">');
  const b = await chromium.launch();

  // ---- 1. la hoja de una partida: la mesa 3 del grupo B (mesa_grupo 1) ----
  {
    const w = mundo(), r = await abrirPagina(b, w), pg = r.pg;
    await pg.waitForSelector('#form-licencia'); await entrar(pg, 'P5'); await pg.waitForSelector('#form-envio');
    const t = await texto(pg);
    assert(t.includes('Partida 5') && !/jornada|ronda/i.test(t), 'dice «Partida», nunca «jornada» ni «ronda»: ' + t);
    const dl = await pg.locator('.envio-datos').innerText();
    assert(/Partida\s+5/.test(dl) && /B, mesa 3/.test(dl), 'la mesa es la global (3), no la del grupo (1): ' + dl);
    assert(/Tu pareja\s+Pareja 5 · Bosch-Mira/.test(dl) && /Contra\s+Pareja 6 · Soler-Vidal/.test(dl), 'su pareja y la contraria, con los números: ' + dl);
    assert.strictEqual(await pg.locator('#form-envio input[type=radio]').count(), 0, 'no hay partidas que elegir: es una sola');
    assert.deepStrictEqual(await pg.locator('#form-envio label').allInnerTexts().then((l) => l.slice(0, 2)), ['Tantos a favor', 'Tantos en contra']);
    assert(!(await pg.locator('#por-tiempo').isVisible()), 'la casilla de «por tiempo» no sale hasta que hace falta');
    await sinCortes(pg, 'hoja de la partida');
    assert.strictEqual(await pg.evaluate(() => document.querySelectorAll('main [style], script:not([src])').length), 0, 'sin style ni script en línea');
    assert.deepStrictEqual(w.peticiones.map((x) => x.ruta + x.j), ['yo5'], 'una sola petición al entrar');
    bien('hoja de una partida: «Partida 5», mesa global 3 del grupo B, parejas con su número, tantos a favor y en contra, sin partidas que elegir, sin cortes a 320 px');

    // reglas de los tantos
    const mal = async (a, c, txt) => { await enviar(pg, a, c); assert.strictEqual(await aviso(pg), txt, `${a}-${c}`); assert.strictEqual(w.envios.size, 0, 'no se ha enviado nada'); };
    await mal(250, 250, E.TEXTO_TANTOS_PARTIDA); await mal(300, 300, E.TEXTO_TANTOS_PARTIDA); await mal(301, 10, E.TEXTO_TANTOS_PARTIDA); await mal(10, 450, E.TEXTO_TANTOS_PARTIDA);
    await pg.fill('#tantos-mios', ''); await pg.click('#form-envio button[type=submit]');
    assert.strictEqual(await aviso(pg), 'Escribe los tantos de las dos parejas (solo cifras).');
    await pg.fill('#tantos-mios', '2a'); await pg.fill('#tantos-otros', '100'); await pg.click('#form-envio button[type=submit]');
    assert.strictEqual(await aviso(pg), 'Escribe los tantos de las dos parejas (solo cifras).');
    bien('tantos: empate, 300-300, más de 300, huecos y letras no se envían y dicen por qué (un solo texto)');

    // la ganadora sin llegar a 300 = por tiempo: pide confirmarlo
    await enviar(pg, 278, 260);
    assert(await pg.locator('#por-tiempo').isVisible(), 'sale la casilla de por tiempo');
    assert.strictEqual(await aviso(pg), 'Ninguna pareja ha llegado a 300. Si la partida ha terminado por tiempo, marca la casilla; si no, revisa los tantos.');
    assert.strictEqual(w.envios.size, 0, 'sin confirmar no se envía');
    assert(/terminado por tiempo/.test(await pg.locator('label[for=por-tiempo]').innerText()));
    await sinCortes(pg, 'con la casilla de por tiempo');
    await pg.check('#por-tiempo'); await pg.click('#form-envio button[type=submit]');
    await pg.waitForSelector('.envio-res');
    assert.deepStrictEqual(w.visto, { j: 5, g: 'B', mm: '3', resultado: 'P|278-260' }, 'lado izquierdo: lo suyo va primero; «por tiempo» no viaja');
    const res = await pg.locator('.envio-res').innerText();
    assert(/Tantos: tu pareja 278, la otra pareja 260\./.test(res) && /por tiempo/i.test(res) && !/partidas:/i.test(res), 'lo que ha enviado: ' + res);
    assert((await texto(pg)).includes('Ya has enviado el resultado y no se puede cambiar. Tu compañero o la otra pareja pueden enviar el resultado correcto mientras la mesa de control no cierre los envíos de la partida 5.'));
    assert.strictEqual(await pg.locator('#form-envio').count(), 0, 'quien ya envió no corrige');
    await sinCortes(pg, 'ya enviado');
    bien('por tiempo: la ganadora por debajo de 300 pide confirmarlo; el envío lleva solo P|278-260 (izquierda primero), se enseña «por tiempo» y quien ya envió no corrige');
    await r.cerrar();
  }

  // ---- 2. del lado derecho: lo que envía va orientado por lados, no por quien envía ----
  {
    const w = mundo(), r = await abrirPagina(b, w), pg = r.pg;
    await pg.waitForSelector('#form-licencia'); await entrar(pg, 'P6'); await pg.waitForSelector('#form-envio');
    await enviar(pg, 300, 287); await pg.waitForSelector('.envio-res');
    assert.deepStrictEqual(w.visto, { j: 5, g: 'B', mm: '3', resultado: 'P|287-300' }, 'P6 está a la derecha: 300 a favor son 300 de la derecha');
    assert(/tu pareja 300, la otra pareja 287/.test(await pg.locator('.envio-res').innerText()) && !/por tiempo/i.test(await pg.locator('.envio-res').innerText()));
    bien('lado derecho: 300 a favor se envía como «P|287-300» y se lee de vuelta como «tu pareja 300»; con 300 no sale «por tiempo»');
    await r.cerrar();
  }

  // ---- 3. cerrar los envíos: texto de la mesa, envío tardío y espera de la siguiente partida (sin machacar al Worker) ----
  {
    const w = mundo(), r = await abrirPagina(b, w, { reloj: true }), pg = r.pg;
    await pg.waitForSelector('#form-licencia'); await entrar(pg, 'P1'); await pg.waitForSelector('#form-envio');
    w.estado[5] = 'cerrada';   // la mesa de control cierra los envíos mientras el jugador escribe (TIEMPO no cierra: lo hace ella cuando decide)
    await enviar(pg, 300, 120);
    await pg.waitForFunction(() => /no ha entrado/.test(document.querySelector('main').innerText));
    const t = await texto(pg);
    assert(t.includes('Los envíos de la partida 5 están cerrados y este resultado no ha entrado. Entrega el acta a la mesa de control.'), t);
    assert(!/han cantado|tiempo/i.test(t.replace(/por tiempo/gi, '')) && !/ronda|jornada/i.test(t), 'no habla de «han cantado TIEMPO», ni de ronda ni de jornada');
    assert.strictEqual(await pg.locator('#form-envio').count(), 0, 'cerrada: ya no hay formulario');
    assert(t.includes('Cuando la mesa de control publique la siguiente partida, aparecerá aquí.'), 'dice que espera');
    await sinCortes(pg, 'cerrada');
    bien('envío tardío: «Los envíos de la partida 5 están cerrados y este resultado no ha entrado. Entrega el acta a la mesa de control.», sin formulario ni «han cantado TIEMPO»');
    const antes = w.peticiones.length;
    await pg.clock.runFor(12000);
    assert.strictEqual(w.peticiones.length, antes, 'mientras espera no pregunta al Worker');
    w.actual = datos(6, EMP6); w.estado[6] = 'abierta';   // la mesa publica la partida 6
    await pg.clock.runFor(35000);
    await pg.waitForSelector('#form-envio');
    const t6 = await texto(pg);
    assert(t6.includes('Partida 6'), t6);
    assert(/A, mesa 2/.test(await pg.locator('.envio-datos').innerText()) && /Contra\s+Pareja 6/.test(await pg.locator('.envio-datos').innerText()), 'su mesa nueva de la partida 6');
    assert.strictEqual(w.peticiones.slice(antes).map((x) => x.ruta + x.j).join(), 'yo6', 'una sola pregunta al Worker al cambiar de partida');
    assert(w.actualPedido >= 2, 'miró lo publicado mientras esperaba');
    bien('la siguiente partida aparece sola (≤ 35 s) mirando solo lo publicado: sin preguntar al Worker mientras espera y con una sola petición al cambiar');
    await r.cerrar();
  }

  // ---- 4. aún sin emparejamientos, sin abrir, y envíos sin crear ----
  {
    const w = mundo(); w.actual = datos(6, []); const r = await abrirPagina(b, w, { reloj: true }), pg = r.pg;
    await pg.waitForSelector('.aviso');
    assert((await texto(pg)).includes('La mesa de control todavía no ha publicado los emparejamientos de la partida 6.'), await texto(pg));
    w.actual = datos(6, EMP6); await pg.clock.runFor(35000); await pg.waitForSelector('#form-licencia');
    bien('sin emparejamientos: lo dice con «partida» y, al publicarlos, aparece la entrada sola');
    await r.cerrar();
    const w2 = mundo(); w2.estado[5] = 'sin_abrir';
    const r2 = await abrirPagina(b, w2, { reloj: true }); await r2.pg.waitForSelector('#form-licencia'); await entrar(r2.pg, 'P1');
    await r2.pg.waitForFunction(() => /todavía no ha abierto los envíos/.test(document.querySelector('main').innerText));
    assert((await texto(r2.pg)).includes('La mesa de control todavía no ha abierto los envíos de la partida 5. Vuelve más tarde, o entrega el acta a la mesa de control.'));
    const n = w2.peticiones.length; w2.estado[5] = 'abierta'; await r2.pg.clock.runFor(35000); await r2.pg.waitForSelector('#form-envio');
    assert.strictEqual(w2.peticiones.length - n, 1, 'un único reintento automático');
    bien('envíos sin abrir: lo dice con «partida» y reintenta una sola vez, sola, a los 20-30 s');
    await r2.cerrar();
    const w3 = mundo(); w3.sinEnvios = true; const r3 = await abrirPagina(b, w3);
    await r3.pg.waitForFunction(() => /todavía no ha abierto los envíos de la partida 5/.test(document.querySelector('main').innerText));
    await r3.cerrar();
    bien('sin envios.json: «todavía no ha abierto los envíos de la partida 5»');
  }

  // ---- 5. con un móvil de 320 y con uno de 1000 px, y el SP intacto en la misma pantalla ----
  for (const ancho of [320, 1000]) {
    const w = mundo(), r = await abrirPagina(b, w, { ancho }), pg = r.pg;
    await pg.waitForSelector('#form-licencia'); await entrar(pg, 'P7'); await pg.waitForSelector('#form-envio');
    await enviar(pg, 250, 100); await pg.check('#por-tiempo'); await sinCortes(pg, 'ancho ' + ancho);
    await r.cerrar();
  }
  bien('320 y 1000 px: sin cortes ni desbordes con la casilla de por tiempo');

  await b.close(); console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 12).join('\n')); process.exit(1); });
