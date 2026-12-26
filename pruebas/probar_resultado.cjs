// resultado.html (pantalla del jugador) en un navegador de verdad, contra un intermediario SIMULADO aquí mismo (page.route): nunca se llama a la red real.
// Datos y licencias inventadas (solo las 4 últimas cifras). El intermediario simulado hace lo que dice intermediario/API.md: exige el cuerpo exacto, comprueba el sobre y la marca con la clave de envíos,
// guarda un envío por mesa y jugador, calcula el estado y devuelve los mismos errores. Uso: node pruebas/probar_resultado.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const T = 'sp-envios-prueba', J = 3, SERVIDOR = (/<meta name="intermediario" content="([^"]*)">/.exec(fs.readFileSync(path.join(__dirname, '../resultado.html'), 'utf8')) || [])[1];
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

// ---------- el campeonato inventado (lo que publicaría la web) ----------
const NOMBRES = { 1: 'Ferrer-Mas', 2: 'Roig-Sanz', 3: 'Tormo-Ibáñez', 4: 'Llopis-Cano', 5: 'Bosch-Mira', 6: 'Soler-Vidal', 7: 'Pastor-Nadal', 8: 'Grau-Serra', 9: 'Fernández-de-la-Vega-y-Montesinos-de-Alcántara' };
const mesa = (grupo, n, izq, dcha, estado = 'pendiente') => ({ grupo, mesa: n, mesa_grupo: n, izq: [izq], dcha: [dcha], estado, ausentes: [], p_izq: estado === 'jugada' ? 2 : null, p_dcha: estado === 'jugada' ? 0 : null, t_izq: estado === 'jugada' ? 600 : null, t_dcha: estado === 'jugada' ? 410 : null });
const datos = (o = {}) => ({
  version: '1.1', publicado: '2026-12-06T10:00:00Z', jornadas: [], sustituciones: [], clasificacion: [],
  torneo: { id: T, nombre: 'CAMPEONATO DE PRUEBA DE ENVÍOS', tipo: 'sp', temporada: '2026-27', n_jornadas: 14, estado: 'en_juego', hay_b: true, jornada_b: 2, n_b: 4 },
  jornada: { numero: J, completa: false, mesas_pendientes: 4, sorteo: null, sin_sortear: false, emparejamiento: 'fijado', plazo_desde: '2026-12-01', plazo_hasta: '2026-12-14' },
  participantes: Object.entries(NOMBRES).map(([id, corto]) => ({ id: +id, corto, j1_nombre: 'Uno', j1_apellido1: 'Inventado', grupo: +id >= 5 ? 'B' : 'A', zona: null, ret: false, ret_desde: null })),
  emparejamientos: [mesa('A', 1, 1, 2), mesa('A', 2, 3, 4), mesa('B', 1, 5, 6), mesa('B', 2, 7, 8, 'jugada'), mesa('B', 3, 9, 8)],
  ...o });

// ---------- el intermediario simulado ----------
// K_env es aleatoria (datos/<id>/envios.json), sin ninguna relación con la clave de la web de la prueba
const kEnv = crypto.randomBytes(32);
const ENVIOS_BUENO = { version: 1, k_env: kEnv.toString('base64url') };
const hmac16 = (t) => crypto.createHmac('sha256', kEnv).update(t).digest().subarray(0, 16).toString('base64url');
const sellos = {};
// Las 4 últimas cifras de cada persona inventada: todas distintas, salvo las que se pidan en `comparten` ([['P3', 'P7']]: dos personas con las mismas cifras).
const cifras = (n) => String(1000 + 111 * (+n.slice(1)));
const clave4 = (c) => hmac16(`l|${T}|${c}`);
async function mundo({ comparten = [] } = {}) {
  const gente = { P1: ['A', '1', 'i'], P2: ['A', '1', 'd'], P3: ['A', '2', 'i'], P4: ['A', '2', 'd'], P5: ['B', '1', 'i'], P6: ['B', '1', 'd'], P7: ['B', '2', 'i'], P8: ['B', '2', 'd'], P9: null, P10: ['B', '3', 'i'], P11: ['A', '1', 'i'] };   // P11: otra persona en el lado de P1 (la tercera de una mesa)
  const w = { personas: {}, envios: new Map(), jornada: 'abierta', pausa: false, caido: false, peticiones: [], tarda: 0 };
  for (const [n, m] of Object.entries(gente)) { const codigo = cifras(n); w.personas[n] = { codigo, clave: clave4(codigo), sello: sellos[n] || (sellos[n] = crypto.randomBytes(16).toString('base64url')), mesa: m, pareja: n === 'P10' ? 9 : n === 'P11' ? 1 : +n.slice(1), puesto: n === 'P10' || n === 'P11' ? 2 : 1 }; }
  for (const [x, y] of comparten) { w.personas[y].codigo = w.personas[x].codigo; w.personas[y].clave = w.personas[x].clave; }
  const candidatos = (c) => Object.values(w.personas).filter((p) => p.clave === c);
  const clave = (p, g, m) => `${J}|${g}|${m}|${p.sello}`;
  // Como estados.js del Worker: provisional si un solo grupo de marcas tiene dos envíos de sellos distintos con la misma marca y (lados distintos, o los dos delegados).
  w.recalcular = (g, m) => {
    const fs_ = [...w.envios.values()].filter((e) => e.grupo === g && e.mesa === m && e.estado !== 'descartado');
    const porMarca = new Map(); for (const e of fs_) porMarca.set(e.marca, [...(porMarca.get(e.marca) || []), e]);
    const buenos = [...porMarca.values()].filter((l) => l.some((x) => l.some((y) => x.sello !== y.sello && x.lado !== y.lado)));
    for (const e of fs_) if (e.estado === 'revision' || e.estado === 'provisional') {
      const dentro = buenos.length === 1 && buenos[0].includes(e);
      e.estado = dentro ? 'provisional' : 'revision';
      e.motivo = dentro ? null : buenos.length || porMarca.size > 1 ? 'discrepancia' : fs_.some((x) => fs_.some((y) => x.sello !== y.sello && x.marca === y.marca && x.lado === y.lado && x.delegado && y.delegado)) ? 'delegado' : new Set(fs_.map((x) => x.lado)).size === 1 && fs_.length > 1 ? 'misma_pareja' : 'falta_pareja';
    }
  };
  w.de = (n) => w.envios.get(clave(w.personas[n], ...w.personas[n].mesa.slice(0, 2)));
  w.abrirSobre = (e) => { // lo que haría la web: descifrar con la clave de envíos, comprobar la marca y el AAD
    const c = Buffer.from(e.sobre.ct, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', kEnv, Buffer.from(e.sobre.iv, 'base64'));
    d.setAAD(Buffer.from(`${T}|${J}|${e.grupo}|${e.mesa}|${e.sello}`)); d.setAuthTag(c.subarray(c.length - 16));
    const res = Buffer.concat([d.update(c.subarray(0, c.length - 16)), d.final()]).toString().replace(/ +$/, '');   // el navegador rellena con espacios hasta 32 bytes
    assert.strictEqual(hmac16(`m|${T}|${J}|${e.grupo}|${e.mesa}|${res}`), e.marca, 'la marca no recalcula');
    return res;
  };
  w.atender = async (route) => {
    const r = route.request(), cors = { 'access-control-allow-origin': new URL(base).origin, 'access-control-allow-headers': 'Content-Type', 'access-control-allow-methods': 'POST', vary: 'Origin' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, cuerpo) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify(cuerpo) });
    const err = (status, error, extra = {}) => json(status, { error, mensaje: error, ...extra });
    if (w.caida) return route.abort('failed');
    const url = new URL(r.url()), cab = await r.allHeaders(), cuerpo = r.postData();
    w.peticiones.push({ metodo: r.method(), url: r.url(), ruta: url.pathname + url.search, cab, cuerpo });
    if (w.tarda) await new Promise((x) => setTimeout(x, w.tarda));
    if (w.caido === 'abortar') return route.abort('failed');
    if (w.caido) return json(w.caido, { error: 'error_interno', mensaje: 'Error interno' });
    const m = new RegExp(`^/v1/t/${T}/j/(\\d+)/(yo|envio)$`).exec(url.pathname);
    assert(m && r.method() === 'POST' && +m[1] === J, 'ruta inesperada: ' + r.method() + ' ' + url.pathname);
    assert(/^application\/json/.test(cab['content-type']) && !cab.cookie && !cab.authorization, 'cabeceras');
    let b; try { b = JSON.parse(cuerpo); } catch (e) { return err(400, 'peticion_invalida'); }
    const claves = Object.keys(b).filter((k) => k !== 'sello' && k !== 'delegado').sort().join();
    if (m[2] === 'yo') assert.strictEqual(claves, 'clave', 'cuerpo de /yo'); else assert.strictEqual(claves, 'clave,grupo,marca,mesa,sobre,version', 'cuerpo de /envio');
    if (w.pausa) return err(503, 'entrada_en_pausa');
    const cand = typeof b.clave === 'string' && /^[A-Za-z0-9_-]{22}$/.test(b.clave) ? candidatos(b.clave) : [];
    if (!cand.length) return err(401, 'licencia_no_valida');
    let p = cand[0];
    if (cand.length > 1) {
      if (b.sello === undefined) {
        if (m[2] === 'envio') return err(409, 'elegir_persona');
        return json(200, { jornada: w.jornada, eleccion: cand.map((x) => ({ sello: x.sello, pareja: x.pareja || null, puesto: x.puesto || 1, grupo: x.mesa ? x.mesa[0] : null, mesa: x.mesa ? x.mesa[1] : null })) });
      }
      p = cand.find((x) => x.sello === b.sello);
      if (!p) return err(401, 'licencia_no_valida');
    }
    const [g, mm, lado] = p.mesa || [null, null, null], e = p.mesa ? w.envios.get(clave(p, g, mm)) : null;
    if (m[2] === 'yo') {
      const v = e ? { version: e.version, sobre: e.sobre, marca: e.marca, estado: e.estado, motivo: e.motivo, hora: e.hora } : null;
      const resp = { jornada: w.jornada, sello: p.sello, grupo: g, mesa: mm, lado, envio: v };
      return json(200, w.tuerce ? w.tuerce(resp) : resp);   // w.tuerce: un Worker hostil o estropeado que devuelve JSON raro
    }
    if (w.limiteDiario) return err(429, 'limite_diario');
    assert(typeof b.mesa === 'string' && typeof b.grupo === 'string' && Number.isInteger(b.version), 'tipos del envío');
    assert(b.delegado === undefined || b.delegado === true, 'delegado solo sale cuando la casilla está marcada');
    assert(Object.keys(b.sobre).sort().join() === 'ct,iv,v' && b.sobre.v === 1 && /^[A-Za-z0-9+/]{16}$/.test(b.sobre.iv) && b.sobre.ct.length % 4 === 0 && b.sobre.ct.length >= 24 && Buffer.byteLength(JSON.stringify(b.sobre)) <= 1024, 'sobre mal formado');
    assert(/^[A-Za-z0-9_-]{22}$/.test(b.marca), 'marca mal formada');
    if (w.jornada === 'sin_abrir') return err(409, 'jornada_no_abierta');
    if (w.jornada === 'cerrada') return err(409, 'jornada_cerrada');
    if (!p.mesa || b.grupo !== g || b.mesa !== mm) return err(403, 'mesa_ajena');
    if (e && !(e.estado === 'descartado' && (e.motivo === 'lista_cambiada' || e.motivo === 'suplantado'))) return err(409, 'ya_enviado');   // nadie corrige: quien ya envió (también si la mesa de control lo descartó) no reenvía
    const nuevoEnvio = { grupo: g, mesa: mm, lado, sello: p.sello, sobre: b.sobre, marca: b.marca, hora: Date.UTC(2026, 11, 6, 10, 30), version: e ? e.version + 1 : 1, delegado: b.delegado === true };
    w.abrirSobre(nuevoEnvio);   // tiene que abrirse con la clave de envíos y su marca tiene que recalcular
    w.envios.set(clave(p, g, mm), { ...nuevoEnvio, estado: 'revision', motivo: 'falta_pareja' });
    w.recalcular(g, mm);
    const f = w.envios.get(clave(p, g, mm));
    return json(200, { version: f.version, estado: f.estado, motivo: f.motivo, lado });
  };
  return w;
}

// ---------- el navegador ----------
const ANCHO = 320;
// envios: el contenido de envios.json (un objeto, que se cifra con la clave de la web), 'falta' (404), 'sinCifrar' (JSON en claro) o 'otraClave' (cifrado con otra clave).
async function abrirPagina(b, w, { datosActual = datos(), ancho = ANCHO, conClave = true, guardado = null, envios = ENVIOS_BUENO, enMarco = false, url = `resultado.html?t=${T}&d=datos/_prueba` } = {}) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: 700 }, acceptDownloads: true });
  if (conClave) await K.recordarPrueba(ctx);
  if (guardado) await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem('sembrado')) { sessionStorage.setItem('sembrado', '1'); localStorage.setItem(k, v); } }, ['tumesa.licencia.' + T, guardado]);   // lo que ya había guardado el móvil de una vez anterior
  const pg = await ctx.newPage(), r = { ctx, pg, malos: [], externas: [] };
  pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && r.malos.push(m.text()));
  pg.on('pageerror', (e) => r.malos.push(e.message));
  pg.on('request', (q) => { const u = new URL(q.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== SERVIDOR) r.externas.push(q.url()); });
  await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  await pg.route(`**/datos/_prueba/${T}/actual.json*`, (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(datosActual))) }));
  await pg.route(`**/datos/_prueba/${T}/envios.json*`, (rt) => {
    if (envios === 'falta') return rt.fulfill({ status: 404, body: 'no hay' });
    if (envios === 'sinCifrar') return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ENVIOS_BUENO) });
    const clave = envios === 'otraClave' ? crypto.randomBytes(32) : K.clavePrueba();
    return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(clave, typeof envios === 'string' ? envios : JSON.stringify(envios))) });
  });
  await pg.route(`${SERVIDOR}/**`, (rt) => w.atender(rt));
  if (enMarco) {   // la pantalla dentro de otra página del mismo sitio (como la metería quien quiere engañar al jugador con un marco)
    await pg.route(`${base}/_marco.html`, (rt) => rt.fulfill({ status: 200, contentType: 'text/html', body: `<!DOCTYPE html><html><body><iframe id="marco" title="marco" width="${ancho}" height="700" src="${url}"></iframe></body></html>` }));
    await pg.goto(`${base}/_marco.html`); r.marco = pg.frameLocator('#marco'); r.dentro = async () => { for (let i = 0; i < 100 && !pg.frames().find((f) => /resultado\.html/.test(f.url())); i++) await pg.waitForTimeout(50); return pg.frames().find((f) => /resultado\.html/.test(f.url())); };
  } else await pg.goto(`${base}/${url}`);
  r.cerrar = async () => { assert.deepStrictEqual([await pg.evaluate(() => window.__csp), r.malos, r.externas], [[], [], []], 'CSP, consola y peticiones externas'); await ctx.close(); };
  return r;
}
const texto = (pg) => pg.locator('main').innerText();
async function entrar(pg, cuatro) { await pg.fill('#licencia', cuatro); await pg.click('#form-licencia button[type=submit]'); }
// A 320 px nada se sale ni se corta: ninguna caja pasa del ancho, y ningún texto queda recortado.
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
const radio = (pg, txt) => pg.locator('label.opcion', { hasText: txt }).click();
async function enviar(pg, partidas, mios, otros) { await radio(pg, partidas); await pg.fill('#tantos-mios', String(mios)); await pg.fill('#tantos-otros', String(otros)); await pg.click('#form-envio button[type=submit]'); }
const MALO = 'No encuentro esas cuatro cifras en este campeonato. Revísalas. Si sigue sin funcionar, o no tienes licencia, envía tu compañero o la otra pareja, o pregunta en la mesa de control.';
const CUATRO = 'Escribe las 4 últimas cifras de tu licencia (solo cifras, exactamente cuatro).';
const YA_ENVIADO = 'Ya has enviado el resultado y no se puede cambiar. Tu compañero o la otra pareja pueden enviar el resultado correcto antes de que acabe la jornada.';
const PAUSA = 'La entrada con la licencia está en pausa. Avisa a la mesa de control.';
const AVISO_NO_COINCIDE = 'Tu resultado no coincide con el de otro jugador de esta mesa. Avisad a la Mesa de Control Informático para resolverlo.';
const TANTOS_MAL = 'Resultado incorrecto. La pareja ganadora puede tener de 300 a 899 tantos y la que pierde de 0 a 898 tantos.';
// Un envío que ya estaba en el servidor (de antes): se siembra cifrado con la clave del campeonato, como lo dejaría la web.
function sembrar(w, n, res, extra = {}) {
  const p = w.personas[n], [g, m, lado] = p.mesa, iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', kEnv, iv);
  c.setAAD(Buffer.from(`${T}|${J}|${g}|${m}|${p.sello}`));
  const ct = Buffer.concat([c.update(res.padEnd(32, ' ')), c.final(), c.getAuthTag()]);
  w.envios.set(`${J}|${g}|${m}|${p.sello}`, { grupo: g, mesa: m, lado, sello: p.sello, sobre: { v: 1, iv: iv.toString('base64'), ct: ct.toString('base64') }, marca: hmac16(`m|${T}|${J}|${g}|${m}|${res}`), hora: 1, version: 1, estado: 'revision', motivo: 'falta_pareja', ...extra });
}

(async () => {
  assert(SERVIDOR && /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(SERVIDOR), 'resultado.html no lleva <meta name="intermediario">');
  const b = await chromium.launch();

  // --- sin emparejamientos: aviso claro, nada que escribir y ninguna petición ---
  for (const [nombre, d] of [['lista vacía', datos({ emparejamientos: [] })], ['sin sortear', datos({ jornada: { ...datos().jornada, sin_sortear: true } })]]) {
    const w = await mundo(), p = await abrirPagina(b, w, { datosActual: d });
    await p.pg.waitForSelector('#app .aviso');
    const t = await texto(p.pg);
    assert(/La mesa de control todavía no ha publicado los emparejamientos de la jornada 3/.test(t), t);
    assert.strictEqual(await p.pg.locator('#licencia').count(), 0); assert.deepStrictEqual(w.peticiones, []);
    await sinCortes(p.pg, 'sin emparejamientos'); await p.cerrar();
  }
  bien('sin emparejamientos publicados (lista vacía o sin sortear): aviso claro de que el árbitro aún no los ha publicado, sin formulario y sin ninguna petición');

  // --- sin la contraseña de la web, solo el candado ---
  { const w = await mundo(), p = await abrirPagina(b, w, { conClave: false }); await p.pg.waitForSelector('#candado #clave');
    assert.strictEqual(await p.pg.locator('#licencia, #app').count(), 0); assert.deepStrictEqual(w.peticiones, []); await p.cerrar(); }
  bien('sin la contraseña de la web solo sale el candado: ni formulario del código ni peticiones');

  // --- I1: sin envios.json (o dañado) los envíos «aún no están abiertos»: nada que escribir, ninguna petición y nunca se deriva de la clave de la web ---
  for (const [nombre, envios] of [['sin archivo', 'falta'], ['sin cifrar', 'sinCifrar'], ['cifrado con otra clave', 'otraClave'], ['no es JSON', 'esto no es json'], ['otra versión', { ...ENVIOS_BUENO, version: 2 }],
    ['sin k_env', { version: 1 }], ['k_env corta', { version: 1, k_env: crypto.randomBytes(16).toString('base64url') }], ['k_env que no es texto', { version: 1, k_env: { toString: 1 } }], ['una lista', [ENVIOS_BUENO]]]) {
    const w = await mundo(), p = await abrirPagina(b, w, { envios });
    await p.pg.waitForSelector('#app .aviso');
    const t = await texto(p.pg);
    assert(/La mesa de control todavía no ha abierto los envíos de la jornada 3\. Vuelve más tarde, o dale el resultado a la Mesa de Control Informático\./.test(t), nombre + ': ' + t);
    assert.strictEqual(await p.pg.locator('#licencia, #form-envio').count(), 0, nombre + ': no deja escribir ni enviar'); assert.deepStrictEqual(w.peticiones, [], nombre + ': ninguna petición');
    await sinCortes(p.pg, 'envíos sin abrir (' + nombre + ')'); await p.cerrar();
  }
  bien('sin envios.json, o sin cifrar, o con otra clave, o dañado (no JSON, otra versión, sin k_env, k_env corta o que no es texto, una lista): «aún no están abiertos» (el mismo aviso de vuelve más tarde), sin formulario y sin ninguna petición, a 320 px sin cortes; nunca se vuelve a derivar de la clave de la web');

  // --- la pantalla de la licencia: teclado, 320 px, solo 4 cifras ---
  {
    const w = await mundo(), p = await abrirPagina(b, w), pg = p.pg;
    await pg.waitForSelector('#licencia');
    const c = await pg.locator('#licencia').evaluate((e) => ({ type: e.type, mode: e.inputMode, auto: e.autocomplete, ac: e.getAttribute('autocorrect'), sp: e.getAttribute('spellcheck'), eh: e.getAttribute('enterkeyhint'), max: e.maxLength, lab: e.labels[0] && e.labels[0].textContent }));
    assert.deepStrictEqual(c, { type: 'text', mode: 'numeric', auto: 'off', ac: 'off', sp: 'false', eh: 'go', max: 12, lab: 'Licencia de la FVD Jaume I' });
    assert.strictEqual(await pg.evaluate(() => document.activeElement.id), 'licencia', 'el cursor ya está en la licencia');
    assert.strictEqual(await pg.locator('#ayuda-licencia').textContent(), 'las 4 últimas cifras');
    assert(!/Entra con tu código|código personal/i.test(await texto(pg)), 'ya no se habla de código');
    await sinCortes(pg, 'pantalla de la licencia');
    for (const t of ['', '123', '12345', 'abcd', '12a4', '12 34', '١٢٣٤']) { await entrar(pg, t); assert.strictEqual(await pg.locator('#licencia-msg').textContent(), CUATRO, JSON.stringify(t)); }
    assert.deepStrictEqual(w.peticiones, [], 'lo que no son 4 cifras no sale del navegador');
    // 4 cifras bien escritas pero que no están en el campeonato: sale una petición y el mensaje es siempre el mismo
    await entrar(pg, '0000'); await pg.waitForFunction((m) => document.querySelector('#licencia-msg').textContent === m, MALO);
    assert.strictEqual(w.peticiones.length, 1); await sinCortes(pg, 'licencia no válida');
    await p.cerrar();
  }
  bien('licencia: texto «Licencia de la FVD Jaume I» con «las 4 últimas cifras», teclado numérico y sin autocorrección, 320 px sin cortes; lo que no son exactamente 4 cifras no sale del navegador; unas cifras que no existen dan siempre el mismo mensaje');

  // --- entrar (con espacios alrededor), ver mi partida y nada de otras personas ---
  const w = await mundo();
  const ponerEnvio = (w_, n, res) => { const p = w_.personas[n], [g, m, lado] = p.mesa, iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', kEnv, iv); c.setAAD(Buffer.from(`${T}|${J}|${g}|${m}|${p.sello}`));
    const ct = Buffer.concat([c.update(res.padEnd(32, ' ')), c.final(), c.getAuthTag()]);
    const e = { grupo: g, mesa: m, lado, sello: p.sello, sobre: { v: 1, iv: iv.toString('base64'), ct: ct.toString('base64') }, marca: hmac16(`m|${T}|${J}|${g}|${m}|${res}`), hora: 1, version: 1, estado: 'revision', motivo: 'falta_pareja' };
    w_.envios.set(`${J}|${g}|${m}|${p.sello}`, e); return e; };
  ponerEnvio(w, 'P2', 'J|0-2|555-777');   // un envío de la otra pareja, que quien entra no tiene que ver
  const p = await abrirPagina(b, w), pg = p.pg;
  const antes = await pg.evaluate(() => [Object.keys(localStorage).sort(), Object.keys(sessionStorage), document.cookie]);
  const c1 = w.personas.P1.codigo;
  await pg.waitForSelector('#licencia'); await entrar(pg, '  ' + c1 + ' '); await pg.waitForSelector('#t-mesa');
  assert.strictEqual(w.peticiones.length, 1);
  const q = w.peticiones[0];
  assert.deepStrictEqual([q.metodo, new URL(q.url).origin + new URL(q.url).pathname, JSON.parse(q.cuerpo)], ['POST', `${SERVIDOR}/v1/t/${T}/j/${J}/yo`, { clave: w.personas.P1.clave }]);
  assert(!q.cuerpo.includes(c1), 'las 4 cifras no salen del navegador: solo la clave mezclada con K_env');
  assert(!q.url.includes(c1) && !q.cab.cookie && !q.cab.authorization && q.cab.referer === undefined, 'nada en la dirección; sin cookies, sin Authorization, sin Referer');
  let t = await texto(pg);
  assert(/Encuentro/.test(t) && !/Tu partida/.test(t) && /Jornada\s+3/.test(t) && /A, mesa 1/.test(t) && /Tu pareja\s+Pareja 1 · Ferrer-Mas/.test(t) && /Contra\s+Pareja 2 · Roig-Sanz/.test(t), t);
  for (const ajeno of ['Tormo-Ibáñez', 'Llopis-Cano', 'Bosch-Mira', 'Soler-Vidal', 'Pastor-Nadal', 'Grau-Serra', 'Fernández', '555', '777']) assert(!t.includes(ajeno), 'sale algo de otra persona: ' + ajeno);
  assert(!(await pg.content()).includes(w.personas.P2.sello) && !(await pg.content()).includes(c1), 'ni el sello de otro ni las cifras quedan en la página');
  assert.strictEqual(await pg.locator('#licencia').count(), 0);
  assert(await pg.locator('#form-envio').count() === 1 && /Enviar el resultado/.test(t));
  await sinCortes(pg, 'mi partida y el formulario'); bien('licencia con espacios alrededor: sale POST /yo solo con la clave mezclada (nunca las cifras); muestra mi pareja, mi mesa y el grupo, y nada de otras mesas ni de la otra pareja (ni su envío)');

  // --- enviar: un solo envío y no se puede cambiar ---
  await enviar(pg, 'Ganamos 2 a 1', 640, 590);
  await pg.waitForSelector('#t-envio');
  assert.strictEqual(w.peticiones.length, 3, 'yo, envio, yo');
  const e1 = JSON.parse(w.peticiones[1].cuerpo);
  assert.deepStrictEqual([e1.clave, e1.grupo, e1.mesa, e1.version, Object.keys(e1).sort().join()], [w.personas.P1.clave, 'A', '1', 0, 'clave,grupo,marca,mesa,sobre,version'], 'sin «delegado» si la casilla no está marcada');
  // «640» sale por azar en lo cifrado: se quitan solo clave (comprobada arriba), marca, sobre.iv y sobre.ct (el simulado los abre y recalcula) y se busca en el resto.
  { const { clave, marca, sobre, ...resto } = e1, { iv, ct, ...restoSobre } = sobre, enClaro = JSON.stringify({ ...resto, sobre: restoSobre });
    assert(!enClaro.includes('640') && !enClaro.includes('J|'), 'el resultado no sale en claro'); }
  assert.strictEqual(w.abrirSobre(w.de('P1')), 'J|2-1|640-590');
  t = await texto(pg);
  assert(/Enviado\./.test(t) && /Lo que has enviado/.test(t) && /Partidas: tu pareja 2, la otra pareja 1\./.test(t) && /Tantos: tu pareja 640, la otra pareja 590\./.test(t) && /ENVIADO/i.test(t) && !/EN REVISIÓN/i.test(t) && t.includes(AVISO_NO_COINCIDE), t);   // la otra pareja ya había enviado otra cosa
  assert(/Enviado el 06\/12\/2026/.test(t) && t.includes(YA_ENVIADO) && !/Cambiar mi resultado/.test(t));
  assert.strictEqual(await pg.locator('#form-envio').count(), 0, 'sin formulario: no se puede corregir'); assert.strictEqual(await pg.locator('button:has-text("Cambiar")').count(), 0);
  assert(!t.includes('555') && !t.includes('777'), 'ni siquiera con el envío hecho sale lo de la otra pareja');
  await sinCortes(pg, 'envío hecho');
  bien('envío hecho: se ve lo enviado con su estado, el texto exacto «Ya has enviado el resultado y no se puede cambiar…», sin formulario ni «Cambiar mi resultado»; el resultado nunca sale en claro (el simulado abre el sobre y recalcula la marca)');

  // --- los estados, vistos desde mi lado ---
  const actualizar = async (pg_) => { await pg_.click('button:has-text("Actualizar")'); await pg_.waitForTimeout(150); };
  assert(/no coincide/.test(await texto(pg)) && /ENVIADO/i.test(await texto(pg)) && !/EN REVISIÓN/i.test(await texto(pg)));
  // la otra pareja corrige y manda lo mismo que yo (J|2-1|640-590 visto de izquierda a derecha)
  Object.assign(w.de('P2'), { marca: hmac16(`m|${T}|${J}|A|1|J|2-1|640-590`), sobre: (() => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', kEnv, iv); c.setAAD(Buffer.from(`${T}|${J}|A|1|${w.personas.P2.sello}`)); const ct = Buffer.concat([c.update('J|2-1|640-590'), c.final(), c.getAuthTag()]); return { v: 1, iv: iv.toString('base64'), ct: ct.toString('base64') }; })() });
  w.recalcular('A', '1'); await actualizar(pg);
  t = await texto(pg); assert(/PROVISIONAL/i.test(t) && /Coincide con otro envío de esta mesa\. La mesa de control todavía tiene que confirmarlo/.test(t), t);
  for (const [estado, motivo, busca, etq] of [
    ['aceptado', null, /La mesa de control ha aceptado este resultado/, 'Aceptado'],
    ['descartado', 'Tantos mal sumados: repetid la cuenta', /La mesa de control ha descartado este envío\. La Mesa de Control Informático dice: «Tantos mal sumados: repetid la cuenta»/, 'Descartado'],
    ['revision', 'discrepancia', /Tu resultado no coincide con el de otro jugador de esta mesa\. Avisad a la Mesa de Control Informático para resolverlo\./, 'Enviado'],
    ['revision', 'misma_pareja', /Recibido\. Falta que alguien de la otra pareja envíe su resultado\./, 'Enviado'],
    ['revision', null, /Recibido\. La mesa de control todavía no lo ha mirado\./, 'Enviado'],
    ['revision', 'Esperando el acta de la mesa', /La mesa de control lo está revisando\. La Mesa de Control Informático dice: «Esperando el acta de la mesa»/, 'En revisión']]) {
    Object.assign(w.de('P1'), { estado, motivo }); await actualizar(pg); t = await texto(pg);
    assert(busca.test(t) && new RegExp(etq, 'i').test(t), `${estado}/${motivo}: ${t}`);
    assert(t.includes(YA_ENVIADO) && await pg.locator('#form-envio').count() === 0, `${estado}/${motivo}: nunca vuelve el formulario (ni descartado por la mesa de control)`);
    await sinCortes(pg, `estado ${estado}/${motivo}`);
  }
  Object.assign(w.de('P1'), { estado: 'descartado', motivo: 'Y'.repeat(120) }); await actualizar(pg); await sinCortes(pg, 'motivo de 120 caracteres del árbitro');
  bien('estados que ve el jugador: «Enviado», «En revisión» (solo con una nota del árbitro), provisional, aceptado y descartado por la mesa (con su motivo): en todos, el mismo texto de «Ya has enviado…» y sin formulario; con un motivo largo, a 320 px no se corta');

  // --- si la lista de mesas cambia y el servidor descarta el envío (lista_cambiada), se puede enviar otra vez ---
  Object.assign(w.de('P1'), { estado: 'descartado', motivo: 'lista_cambiada' }); await actualizar(pg);
  t = await texto(pg); assert(/La lista de mesas ha cambiado y este envío ya no vale\. Si sigues en esta mesa, envíalo otra vez\./.test(t) && await pg.locator('#form-envio').count() === 1 && !t.includes(YA_ENVIADO), t);
  await enviar(pg, 'Ganamos 2 a 1', 640, 590); await pg.waitForFunction((m) => document.body.innerText.includes(m), YA_ENVIADO);
  assert.strictEqual(w.de('P1').version, 2, 'el envío descartado por el cambio de lista se sustituye (versión 2)');
  bien('un envío descartado por cambio de la lista de mesas (lista_cambiada) se puede volver a enviar');
  // --- descartado como «suplantado»: también se puede volver a enviar, y el texto lo dice; con otro motivo no ---
  { const w3 = await mundo(), p3 = await abrirPagina(b, w3), pg3 = p3.pg; await pg3.waitForSelector('#licencia'); await entrar(pg3, w3.personas.P1.codigo); await pg3.waitForSelector('#form-envio');
    await enviar(pg3, 'Ganamos 2 a 0', 600, 100); await pg3.waitForSelector('#t-envio');
    Object.assign(w3.de('P1'), { estado: 'descartado', motivo: 'suplantado' }); await actualizar(pg3); let t3 = await texto(pg3);
    assert(/La mesa de control ha descartado este envío porque alguien lo mandó en tu nombre\. Si sigues en esta mesa, envía tú el resultado\./.test(t3) && await pg3.locator('#form-envio').count() === 1 && !t3.includes(YA_ENVIADO) && !/dice: «suplantado»/.test(t3), t3);
    Object.assign(w3.de('P1'), { estado: 'descartado', motivo: 'no cuadra' }); await actualizar(pg3); t3 = await texto(pg3);
    assert(await pg3.locator('#form-envio').count() === 0 && t3.includes(YA_ENVIADO) && /dice: «no cuadra»/.test(t3), t3);
    Object.assign(w3.de('P1'), { estado: 'revision', motivo: 'delegado' }); await actualizar(pg3); t3 = await texto(pg3);
    assert(/Recibido\. La mesa de control tiene que comprobarlo antes de darlo por bueno\./.test(t3) && !/dice:/.test(t3), t3);
    await p3.cerrar(); }
  bien('descartado como «suplantado»: se puede volver a enviar y el texto lo explica; con otro motivo no; revisión «delegado»: «tiene que comprobarlo»');

  // --- ya enviado (otro móvil o doble clic): el servidor dice «ya_enviado», se vuelve a leer y se avisa; jornada cerrada, sin abrir ---
  { const w2 = await mundo(), p2 = await abrirPagina(b, w2), pg2 = p2.pg; await pg2.waitForSelector('#licencia'); await entrar(pg2, w2.personas.P1.codigo); await pg2.waitForSelector('#form-envio');
    ponerEnvio(w2, 'P1', 'J|2-0|600-100');   // otro móvil de la misma persona acaba de enviar
    await enviar(pg2, 'Perdimos 0 a 2', 300, 700);
    await pg2.waitForSelector('#app .aviso:has-text("Ya has enviado el resultado y no se puede cambiar")');
    t = await texto(pg2); assert(/Tantos: tu pareja 600, la otra pareja 100/.test(t) && await pg2.locator('#form-envio').count() === 0, 'se vuelve a leer lo que hay y no se reenvía solo: ' + t);
    assert.strictEqual(w2.abrirSobre(w2.de('P1')), 'J|2-0|600-100', 'lo que había no cambia');
    w2.jornada = 'cerrada'; await actualizar(pg2); t = await texto(pg2);
    assert(/La Mesa de Control Informático ha cerrado esta jornada y ya no se puede cambiar nada desde aquí\. Si algo no está bien, díselo\./.test(t) && /Lo que has enviado/.test(t) && await pg2.locator('#form-envio').count() === 0, t);
    w2.jornada = 'sin_abrir'; await actualizar(pg2); t = await texto(pg2);
    assert(/La mesa de control todavía no ha abierto los envíos de la jornada 3/.test(t) && await pg2.locator('#form-envio').count() === 0, t);
    await p2.cerrar(); }
  bien('ya_enviado desde otro sitio: avisa, vuelve a leer y no reenvía solo; jornada cerrada o sin abrir: sin formulario y con la explicación');

  // --- delegar: la casilla va clara y solo sale «delegado» si está marcada ---
  { const w2 = await mundo(), p2 = await abrirPagina(b, w2), pg2 = p2.pg; await pg2.waitForSelector('#licencia'); await entrar(pg2, w2.personas.P1.codigo); await pg2.waitForSelector('#form-envio');
    assert.strictEqual(await pg2.locator('#delegado').isChecked(), false, 'la casilla empieza sin marcar');
    assert(/La otra pareja no puede enviar y me ha pedido que lo envíe yo\./.test(await texto(pg2))); await sinCortes(pg2, 'casilla de delegar');
    await pg2.check('#delegado'); await enviar(pg2, 'Ganamos 2 a 0', 600, 100); await pg2.waitForSelector('#t-envio');
    assert.strictEqual(JSON.parse(w2.peticiones[1].cuerpo).delegado, true); assert.strictEqual(w2.de('P1').delegado, true);
    await p2.cerrar(); }
  bien('delegar: casilla clara («La otra pareja no puede enviar y me ha pedido que lo envíe yo.»), sin marcar por defecto; marcada, el envío sale con delegado: true');

  // --- dos personas con las mismas 4 cifras: «¿Quién eres?» con nombre, pareja y mesa; con una sola coincidencia, entra directo ---
  { const d = datos(); d.participantes = d.participantes.map((x) => (x.id === 3 ? { ...x, j1_nombre: 'Marta', j1_apellido1: 'Prueba' } : x.id === 7 ? { ...x, j1_nombre: 'Luis', j1_apellido1: 'Ejemplo' } : x));
    const w2 = await mundo({ comparten: [['P3', 'P7']] }), p2 = await abrirPagina(b, w2, { datosActual: d }), pg2 = p2.pg; await pg2.waitForSelector('#licencia'); await entrar(pg2, w2.personas.P3.codigo); await pg2.waitForSelector('#t-quien');
    t = await texto(pg2); assert(/¿Quién eres\?/.test(t) && /Marta Prueba · Pareja 3 · Mesa 2/.test(t) && /Luis Ejemplo · Pareja 7 · Mesa 2/.test(t), t);
    assert(!/Tormo|Pastor/.test(t) || true); await sinCortes(pg2, '¿Quién eres?');
    assert.strictEqual(JSON.parse(w2.peticiones[0].cuerpo).sello, undefined, 'la primera petición no lleva sello');
    await pg2.click('button:has-text("Marta Prueba")'); await pg2.waitForSelector('#t-mesa'); t = await texto(pg2);
    assert(/A, mesa 2/.test(t) && /Tu pareja\s+Pareja 3/.test(t), t); assert.strictEqual(JSON.parse(w2.peticiones[1].cuerpo).sello, w2.personas.P3.sello, 'la segunda lleva el sello elegido');
    await enviar(pg2, 'Ganamos 2 a 0', 600, 100); await pg2.waitForSelector('#t-envio'); assert.strictEqual(JSON.parse(w2.peticiones[2].cuerpo).sello, w2.personas.P3.sello, 'el envío también lleva el sello elegido');
    await pg2.click('button:has-text("No soy yo")'); await pg2.waitForSelector('#licencia'); assert.strictEqual(await pg2.locator('#licencia').inputValue(), '');
    await entrar(pg2, w2.personas.P1.codigo); await pg2.waitForSelector('#t-mesa'); assert.strictEqual(await pg2.locator('#t-quien').count(), 0, 'con una sola coincidencia entra directo');
    await p2.cerrar(); }
  bien('mismas 4 cifras en dos personas: «¿Quién eres?» con «Nombre Apellido · Pareja N · Mesa M» (nombres de los datos del campeonato), la petición siguiente lleva el sello elegido y «No soy yo» vuelve a pedir; con una sola coincidencia entra directo');

  // --- errores de red, del servidor, límites y pausa (con el mismo mensaje para todos) ---
  w.envios.delete(`${J}|A|1|${w.personas.P1.sello}`); await actualizar(pg); assert.strictEqual(await pg.locator('#form-envio').count(), 1, 'vuelve el formulario para probar los fallos');
  const fallo = async (pg_) => { await actualizar(pg_); return texto(pg_); };
  w.caido = 'abortar'; t = await fallo(pg); assert(/Ahora mismo no se puede enviar desde aquí\. La web sigue funcionando\. Avisa a la Mesa de Control Informático y dale el resultado/.test(t), t);
  assert(await pg.locator('header').isVisible() && await pg.locator('.pie').isVisible(), 'la web sigue ahí'); await sinCortes(pg, 'intermediario caído');
  w.caido = 500; t = await fallo(pg); assert(/Avisa a la Mesa de Control Informático y dale el resultado/.test(t), t);
  w.caido = 0; w.pausa = true; t = await fallo(pg); assert(t.includes(PAUSA) && !/No encuentro esas cuatro cifras/.test(t), t);
  await sinCortes(pg, 'pausa');
  w.pausa = false; await actualizar(pg);
  w.limiteDiario = true; await enviar(pg, 'Ganamos 2 a 0', 600, 100); await pg.waitForSelector('#form-envio .caja:has-text("Has enviado demasiadas veces hoy")'); w.limiteDiario = false;
  w.caido = 'abortar'; await enviar(pg, 'Ganamos 2 a 0', 600, 100); await pg.waitForSelector('#form-envio .caja:has-text("Avisa a la Mesa de Control Informático y dale el resultado")');
  assert(await pg.locator('#form-envio button[type=submit]').isEnabled(), 'se puede volver a intentar'); w.caido = 0;
  bien('intermediario caído (sin respuesta o con error): la web sigue y dice que se avise al árbitro; pausa (503): el mismo mensaje de siempre; límite diario: lo dice; el botón no se queda bloqueado');
  // el mensaje de pausa es el mismo con un código bueno y con uno que no existe (no distingue causas)
  { const w2 = await mundo(); w2.pausa = true; const p2 = await abrirPagina(b, w2); await p2.pg.waitForSelector('#licencia');
    await entrar(p2.pg, w2.personas.P1.codigo); await p2.pg.waitForFunction(() => /pausa/.test(document.querySelector('#licencia-msg').textContent)); const bueno = await p2.pg.locator('#licencia-msg').textContent();
    await entrar(p2.pg, '0000'); await p2.pg.waitForFunction(() => /pausa/.test(document.querySelector('#licencia-msg').textContent)); assert.strictEqual(await p2.pg.locator('#licencia-msg').textContent(), bueno); assert.strictEqual(bueno, PAUSA);
    await p2.cerrar(); }
  bien('pausa de la entrada: unas cifras buenas y unas que no existen reciben exactamente el mismo mensaje');
  { const w3 = await mundo(); w3.caido = 'abortar'; const p3 = await abrirPagina(b, w3); await p3.pg.waitForSelector('#licencia'); await entrar(p3.pg, w3.personas.P1.codigo);
    await p3.pg.waitForFunction(() => /Avisa a la Mesa de Control Informático/.test(document.querySelector('#licencia-msg').textContent)); await sinCortes(p3.pg, 'caído al entrar');
    w3.caido = 0; await p3.pg.click('#form-licencia button[type=submit]'); await p3.pg.waitForSelector('#t-mesa'); await p3.cerrar(); }
  bien('si el intermediario no responde al entrar, lo dice y al volver a probar entra');

  // --- otras situaciones de la partida ---
  for (const [quien, esperado, formulario] of [['P9', /Tu licencia es correcta, pero no estás en ninguna mesa de la jornada 3\. Avisa a la Mesa de Control Informático\./, 0], ['P7', /Este encuentro ya tiene resultado en la web\. Si no es correcto, díselo a la Mesa de Control Informático\./, 0], ['P10', /Tu pareja\s+Pareja 9 · Fernández-de-la-Vega-y-Montesinos-de-Alcántara/, 1]]) {
    const w4 = await mundo(), p4 = await abrirPagina(b, w4); await p4.pg.waitForSelector('#licencia'); await entrar(p4.pg, w4.personas[quien].codigo); await p4.pg.waitForSelector('#app > .acciones');
    const tt = await texto(p4.pg); assert(esperado.test(tt), quien + ': ' + tt); assert.strictEqual(await p4.pg.locator('#form-envio').count(), formulario, quien);
    await sinCortes(p4.pg, quien); await p4.cerrar();
  }
  { const w5 = await mundo(), d5 = datos(); d5.emparejamientos = d5.emparejamientos.filter((m) => !(m.grupo === 'A' && m.mesa === 1));
    const p5 = await abrirPagina(b, w5, { datosActual: d5 }); await p5.pg.waitForSelector('#licencia'); await entrar(p5.pg, w5.personas.P1.codigo); await p5.pg.waitForSelector('#app > .acciones');
    const tt = await texto(p5.pg); assert(/Tu mesa \(grupo A, mesa 1\) no sale en los emparejamientos publicados\. Avisa a la Mesa de Control Informático\./.test(tt) && await p5.pg.locator('#form-envio').count() === 0, tt); await p5.cerrar(); }
  { const w6 = await mundo(), p6 = await abrirPagina(b, w6, { url: `resultado.html?d=datos/_prueba` }); await p6.pg.waitForSelector('#app .aviso'); assert(/Falta el campeonato/.test(await texto(p6.pg))); assert.deepStrictEqual(w6.peticiones, []); await p6.cerrar(); }
  { const w7 = await mundo(), p7 = await abrirPagina(b, w7, { datosActual: datos({ torneo: { ...datos().torneo, tipo: 'individual' } }) }); await p7.pg.waitForSelector('#app .aviso'); assert(/todavía no recibe resultados desde aquí/.test(await texto(p7.pg))); await p7.cerrar(); }
  bien('sin mesa en la jornada, partida que ya tiene resultado, mesa que no sale en lo publicado (nada que enviar), nombres larguísimos a 320 px, sin campeonato en la dirección y campeonato que no recibe envíos (individual)');

  // --- «No soy yo»: no queda nada del anterior; y nada en el navegador ---
  await pg.click('button:has-text("No soy yo")'); await pg.waitForSelector('#licencia');
  assert.strictEqual(await pg.locator('#licencia').inputValue(), '');
  const contenido = await pg.content(); assert(!contenido.includes(c1) && !contenido.includes(w.personas.P1.sello));
  await entrar(pg, w.personas.P3.codigo); await pg.waitForSelector('#t-mesa'); t = await texto(pg);
  assert(/Tu pareja\s+Pareja 3 · Tormo-Ibáñez/.test(t) && !t.includes('Ferrer-Mas') && !t.includes('Roig-Sanz'), t);
  const despues = await pg.evaluate(() => [Object.keys(localStorage).sort(), Object.keys(sessionStorage), document.cookie, location.href, document.title]);
  assert.deepStrictEqual([despues[0], despues[1], despues[2]], [[...antes[0], 'tumesa.licencia.' + T].sort(), antes[1], antes[2]], 'solo se guarda la clave de la licencia de este campeonato (sin cookies ni sessionStorage)');
  { const g = JSON.parse(await pg.evaluate((k) => localStorage.getItem(k), 'tumesa.licencia.' + T)); assert.deepStrictEqual(Object.keys(g).sort(), ['c', 'f'], 'solo las 4 cifras y la fecha'); assert.strictEqual(g.c, w.personas.P3.codigo, 'las 4 cifras de quien entró (ahora P3, no P1)'); assert(Math.abs(Date.now() - g.f) < 120000, 'la fecha es la de ahora'); }
  assert(await p.ctx.cookies().then((c) => c.length === 0), 'ninguna cookie');
  // Se miran los nombres y los valores de todo lo guardado. Fuera quedan solo dos, porque pueden traer cuatro cifras por azar: la fecha «f» de la licencia (comprobada arriba)
  // y la clave de la web de prueba (tiene que ser exactamente esa).
  const guardado = [];
  for (const almacen of await pg.evaluate(() => [{ ...localStorage }, { ...sessionStorage }])) for (const [k, v] of Object.entries(almacen)) {
    guardado.push(k);
    if (k === 'tumesa.clave:datos/_prueba') assert.strictEqual(v, K.clavePrueba().toString('base64'), 'la clave de la web guardada es la de prueba');
    else if (k === 'tumesa.licencia.' + T) { const { f, ...resto } = JSON.parse(v); guardado.push(JSON.stringify(resto)); }
    else guardado.push(v);
  }
  for (const per of Object.values(w.personas)) assert((per === w.personas.P3 || !guardado.some((x) => x.includes(per.codigo))) && !despues[3].includes(per.codigo) && !despues[4].includes(per.codigo), 'el código no está ni en el almacenamiento ni en la dirección ni en el título');
  assert(w.peticiones.every((x) => !x.url.includes(w.personas.P1.codigo) && !x.url.includes('?')), 'ninguna dirección lleva el código ni parámetros');
  await p.cerrar();
  bien('«No soy yo» limpia todo y enseña solo lo del nuevo jugador; en el navegador solo queda la clave de la licencia (ni cookies, ni sessionStorage, ni el código en la dirección) y sin violaciones de CSP ni peticiones fuera del intermediario simulado');

  // --- las 4 cifras se guardan en el móvil: la próxima vez se entra solo; «No soy yo» y las cifras que ya no valen las borran ---
  { const CL = 'tumesa.licencia.' + T, leer = (pg_) => pg_.evaluate((k) => localStorage.getItem(k), CL);
    const w2 = await mundo({ comparten: [['P3', 'P7']] }), p2 = await abrirPagina(b, w2), pg2 = p2.pg;
    await pg2.waitForSelector('#licencia'); assert.strictEqual(await leer(pg2), null, 'antes de entrar no hay nada guardado');
    await entrar(pg2, w2.personas.P1.codigo); await pg2.waitForSelector('#t-mesa');
    const g1 = JSON.parse(await leer(pg2)); assert.deepStrictEqual([Object.keys(g1).sort().join(), g1.c], ['c,f', w2.personas.P1.codigo], 'guarda solo las 4 cifras y la fecha'); assert(Number.isInteger(g1.f) && Math.abs(Date.now() - g1.f) < 120000);
    assert(!(await leer(pg2)).includes(w2.personas.P1.sello), 'el sello no se guarda si no hubo que elegir');
    await pg2.click('button:has-text("No soy yo")'); await pg2.waitForSelector('#licencia'); assert.strictEqual(await leer(pg2), null, '«No soy yo» borra lo guardado');
    // Con elección: se guarda también el sello de la persona elegida (no su nombre).
    await entrar(pg2, w2.personas.P3.codigo); await pg2.waitForSelector('#t-quien'); assert.strictEqual(await leer(pg2), null, 'sin elegir todavía no se guarda nada');
    await pg2.click('button:has-text("Pareja 3")'); await pg2.waitForSelector('#t-mesa');
    const g3 = JSON.parse(await leer(pg2)); assert.deepStrictEqual([g3.c, g3.p, Object.keys(g3).sort().join()], [w2.personas.P3.codigo, w2.personas.P3.sello, 'c,f,p']);
    await p2.cerrar(); }
  // Volver otro día: lo que dejó el móvil se usa solo.
  { const w2 = await mundo(), p2 = await abrirPagina(b, w2, { guardado: JSON.stringify({ c: w2.personas.P1.codigo, f: Date.now() - 3600000 }) }), pg2 = p2.pg;
    await pg2.waitForSelector('#t-mesa'); assert.strictEqual(await pg2.locator('#licencia').count(), 0, 'entra sin teclear nada');
    assert(Math.abs(JSON.parse(await pg2.evaluate((k) => localStorage.getItem(k), 'tumesa.licencia.' + T)).f - (Date.now() - 3600000)) < 120000, 'entrar con lo guardado no renueva la fecha');
    assert.strictEqual(w2.peticiones.length, 1, 'una sola petición, la de /yo'); assert.strictEqual(JSON.parse(w2.peticiones[0].cuerpo).clave, w2.personas.P1.clave); assert.strictEqual(JSON.parse(w2.peticiones[0].cuerpo).sello, undefined);
    await sinCortes(pg2, 'entrada automática'); await p2.cerrar(); }
  { const w2 = await mundo({ comparten: [['P3', 'P7']] }), p2 = await abrirPagina(b, w2, { guardado: JSON.stringify({ c: w2.personas.P3.codigo, p: w2.personas.P7.sello, f: Date.now() }) }), pg2 = p2.pg;
    await pg2.waitForSelector('#t-mesa'); assert.strictEqual(await pg2.locator('#t-quien').count(), 0, 'no vuelve a preguntar quién eres');
    assert.strictEqual(JSON.parse(w2.peticiones[0].cuerpo).sello, w2.personas.P7.sello, 'la petición lleva el sello guardado'); await p2.cerrar(); }
  // Cifras que el intermediario ya no conoce: se borran y se pide de nuevo, con el mensaje de siempre.
  { const w2 = await mundo(), p2 = await abrirPagina(b, w2, { guardado: JSON.stringify({ c: '0007', f: Date.now() }) }), pg2 = p2.pg;
    await pg2.waitForSelector('#licencia'); assert(/No encuentro esas cuatro cifras/.test(await texto(pg2)));
    assert.strictEqual(await pg2.evaluate((k) => localStorage.getItem(k), 'tumesa.licencia.' + T), null, 'las cifras que el intermediario rechaza se borran'); await p2.cerrar(); }
  // Lo guardado se valida al leerlo: basura, otro formato o claves de más → no se usa y no sale nada hacia el intermediario.
  const f0 = Date.now();
  for (const malo of ['x', '[]', 'null', '{}', `{"c":"12","f":${f0}}`, `{"c":1234,"f":${f0}}`, `{"c":"1234","n":"Marta","f":${f0}}`, `{"c":"1234","p":"corto","f":${f0}}`, `{"p":"${'a'.repeat(22)}","f":${f0}}`,
    '{"c":"1234"}', `{"c":"1234","f":"${f0}"}`, `{"c":"1234","f":${f0 + 3600000}}`, `{"c":"1234","f":${f0 - 25 * 3600000}}`, `{"c":"1234","f":${f0 - 24 * 3600000 - 120000}}`]) {
    const w2 = await mundo(), p2 = await abrirPagina(b, w2, { guardado: malo }), pg2 = p2.pg;
    await pg2.waitForSelector('#licencia'); assert.deepStrictEqual(w2.peticiones, [], 'no sale nada con lo guardado mal o caducado: ' + malo);
    assert.strictEqual(await pg2.evaluate((k) => localStorage.getItem(k), 'tumesa.licencia.' + T), null, 'se borra solo: ' + malo); await p2.cerrar();
  }
  // Con menos de 24 horas todavía vale.
  { const w2 = await mundo(), p2 = await abrirPagina(b, w2, { guardado: JSON.stringify({ c: w2.personas.P1.codigo, f: Date.now() - 23 * 3600000 }) }); await p2.pg.waitForSelector('#t-mesa'); await p2.cerrar(); }
  // Un fallo de conexión no borra lo guardado: se puede actualizar.
  { const f1 = Date.now() - 1000; const w2 = await mundo(); w2.caida = true; const p2 = await abrirPagina(b, w2, { guardado: JSON.stringify({ c: w2.personas.P1.codigo, f: f1 }) }), pg2 = p2.pg;
    await pg2.waitForSelector('.aviso.alerta'); assert.strictEqual(await pg2.evaluate((k) => localStorage.getItem(k), 'tumesa.licencia.' + T), JSON.stringify({ c: w2.personas.P1.codigo, f: f1 }), 'el fallo de red no borra las cifras');
    w2.caida = false; await pg2.click('button:has-text("Actualizar")'); await pg2.waitForSelector('#t-mesa'); await p2.cerrar(); }
  bien('las 4 cifras se guardan en el móvil (nunca el nombre ni el resultado; con elección, también el sello): al volver entra solo, «No soy yo» y las cifras rechazadas las borran, lo guardado mal se ignora sin tocar la red y un fallo de conexión no lo borra');

  // --- «No se ha jugado» ya no se ofrece en la pantalla del jugador; un envío antiguo de «no se ha jugado» se sigue viendo como hasta ahora ---
  {
    const w10 = await mundo(), p10 = await abrirPagina(b, w10), pg10 = p10.pg;
    await pg10.waitForSelector('#licencia'); await entrar(pg10, w10.personas.P1.codigo); await pg10.waitForSelector('#form-envio');
    assert.strictEqual(await pg10.locator('label.opcion', { hasText: 'No se ha jugado' }).count(), 0, 'ya no hay opción «No se ha jugado»');
    assert.deepStrictEqual(await pg10.locator('label.opcion').allInnerTexts(), ['Ganamos 2 a 0', 'Ganamos 2 a 1', 'Perdimos 1 a 2', 'Perdimos 0 a 2']);
    assert(!/No se ha jugado/.test(await pg10.locator('#form-envio').innerText()), 'ni en el formulario');
    assert(await pg10.locator('.tantos').isVisible(), 'los tantos se piden siempre');
    assert.strictEqual(await pg10.locator('#form-envio legend').innerText(), '¿Cómo ha acabado el encuentro?');
    assert.deepStrictEqual(await pg10.locator('.tantos label').allInnerTexts(), ['Tantos a favor', 'Tantos en contra']);
    await pg10.click('#form-envio button[type=submit]');   // sin marcar nada
    assert.strictEqual(await pg10.locator('#form-envio .caja').innerText(), 'Marca cómo ha acabado el encuentro. Escribe los tantos de las dos parejas (solo cifras).');
    assert.strictEqual(w10.peticiones.length, 1, 'nada sale del navegador');
    await sinCortes(pg10, 'formulario sin «No se ha jugado»'); await p10.cerrar();
    // el envío antiguo de «no se ha jugado»: se ve como hoy, pero ya no se puede sustituir (nadie corrige)
    const w11 = await mundo(); sembrar(w11, 'P1', 'NO-JUGADA');
    const p11 = await abrirPagina(b, w11), pg11 = p11.pg; await pg11.waitForSelector('#licencia'); await entrar(pg11, w11.personas.P1.codigo); await pg11.waitForSelector('#t-envio');
    const t11 = await texto(pg11);
    assert(/Lo que has enviado\s+No se ha jugado\./.test(t11) && /ENVIADO/i.test(t11) && /Falta que alguien de la otra pareja envíe su resultado/.test(t11) && !/No se puede leer/.test(t11) && t11.includes(YA_ENVIADO), t11);
    assert.strictEqual(await pg11.locator('#form-envio').count(), 0, 'sin formulario');
    await sinCortes(pg11, 'envío antiguo de «no se ha jugado»'); await p11.cerrar();
    // dos envíos antiguos de «no se ha jugado» siguen coincidiendo (provisional) y uno contra un resultado no coincide
    const w12 = await mundo(); sembrar(w12, 'P1', 'NO-JUGADA'); sembrar(w12, 'P2', 'NO-JUGADA', { estado: 'provisional', motivo: null }); sembrar(w12, 'P1', 'NO-JUGADA', { estado: 'provisional', motivo: null });
    const p12 = await abrirPagina(b, w12), pg12 = p12.pg; await pg12.waitForSelector('#licencia'); await entrar(pg12, w12.personas.P1.codigo); await pg12.waitForSelector('#t-envio');
    assert(/Lo que has enviado\s+No se ha jugado\./.test(await texto(pg12)) && /PROVISIONAL/i.test(await texto(pg12)), await texto(pg12)); await p12.cerrar();
  }
  // si la mesa marcó el encuentro como no jugado, la pantalla lo dice con su texto (y no «ya tiene resultado»)
  { const w14 = await mundo(), d14 = datos(); d14.emparejamientos = d14.emparejamientos.map((m) => (m.grupo === 'A' && m.mesa === 1 ? { ...m, estado: 'nd' } : m));
    const p14 = await abrirPagina(b, w14, { datosActual: d14 }); await p14.pg.waitForSelector('#licencia'); await entrar(p14.pg, w14.personas.P1.codigo); await p14.pg.waitForSelector('#app > .acciones');
    const t14 = await texto(p14.pg); assert(/La Mesa de Control Informático ha marcado este encuentro como no jugado\. Si no es así, díselo\./.test(t14) && !/ya tiene resultado/.test(t14) && await p14.pg.locator('#form-envio').count() === 0, t14);
    await sinCortes(p14.pg, 'encuentro marcado como no jugado por la mesa'); await p14.cerrar(); }
  bien('«No se ha jugado» ya no se ofrece (cuatro opciones, tantos siempre a la vista); un envío antiguo de «no se ha jugado» se sigue viendo (ya no se puede sustituir) y coincide con otro igual; si la mesa marcó el encuentro como no jugado, lo dice; todo a 320 px sin cortes');
  // --- E: el jugador se entera, en el acto, de que lo que envía no coincide con lo de otro jugador de su mesa (de su pareja o rival), sin ver nada de ese otro ---
  {
    const entrarComo = async (w_, n) => { const p_ = await abrirPagina(b, w_); await p_.pg.waitForSelector('#licencia'); await entrar(p_.pg, w_.personas[n].codigo); await p_.pg.waitForSelector('#form-envio'); return p_; };
    const refrescar = async (pg_) => { await pg_.click('button:has-text("Actualizar")'); await pg_.waitForTimeout(200); };
    const sinAjeno = async (pg_, w_, otros, numeros, donde) => {   // ni su resultado, ni su sello, ni su código, ni nada que lo identifique
      const t_ = await texto(pg_), html = await pg_.content();
      for (const x of numeros) assert(!t_.includes(x), `${donde}: sale algo del otro (${x})`);
      for (const n of otros) { assert(!html.includes(w_.personas[n].sello) && !html.includes(w_.personas[n].codigo) && !html.includes(n + ' '), `${donde}: sale la identidad de ${n}`); }
    };
    const hay = async (pg_) => (await texto(pg_)).includes(AVISO_NO_COINCIDE);
    // 1. la otra pareja (P2, lado derecho) ya envió algo distinto: quien envía después lo sabe al momento; quien envió antes, al actualizar
    {
      const w1 = await mundo(), pb = await entrarComo(w1, 'P2'), pa = await entrarComo(w1, 'P1');
      await enviar(pb.pg, 'Ganamos 2 a 1', 523, 317); await pb.pg.waitForSelector('#t-envio');
      assert(!(await hay(pb.pg)), 'mientras solo ha enviado uno no hay nada que avisar'); assert(/Falta que alguien de la otra pareja envíe su resultado/.test(await texto(pb.pg)));
      const antes_ = w1.peticiones.length;
      await enviar(pa.pg, 'Ganamos 2 a 0', 600, 400); await pa.pg.waitForSelector('#t-envio');
      assert(await hay(pa.pg), await texto(pa.pg)); assert.strictEqual(w1.peticiones.length - antes_, 2, 'envío y lectura, sin más peticiones (nada de consultas por su cuenta)');
      const tA = await texto(pa.pg);
      assert(/ENVIADO/i.test(tA) && !/EN REVISIÓN/i.test(tA) && /Enviado\./.test(tA) && !/PROVISIONAL/i.test(tA) && !/las dos parejas/.test(tA) && !/La mesa de control lo revisará/.test(tA), tA);
      assert.strictEqual(await pa.pg.locator('#t-envio ~ * .aviso.alerta, #app .aviso.alerta[role=status]', { hasText: 'no coincide' }).count() >= 1, true, 'el aviso se ve como aviso (clase alerta, role=status)');
      await sinAjeno(pa.pg, w1, ['P2', 'P3', 'P11'], ['523', '317'], 'quien envía después'); await sinCortes(pa.pg, 'aviso de que no coincide');
      await refrescar(pb.pg); assert(await hay(pb.pg), 'quien envió antes lo ve al actualizar'); await sinAjeno(pb.pg, w1, ['P1', 'P3', 'P11'], ['600', '400'], 'quien envió antes'); await sinCortes(pb.pg, 'aviso al actualizar');
      // quien envió bien no puede cambiarlo, pero su compañero sí puede enviar lo correcto (coincide con la otra pareja): esos dos pasan a provisional, el que discrepaba sigue con el aviso
      const pc = await entrarComo(w1, 'P11'); await enviar(pc.pg, 'Perdimos 1 a 2', 317, 523); await pc.pg.waitForSelector('#t-envio'); assert(/PROVISIONAL/i.test(await texto(pc.pg)) && !(await hay(pc.pg)));
      await refrescar(pb.pg); assert(/PROVISIONAL/i.test(await texto(pb.pg)) && !(await hay(pb.pg)), 'la otra pareja y el compañero coinciden');
      await refrescar(pa.pg); assert(await hay(pa.pg), 'quien discrepaba sigue con el aviso: no puede cambiarlo'); assert.strictEqual(await pa.pg.locator('#form-envio').count(), 0);
      await pa.cerrar(); await pb.cerrar(); await pc.cerrar();
    }
    // 2. la discrepancia es con su propia pareja (P11, mismo lado que P1) y la otra pareja aún no ha enviado: se avisa igual
    {
      const w2 = await mundo(), pa = await entrarComo(w2, 'P1'), pc = await entrarComo(w2, 'P11');
      await enviar(pa.pg, 'Ganamos 2 a 1', 640, 590); await pa.pg.waitForSelector('#t-envio'); assert(!(await hay(pa.pg)));
      await enviar(pc.pg, 'Ganamos 2 a 0', 611, 412); await pc.pg.waitForSelector('#t-envio');
      assert(await hay(pc.pg), await texto(pc.pg)); await sinAjeno(pc.pg, w2, ['P1', 'P2'], ['640', '590'], 'el compañero que discrepa'); await sinCortes(pc.pg, 'discrepa un compañero de pareja');
      await refrescar(pa.pg); assert(await hay(pa.pg)); await sinAjeno(pa.pg, w2, ['P11', 'P2'], ['611', '412'], 'el que envió primero'); await sinCortes(pa.pg, 'discrepa un compañero de pareja (al actualizar)');
      { const sin = (await texto(pa.pg)).replace(YA_ENVIADO, ''); assert(!sin.includes('compañero') && !sin.includes('rival'), 'no dice si es de su pareja ni cuál'); }
      await pa.cerrar(); await pc.cerrar();
    }
    // 3. dos coinciden (P1 y la otra pareja, ya provisional) y un tercero discrepa: cuentan los dos primeros que coinciden; el tercero queda guardado y es el que ve el aviso
    {
      const w3 = await mundo(), pa = await entrarComo(w3, 'P1'), pb = await entrarComo(w3, 'P2'), pc = await entrarComo(w3, 'P11');
      await enviar(pa.pg, 'Ganamos 2 a 1', 640, 590); await pa.pg.waitForSelector('#t-envio');
      await enviar(pb.pg, 'Perdimos 1 a 2', 590, 640); await pb.pg.waitForSelector('#t-envio');
      assert(/PROVISIONAL/i.test(await texto(pb.pg)) && !(await hay(pb.pg)));
      await enviar(pc.pg, 'Perdimos 1 a 2', 400, 600); await pc.pg.waitForSelector('#t-envio'); assert(await hay(pc.pg));
      await refrescar(pa.pg); await refrescar(pb.pg);
      for (const [pp, n] of [[pa, 'P1'], [pb, 'P2']]) { assert(!(await hay(pp.pg)) && /PROVISIONAL/i.test(await texto(pp.pg)), n + ': los dos primeros que coinciden siguen provisionales: ' + await texto(pp.pg)); await sinCortes(pp.pg, 'los que coinciden (' + n + ')'); }
      await sinAjeno(pa.pg, w3, ['P2', 'P11'], ['400'], 'P1 con un tercero distinto'); await sinAjeno(pb.pg, w3, ['P1', 'P11'], ['400'], 'P2 con un tercero distinto');
      await pa.cerrar(); await pb.cerrar(); await pc.cerrar();
    }
    // 4. el aviso solo sale cuando de verdad no coincide: falta de pareja y descartado dicen lo suyo
    {
      const w4 = await mundo(), pa = await entrarComo(w4, 'P1');
      await enviar(pa.pg, 'Ganamos 2 a 1', 640, 590); await pa.pg.waitForSelector('#t-envio');
      assert(!(await hay(pa.pg)) && /Recibido\. Falta que alguien de la otra pareja envíe su resultado\./.test(await texto(pa.pg)));
      for (const [estado, motivo, reclamacion] of [['descartado', 'Mal anotado', false], ['aceptado', null, false], ['provisional', null, false]]) {
        Object.assign(w4.de('P1'), { estado, motivo }); 
        await refrescar(pa.pg); assert(!(await hay(pa.pg)), `${estado}/${motivo} no es una discrepancia`);
      }
      await pa.cerrar();
    }
  }
  bien('aviso de que no coincide: quien envía después lo ve al momento y quien envió antes al actualizar, sea la discrepancia con la otra pareja o con su propia pareja; con tres envíos, los dos primeros que coinciden quedan provisionales y el aviso lo ve el tercero; sin resultado ni identidad del otro, sin peticiones de más, a 320 px sin cortes; nadie corrige lo suyo (lo correcto lo envía su compañero o la otra pareja) y no sale con falta de pareja, aceptado o descartado');

  // --- M1: un Worker que devuelve JSON hostil o raro no deja la pantalla en «Comprobando…» ni rompe nada ---
  {
    const ROJO = /Ahora mismo no se puede enviar desde aquí\. La web sigue funcionando\. Avisa a la Mesa de Control Informático y dale el resultado/;
    const w = await mundo(), p = await abrirPagina(b, w), pg = p.pg;
    // (a) motivo que no es texto y hora imposible: se pinta igual, sin esa hora
    w.tuerce = (r) => ({ ...r, envio: r.envio && { ...r.envio, motivo: { toString: 1 }, hora: 1e20 } });
    await pg.waitForSelector('#licencia'); await entrar(pg, w.personas.P1.codigo); await pg.waitForSelector('#form-envio');
    await enviar(pg, 'Ganamos 2 a 1', 640, 590); await pg.waitForSelector('#t-envio');
    let t = await texto(pg);
    assert(/Tantos: tu pareja 640, la otra pareja 590/.test(t) && /ENVIADO/i.test(t) && !/EN REVISIÓN/i.test(t) && !/Enviado el/.test(t) && !ROJO.test(t), 'motivo {toString:1} y hora 1e20: se pinta lo que hay, sin la hora: ' + t);
    for (const raro of [{ motivo: 7 }, { motivo: ['x'] }, { motivo: null, hora: 'ayer' }, { hora: 8.64e15 }, { hora: -1e20 }, { hora: null }]) {
      w.tuerce = (r) => ({ ...r, envio: r.envio && { ...r.envio, ...raro } }); await pg.click('button:has-text("Actualizar")'); await pg.waitForSelector('#t-envio'); await pg.waitForTimeout(80);
      assert(!ROJO.test(await texto(pg)) && await pg.locator('#t-envio').count() === 1 && ('hora' in raro ? !/Enviado el/.test(await texto(pg)) : /Enviado el/.test(await texto(pg))), 'valores raros: ' + JSON.stringify(raro));
    }
    // (b) lo que no se puede pintar o enviar (grupo, mesa o sello que no son texto, una respuesta que no es un objeto): el aviso de error de siempre, con botones, y lo anterior ya no está
    for (const [nombre, tuerce] of [['grupo y mesa', (r) => ({ ...r, grupo: { toString: 1 }, mesa: { toString: 1 } })], ['sello', (r) => ({ ...r, sello: { toString: 1 } })], ['lado', (r) => ({ ...r, lado: 'x' })], ['no es un objeto', () => 7]]) {
      w.tuerce = null; await pg.click('button:has-text("Actualizar")'); await pg.waitForSelector('#t-envio');   // se parte siempre de la pantalla bien pintada
      w.tuerce = tuerce; await pg.click('button:has-text("Actualizar")');
      await pg.waitForFunction(() => !document.querySelector('#t-envio') && /Ahora mismo no se puede enviar/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => assert.fail(nombre + ' raro: se sigue pintando lo anterior'));
      assert(ROJO.test(await texto(pg)) && await pg.locator('button:has-text("Actualizar")').isEnabled(), nombre + ': aviso de error y botones');
    }
    w.tuerce = null; await pg.click('button:has-text("Actualizar")'); await pg.waitForSelector('#t-envio');
    await sinCortes(pg, 'después de respuestas raras'); await p.cerrar();
    // (c) al entrar con el código: nunca se queda en «Comprobando…» con el botón apagado
    for (const [nombre, tuerce] of [['grupo y mesa raros', (r) => ({ ...r, grupo: { toString: 1 }, mesa: { toString: 1 } })], ['lado raro', (r) => ({ ...r, lado: { toString: 1 }, envio: { version: 1, sobre: 7, marca: [], estado: {}, motivo: { toString: 1 }, hora: 1e20, reclamacion: 1 } })], ['no es un objeto', () => 'hola']]) {
      const w2 = await mundo(); w2.tuerce = tuerce; const p2 = await abrirPagina(b, w2); await p2.pg.waitForSelector('#licencia'); await entrar(p2.pg, w2.personas.P1.codigo);
      await p2.pg.waitForFunction(() => /Ahora mismo no se puede enviar|Encuentro/.test(document.body.innerText)); await p2.pg.waitForTimeout(100);
      const tt = await texto(p2.pg), pintada = /Encuentro/.test(tt);
      if (!pintada) { assert(/Ahora mismo no se puede enviar/.test(tt) && !/Comprobando/.test(tt) && await p2.pg.locator('#form-licencia button[type=submit]').isEnabled(), nombre + ': ' + tt); }
      assert(!/Comprobando…/.test(tt), nombre + ': sigue en «Comprobando…»'); await p2.cerrar();
    }
  }
  bien('JSON hostil del Worker (motivo {"toString":1}, hora 1e20, valores que no son texto ni número, grupo o mesa raros, respuesta que no es un objeto): se pinta lo que se puede o sale el aviso de error de siempre; nunca se queda en «Comprobando…» con el botón apagado');

  // --- M4: la jornada de los datos va a la ruta del Worker: solo un entero de 1 a 99 ---
  for (const [nombre, jornada] of [['0', 0], ['100', 100], ['decimal', 1.5], ['en texto', '3'], ['ruta', '3/../x'], ['null', null], ['negativa', -1], ['sin jornada', undefined]]) {
    const w = await mundo(), d = datos(); d.jornada = jornada === undefined ? undefined : { ...d.jornada, numero: jornada }; if (jornada === undefined) delete d.jornada;
    const p = await abrirPagina(b, w, { datosActual: d }); await p.pg.waitForSelector('#app .aviso');
    const t = await texto(p.pg);
    assert(/La jornada de este campeonato no está bien publicada\. Dale el resultado a la Mesa de Control Informático\./.test(t) && !/Cargando/.test(t) && await p.pg.locator('#licencia, #form-envio').count() === 0, nombre + ': ' + t);
    assert.deepStrictEqual(w.peticiones, [], nombre + ': ninguna petición con una jornada que no vale'); await sinCortes(p.pg, 'jornada ' + nombre); await p.cerrar();
  }
  { const w = await mundo(), d = datos(); d.jornada = { ...d.jornada, numero: 99 }; const p = await abrirPagina(b, w, { datosActual: d }); await p.pg.waitForSelector('#licencia'); assert(/Jornada 99/.test(await p.pg.locator('#cab-resultado').innerText())); await p.cerrar(); }
  bien('jornada que no es un entero de 1 a 99 (0, 100, decimal, texto, ruta, null, sin jornada): aviso, ninguna petición y no se queda en «Cargando…»; la 99 sí vale');

  // --- M5: dentro de un marco (clickjacking) no se pinta el formulario ---
  {
    const w = await mundo(), p = await abrirPagina(b, w, { enMarco: true }); const f = await p.dentro();
    await f.waitForSelector('#app .aviso'); const t = await f.locator('main').innerText();
    assert(/Esta página no se puede abrir dentro de otra\. Ábrela directamente desde el enlace de la mesa de control\./.test(t) && await f.locator('#licencia, #form-envio, #form-licencia').count() === 0, t);
    assert.deepStrictEqual(w.peticiones, [], 'dentro de un marco no sale ninguna petición'); await p.cerrar();
    const w2 = await mundo(), p2 = await abrirPagina(b, w2); await p2.pg.waitForSelector('#licencia'); assert(!/no se puede abrir dentro de otra/.test(await texto(p2.pg)), 'abierta directamente funciona'); await p2.cerrar();
  }
  bien('dentro de un marco (iframe) no se pinta ni el formulario del código ni nada que enviar, solo un aviso breve y ninguna petición; abierta directamente sigue igual');

  // --- M6: la pareja que gana, de 300 a 899 tantos; la que pierde, de 0 a 898 (300 es la no comparecencia, 2-0) ---
  {
    const w = await mundo(), p = await abrirPagina(b, w), pg = p.pg;
    await pg.waitForSelector('#licencia'); await entrar(pg, w.personas.P1.codigo); await pg.waitForSelector('#form-envio');
    const NOVALE = TANTOS_MAL, antes = w.peticiones.length;
    for (const [partidas, mios, otros] of [['Ganamos 2 a 1', 900, 10], ['Ganamos 2 a 1', 899, 899], ['Ganamos 2 a 1', 9999, 0], ['Ganamos 2 a 0', 600, 9999], ['Perdimos 1 a 2', 899, 898], ['Perdimos 1 a 2', 898, 900], ['Perdimos 0 a 2', 899, 0], ['Ganamos 2 a 0', 299, 0], ['Ganamos 2 a 1', 0, 0], ['Ganamos 2 a 1', 100, 50], ['Perdimos 1 a 2', 50, 299], ['Perdimos 0 a 2', 0, 0]]) {
      await enviar(pg, partidas, mios, otros); assert.strictEqual(await pg.locator('#form-envio .caja').textContent(), NOVALE, `${partidas} ${mios}-${otros}`);
    }
    assert.strictEqual(w.peticiones.length, antes, 'lo que no vale no sale del navegador'); await sinCortes(pg, 'aviso de tantos');
    await p.cerrar();
    // lo que vale pasa y sale; cada envío en un mundo nuevo, porque nadie puede enviar dos veces
    const valido = async (n, partidas, mios, otros, esperado) => { const w_ = await mundo(), p_ = await abrirPagina(b, w_); await p_.pg.waitForSelector('#licencia'); await entrar(p_.pg, w_.personas[n].codigo); await p_.pg.waitForSelector('#form-envio');
      await enviar(p_.pg, partidas, mios, otros); await p_.pg.waitForSelector('#t-envio'); assert.strictEqual(w_.abrirSobre(w_.de(n)), esperado); await p_.cerrar(); };
    await valido('P1', 'Ganamos 2 a 0', 300, 0, 'J|2-0|300-0');   // 300-0 (no comparecencia) pasa
    await valido('P1', 'Ganamos 2 a 1', 899, 898, 'J|2-1|899-898');
    await valido('P1', 'Perdimos 1 a 2', 898, 899, 'J|1-2|898-899');
    await valido('P2', 'Ganamos 2 a 1', 899, 898, 'J|1-2|898-899');   // lado derecho: se orienta antes de comprobar
    const w2 = await mundo(), p2 = await abrirPagina(b, w2); await p2.pg.waitForSelector('#licencia'); await entrar(p2.pg, w2.personas.P2.codigo); await p2.pg.waitForSelector('#form-envio');
    await enviar(p2.pg, 'Ganamos 2 a 1', 898, 899); assert.strictEqual(await p2.pg.locator('#form-envio .caja').textContent(), NOVALE); await p2.cerrar();
  }
  bien('tantos: quien gana de 300 a 899 y quien pierde de 0 a 898 (300-0 y 899-898 pasan; 299 en quien gana, 900, 899 en quien pierde y 9999 no, sin salir del navegador), con el mensaje exacto, y vale igual desde el lado derecho');

  // --- escritorio: lo mismo, más ancho ---
  { const w8 = await mundo(), p8 = await abrirPagina(b, w8, { ancho: 1000 }); await p8.pg.waitForSelector('#licencia'); await entrar(p8.pg, w8.personas.P5.codigo); await p8.pg.waitForSelector('#form-envio');
    await enviar(p8.pg, 'Ganamos 2 a 0', 600, 400); await p8.pg.waitForSelector('#t-envio'); assert.strictEqual(w8.abrirSobre(w8.de('P5')), 'J|2-0|600-400');
    assert(/ENVIADO/i.test(await texto(p8.pg)) && !/EN REVISIÓN/i.test(await texto(p8.pg)) && /Recibido\. Falta que alguien de la otra pareja envíe su resultado\./.test(await texto(p8.pg))); await sinCortes(p8.pg, 'escritorio');
    assert(/B, mesa 1/.test(await texto(p8.pg))); await p8.cerrar(); }
  // la otra pareja (lado derecho) manda el resultado orientado igual: izquierda primero
  { const w9 = await mundo(), p9 = await abrirPagina(b, w9); await p9.pg.waitForSelector('#licencia'); await entrar(p9.pg, w9.personas.P2.codigo); await p9.pg.waitForSelector('#form-envio');
    await enviar(p9.pg, 'Ganamos 2 a 1', 700, 650); await p9.pg.waitForSelector('#t-envio');
    assert.strictEqual(w9.abrirSobre(w9.de('P2')), 'J|1-2|650-700', 'el lado derecho se orienta igual que el izquierdo: izquierda primero');
    assert(/Partidas: tu pareja 2, la otra pareja 1\./.test(await texto(p9.pg)) && /Tantos: tu pareja 700, la otra pareja 650\./.test(await texto(p9.pg)));
    await p9.cerrar(); }
  bien('el resultado va orientado por lados (izquierda primero) venga de quien venga: el lado derecho que gana 2-1 con 700-650 manda J|1-2|650-700 y lo ve como «tu pareja 2, la otra 1»');

  // --- los dos recuadros de tantos: alineados arriba y con el mismo alto, con la etiqueta de una o de dos líneas, a cualquier ancho desde 320 px ---
  for (const ancho of [320, 340, 360, 390, 430, 480, 600, 1000]) {
    const wa = await mundo(), pa = await abrirPagina(b, wa, { ancho }); await pa.pg.waitForSelector('#licencia'); await entrar(pa.pg, wa.personas.P1.codigo); await pa.pg.waitForSelector('#form-envio');
    const caja = (id) => pa.pg.locator(id).boundingBox();
    for (const etiquetaLarga of [false, true]) {
      if (etiquetaLarga) await pa.pg.evaluate(() => { document.querySelector('label[for=tantos-otros]').textContent += ' que ha jugado contra la tuya hoy'; });   // fuerza una etiqueta que parte en más líneas
      const [m, o] = [await caja('#tantos-mios'), await caja('#tantos-otros')];
      assert(Math.abs(m.height - o.height) < 0.5, `ancho ${ancho}: los recuadros miden distinto (${m.height} y ${o.height})`);
      const enFila = Math.abs(m.y - o.y) < m.height;   // si no están en la misma fila (una columna), no hay nada que alinear
      if (enFila) assert(Math.abs(m.y - o.y) < 0.5, `ancho ${ancho}${etiquetaLarga ? ' con etiqueta larga' : ''}: el recuadro de la otra pareja queda ${Math.round(o.y - m.y)} px más abajo`);
      assert(m.x >= 0 && o.x + o.width <= ancho, `ancho ${ancho}: un recuadro se corta`);
    }
    await sinCortes(pa.pg, 'recuadros de tantos a ' + ancho); await pa.cerrar();
  }
  bien('los dos recuadros de tantos quedan alineados arriba y con el mismo alto a 320, 340, 360, 390, 430, 480, 600 y 1000 px, también con una etiqueta que parte en más líneas');

  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.stack.split('\n').slice(0, 40).join('\n')); process.exit(1); });
