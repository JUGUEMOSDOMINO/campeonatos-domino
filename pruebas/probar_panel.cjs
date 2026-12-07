// F3.3 · envios.html (el panel de envíos) en un navegador de verdad, contra un intermediario SIMULADO (pruebas/worker_simulado.cjs) y datos publicados inventados (page.route): nunca se llama a la red real.
// Conexión y token, elegir campeonato (solo sp), K_env, reparto de códigos (una sola vez, 200 por llamada, repetible), regenerar con sus confirmaciones y que ningún código queda guardado en ningún sitio.
// Uso: node pruebas/probar_panel.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const W = require('./worker_simulado.cjs');
const C = require('../assets/codigos.js'), P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const SERVIDOR = (/<meta name="intermediario" content="([^"]*)">/.exec(fs.readFileSync(path.join(__dirname, '../resultado.html'), 'utf8')) || [])[1];
const TOKEN = 'TokenDeEjemploQueNoEsReal0123456789abcdef=';
const T = 'sp-panel-de-prueba', OTRO = 'parejas-de-prueba-2026-11-14';
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

// ---------- lo publicado (inventado) ----------
const kEnv = crypto.randomBytes(32);
const personas = Array.from({ length: 400 }, () => P.nuevo());
const NOMBRES = ['Ana', 'Berta', 'Carla', 'Dora', 'Eva', 'Fina', 'Gema', 'Hilda', 'Irene'];
const part = (id, a, b, corto) => ({ id, corto, j1_nombre: a, j1_apellido1: 'Inventada', ...(b ? { j2_nombre: b, j2_apellido1: 'Imaginaria' } : {}), grupo: 'A', zona: null, ret: false, ret_desde: null });
const mesa = (n, izq, dcha, estado = 'pendiente') => ({ grupo: 'A', mesa: n, mesa_grupo: n, izq: [izq], dcha: [dcha], estado, ausentes: [], p_izq: null, p_dcha: null, t_izq: null, t_dcha: null });
const base_ = (o = {}) => ({ version: '1.1', publicado: '2026-12-07T10:00:00Z', jornadas: [], sustituciones: [], clasificacion: [], torneo: { id: T, nombre: 'SÚPER PRESTIGIO DE PRUEBA', tipo: 'sp', temporada: '2026-27', n_jornadas: 14, estado: 'en_juego', hay_b: false },
  jornada: { numero: 3, completa: false, mesas_pendientes: 2, sorteo: null, sin_sortear: false, emparejamiento: 'fijado' }, ...o });
const actualChico = () => base_({ participantes: [part(1, 'Ana', 'Berta', 'Inventada-Imaginaria'), part(2, 'Carla', 'Dora', 'Pérez-Gil'), part(3, 'Eva', 'Fina', 'Soto-Mir'), part(4, 'Gema', 'Hilda', 'Ríos-Lara'), part(5, 'Irene', null, 'Solo')],
  emparejamientos: [mesa(1, 1, 2), mesa(2, 3, 4), mesa(3, 5, 5, 'jugada')] });
const personasChico = () => P.conTorneo(P.vacio(), T, { 1: [personas[0], personas[1]], 2: [personas[2], null], 3: [personas[3], personas[4]], 4: [null, null], 5: [personas[5]] });
const actualGrande = () => base_({ participantes: Array.from({ length: 120 }, (_, i) => part(i + 1, 'Jugador' + (2 * i + 1), 'Jugador' + (2 * i + 2), 'Par-' + (i + 1))), emparejamientos: [] });
const personasGrande = () => P.conTorneo(P.vacio(), T, Object.fromEntries(Array.from({ length: 120 }, (_, i) => [String(i + 1), [personas[2 * i], personas[2 * i + 1]]])));
const indice = () => ({ version: '1.0', publicado: '2026-12-07T10:00:00Z', torneos: [{ id: T, nombre: 'SÚPER PRESTIGIO DE PRUEBA', tipo: 'sp', estado: 'en_juego', n_jornadas: 14, jornada_actual: 3 }, { id: OTRO, nombre: 'PAREJAS DE PRUEBA', tipo: 'parejas', estado: 'en_juego', n_jornadas: 7, jornada_actual: 1 }] });
const selloDe = async (p) => C.sello(await C.claveSellos(new Uint8Array(kEnv)), T, p);

async function abrir(b, { w = W.crear(), actual = actualChico(), pers = personasChico(), envios = { version: 1, k_env: kEnv.toString('base64url') }, token = TOKEN, ancho = 1000, ctxOp = {} } = {}) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: 900 }, acceptDownloads: true, ...ctxOp });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin }).catch(() => {});
  await K.recordarPrueba(ctx);
  if (token) await ctx.addInitScript((t) => { if (!sessionStorage.getItem('ya')) { sessionStorage.setItem('ya', '1'); localStorage.setItem('tumesa.tokenenv', t); } }, token);
  const pg = await ctx.newPage(), r = { ctx, pg, w, malos: [], externas: [], consola: [], dialogos: [] };
  pg.on('console', (m) => { r.consola.push(m.text()); if (/Content Security Policy|Refused to/i.test(m.text())) r.malos.push(m.text()); });
  pg.on('pageerror', (e) => r.malos.push(e.message));
  pg.on('dialog', (d) => { r.dialogos.push(d.type()); d.dismiss().catch(() => {}); });
  pg.on('request', (q) => { const u = new URL(q.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== SERVIDOR) r.externas.push(q.url()); });
  await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); window.__impreso = 0; window.print = () => { window.__impreso++; }; });
  const cif = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(o))) });
  await pg.route('**/datos/_prueba/indice.json*', (rt) => rt.fulfill(cif(indice())));
  await pg.route(`**/datos/_prueba/${T}/actual.json*`, (rt) => rt.fulfill(cif(actual)));
  await pg.route('**/datos/_prueba/personas.json*', (rt) => (pers ? rt.fulfill(cif(pers)) : rt.fulfill({ status: 404, body: 'no' })));
  await pg.route(`**/datos/_prueba/${T}/envios.json*`, (rt) => (envios ? rt.fulfill(cif(envios)) : rt.fulfill({ status: 404, body: 'no' })));
  await pg.route(`${SERVIDOR}/**`, (rt) => w.atender(rt));
  r.cerrar = async () => { assert.deepStrictEqual([await pg.evaluate(() => window.__csp), r.malos, r.externas], [[], [], []], 'CSP, consola y peticiones externas'); await ctx.close(); };
  await pg.goto(`${base}/envios.html?d=datos/_prueba`);
  return r;
}
const elegir = async (pg, id = T) => { await pg.waitForSelector('#campeonato option[value="' + id + '"]', { state: 'attached' }); await pg.selectOption('#campeonato', id); };
const sinCodigosEn = async (pg, codigos, donde) => {
  const f = await pg.evaluate(() => ({ ls: JSON.stringify(localStorage), ss: JSON.stringify(sessionStorage), titulo: document.title, url: location.href, ck: document.cookie,
    attrs: [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name + '=' + a.value)).join('\n'), dbs: indexedDB.databases ? indexedDB.databases().then((d) => d.map((x) => x.name).join()) : '' }));
  for (const c of codigos) for (const [k, v] of Object.entries(f)) assert(!String(v).includes(c), `${donde}: el código ${c} aparece en ${k}`);
};

(async () => {
  // ---- estático: las cuatro metas, ningún style ni script en línea, CSP solo con su Worker ----
  const h = fs.readFileSync(path.join(__dirname, '../envios.html'), 'utf8');
  const CSP = `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ${SERVIDOR}; object-src 'none'; base-uri 'none'; form-action 'none'`;
  assert(h.includes(`<meta http-equiv="Content-Security-Policy" content="${CSP}">`) && h.includes(`<meta name="intermediario" content="${SERVIDOR}">`), 'CSP y <meta intermediario> iguales a los de resultado.html');
  assert(!/api\.github\.com/.test(h), 'envios.html no habla con GitHub');
  for (const m of ['<meta name="referrer" content="no-referrer">', '<meta name="robots" content="noindex, nofollow">', '<meta name="googlebot" content="noarchive, nosnippet">']) assert(h.includes(m), m);
  assert(!/<style|\sstyle\s*=|\son[a-z]+\s*=/i.test(h) && !/<script(?![^>]*\ssrc=)/i.test(h));
  bien('envios.html: las cuatro metas, la CSP solo con su Worker (la misma dirección que resultado.html), ni style ni script en línea y ninguna conexión con GitHub');

  const b = await chromium.launch();
  // ---- conexión: el token se pega en publicar.html; aquí solo se mira, se comprueba al elegir campeonato y se quita ----
  {
    const w = W.crear(); const r = await abrir(b, { w, token: null });
    await r.pg.waitForSelector('#campeonato option[value="' + T + '"]', { state: 'attached' });
    assert(/token del intermediario/i.test(await r.pg.textContent('#conexion-estado')) && await r.pg.locator('#paso-conexion a[href="publicar.html"]').count() === 1, 'sin token lo dice y enlaza a publicar.html');
    assert.strictEqual(await r.pg.locator('#paso-conexion input').count(), 0, 'aquí no se pega ningún token');
    await elegir(r.pg); await r.pg.waitForSelector('#campeonato-estado:has-text("Las claves")').catch(() => {});
    assert.strictEqual(w.peticiones.length, 0, 'sin token no sale nada hacia el Worker');
    await r.cerrar();
    const f = await abrir(b, { w: W.crear(), token: 'no vale con espacios' }); await elegir(f.pg);
    await f.pg.waitForSelector('#conexion-estado:has-text("no tiene la forma")'); assert.strictEqual(f.w.peticiones.length, 0); await f.cerrar();
    const m = W.crear(); const x = await abrir(b, { w: m, token: 'TokenQueElWorkerNoConoceNiPorAsomo0123456789=' }); await elegir(x.pg);
    await x.pg.waitForSelector('#conexion-estado:has-text("borrado de este navegador")');
    assert.strictEqual(await x.pg.evaluate(() => localStorage.getItem('tumesa.tokenenv')), null, 'un 401 borra el token');
    assert.strictEqual(m.peticiones.length, 1); assert.strictEqual(m.peticiones[0].metodo, 'GET'); assert(/\/codigos$/.test(m.peticiones[0].ruta));
    assert.strictEqual(await x.pg.locator('#paso-codigos:visible').count(), 0); await x.cerrar();
    const g = W.crear(); const y = await abrir(b, { w: g }); await elegir(y.pg);
    await y.pg.waitForSelector('#conexion-estado:has-text("conexión con el intermediario funciona")');
    assert.strictEqual(await y.pg.evaluate(() => localStorage.getItem('tumesa.tokenenv')), TOKEN);
    assert(g.peticiones.every((p) => !p.ruta.includes(TOKEN) && p.cab.authorization === 'Bearer ' + TOKEN), 'el token solo va en la cabecera');
    bien('conexión: sin token no sale nada y manda a publicar.html; uno con forma rara no se usa; un 401 lo borra y lo dice; el bueno va solo en la cabecera Authorization');
    await y.pg.click('#token-env-quitar'); assert.strictEqual(await y.pg.evaluate(() => localStorage.getItem('tumesa.tokenenv')), null);
    assert.strictEqual(await y.pg.locator('#paso-codigos:visible').count(), 0, 'sin token no queda nada a la vista');
    bien('«Quitar el token» lo borra de este navegador y esconde los pasos que lo necesitan');
    await y.cerrar();
  }
  // ---- campeonato y K_env ----
  {
    const r = await abrir(b);
    await r.pg.waitForSelector('#campeonato option[value="' + T + '"]', { state: 'attached' });
    assert.deepStrictEqual(await r.pg.$$eval('#campeonato option', (o) => o.map((x) => x.value).filter(Boolean)), [T], 'solo los de tipo sp');
    await r.cerrar();
    const q = await abrir(b, { envios: null });
    await elegir(q.pg); await q.pg.waitForSelector('#campeonato-estado:has-text("todavía no están abiertos")');
    assert(await q.pg.locator('#campeonato-estado a[href^="publicar.html"]').count() === 1, 'enlace a publicar.html');
    assert.strictEqual(await q.pg.locator('#paso-codigos:visible').count(), 0, 'sin K_env no hay códigos');
    assert.strictEqual(q.w.peticiones.length, 0, 'ni una petición al Worker');
    bien('solo se pueden elegir campeonatos de tipo sp; sin envios.json «todavía no están abiertos», con enlace a publicar.html, y no se pide nada al Worker');
    await q.cerrar();
    for (const malo of [{ version: 1, k_env: 'corta' }, { version: 2, k_env: kEnv.toString('base64url') }, []]) {
      const m = await abrir(b, { envios: malo }); await elegir(m.pg); await m.pg.waitForSelector('#campeonato-estado:has-text("todavía no están abiertos")'); assert.strictEqual(m.w.peticiones.length, 0); await m.cerrar();
    }
    bien('un envios.json dañado cuenta como «no abiertos»: nunca se deriva otra clave');
  }
  // ---- reparto ----
  {
    const w = W.crear(), r = await abrir(b, { w }), pg = r.pg;
    await elegir(pg);
    await pg.waitForSelector('#codigos-generar');
    const filas = await pg.$$eval('#codigos-tabla tbody tr', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    assert.strictEqual(filas.length, 5); assert(filas[0].includes('Inventada-Imaginaria') && filas[0].includes('Ana Inventada') && filas[0].includes('Berta Imaginaria'), filas[0]);
    const cuerpo = await pg.innerText('#paso-codigos');
    assert.strictEqual((cuerpo.match(/Sin código de persona: identifícalo en el paso 6 de la mesa de control/g) || []).length, 3, 'Dora y los dos de la pareja 4');
    assert(/6 jugadores sin código/.test(await pg.textContent('#codigos-resumen')), await pg.textContent('#codigos-resumen'));
    await pg.click('#codigos-generar');
    await pg.waitForSelector('#reparto .tira');
    const tiras = await pg.$$eval('#reparto .tira', (l) => l.map((x) => ({ nombre: x.querySelector('.tira-nombre').textContent, codigo: x.querySelector('.tira-codigo').textContent })));
    assert.strictEqual(tiras.length, 6); assert(tiras.every((t) => C.esCodigo(t.codigo)) && new Set(tiras.map((t) => t.codigo)).size === 6);
    assert((await pg.textContent('#reparto-cabecera')).includes('SÚPER PRESTIGIO DE PRUEBA'), 'campeonato en la cabecera');
    // lo que hay en el Worker es lo que se enseña: cada jugador tiene su código y el sello sale de K_env y del código de persona
    assert.strictEqual(w.sellosActivos().length, 6);
    for (const [i, p] of [[0, personas[0]], [1, personas[1]], [2, personas[2]], [3, personas[3]], [4, personas[4]], [5, personas[5]]]) {
      const s = await selloDe(p); const cod = w.codigoDe(s); assert(cod, 'el sello de la persona ' + i + ' tiene código'); assert(tiras.some((t) => t.codigo === cod), 'y es el que se enseña');
    }
    assert(w.peticiones.filter((p) => p.ruta.endsWith('/codigos') && p.metodo === 'POST').length === 1);
    bien('«Generar los códigos que faltan»: 6 códigos, uno por jugador con código de persona, con el campeonato en la cabecera; los 3 sin identificar se dicen aparte y el Worker tiene los sellos de K_env');
    assert(await pg.isDisabled('#codigos-generar') || /todos tienen código/i.test(await pg.textContent('#codigos-resumen')), 'ya nadie falta');
    const codigos = tiras.map((t) => t.codigo);
    await sinCodigosEn(pg, codigos, 'tras generar');
    assert(!r.consola.some((c) => codigos.some((x) => c.includes(x))), 'ningún código en la consola');
    assert(w.peticiones.every((p) => !codigos.some((x) => p.ruta.includes(x))), 'ningún código en una dirección');
    bien('ningún código en localStorage, sessionStorage, cookies, título, dirección, atributos (data-*…) ni consola');
    // copiar
    await pg.click('#reparto-copiar');
    const copiado = await pg.evaluate(() => navigator.clipboard.readText());
    assert(copiado.startsWith('SÚPER PRESTIGIO DE PRUEBA\n') && codigos.every((c) => copiado.includes(c)) && /Pareja 1 · Inventada-Imaginaria/.test(copiado), copiado.slice(0, 120));
    bien('«Copiar todo» deja en el portapapeles el campeonato, cada pareja, cada nombre y su código');
    // ocultar
    assert(!(await pg.$eval('#reparto', (e) => e.classList.contains('desenfocado'))));
    await pg.click('#reparto-ocultar'); assert(await pg.$eval('#reparto', (e) => e.classList.contains('desenfocado')), 'se desenfoca con una clase');
    assert.strictEqual(await pg.$eval('#reparto .tira-codigo', (e) => e.hasAttribute('style')), false);
    await pg.click('#reparto-ocultar'); assert(!(await pg.$eval('#reparto', (e) => e.classList.contains('desenfocado'))));
    bien('«Ocultar» desenfoca (y «Mostrar» lo quita) con una clase CSS, sin estilos en línea');
    // imprimir
    await pg.click('#reparto-imprimir');
    assert.strictEqual(await pg.evaluate(() => window.__impreso), 0, 'antes avisa');
    assert((await pg.textContent('#reparto-aviso-pdf')).includes('Si eliges Guardar como PDF, ese archivo contiene los códigos.'));
    await pg.click('#reparto-imprimir-seguir'); assert.strictEqual(await pg.evaluate(() => window.__impreso), 1, 'imprime en esta misma página');
    assert.strictEqual(r.ctx.pages().length, 1, 'sin ventana nueva');
    await pg.emulateMedia({ media: 'print' });
    const visibles = await pg.evaluate(() => [...document.querySelectorAll('header.barra, footer.pie, #paso-conexion, #paso-campeonato, #cab')].filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== 'none').map((e) => e.id || e.tagName));
    assert.deepStrictEqual(visibles, [], 'al imprimir solo sale el reparto: ' + visibles);
    assert(await pg.$$eval('#reparto .tira', (l) => l.every((x) => getComputedStyle(x).breakInside === 'avoid' && x.getBoundingClientRect().height > 0)), 'las tiras no se parten');
    await pg.emulateMedia({ media: 'screen' });
    bien('«Imprimir tiras»: avisa de que el PDF contiene los códigos, imprime en la misma página (sin ventana nueva), con @media print solo se ve el reparto y las tiras no se parten');
    // ---- cerrar o recargar avisa; no se cambia de campeonato con códigos en pantalla ----
    const antesDeIrse = () => pg.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    assert.strictEqual(await antesDeIrse(), true, 'con códigos en pantalla, cerrar o recargar avisa');
    assert(await pg.isDisabled('#campeonato'), 'con códigos en pantalla no se cambia de campeonato');
    bien('con códigos en pantalla, cerrar o recargar avisa y no se puede cambiar de campeonato');
    // ---- «Ya los he guardado» ----
    const guardados = async (si = true) => { await pg.click('#reparto-guardados'); await pg.waitForSelector('#confirmar:not([hidden])'); await pg.click(si ? '#confirmar-si' : '#confirmar-no'); };
    await guardados(false); assert.strictEqual(await pg.locator('#reparto .tira').count(), 6, 'decir que no los deja como estaban');
    const antes = w.peticiones.length;
    await guardados(true);
    assert.strictEqual(await pg.locator('#reparto .tira').count(), 0); assert(await pg.$eval('#reparto', (e) => e.hidden));
    const texto = await pg.evaluate(() => document.body.innerText + document.documentElement.outerHTML);
    assert(codigos.every((c) => !texto.includes(c)), 'ni un código queda en la página');
    assert.strictEqual(await antesDeIrse(), false, 'sin códigos en pantalla, cerrar no avisa'); assert(!(await pg.isDisabled('#campeonato')));
    assert(/todos tienen código/i.test(await pg.textContent('#codigos-resumen')));
    assert.strictEqual(w.sellosActivos().length, 6, 'en el intermediario siguen valiendo');
    bien('«Ya los he guardado»: pide confirmación; con «No» todo sigue; con «Sí» vacía la lista y la memoria (ni un código en el texto ni en el HTML), quita el aviso de cerrar y no toca el intermediario');
    // ---- regenerar: jugador, pareja, mesa, campeonato (cada uno con su confirmación) ----
    const POST = () => w.peticiones.filter((x) => x.metodo === 'POST' && x.ruta.endsWith('/codigos')).length;
    const tirasAhora = () => pg.$$eval('#reparto .tira', (l) => l.map((x) => x.querySelector('.tira-codigo').textContent));
    const cambiado = async (antiguos) => { for (const c of antiguos) { const f = w.codigos.get(c); assert(f && f.estado === 'revocado', 'el código antiguo ' + c + ' ya no vale'); } };
    let n = POST();
    await pg.locator('#codigos-tabla .celda-jugadores button:has-text("Regenerar")').first().click(); await pg.waitForSelector('#confirmar:not([hidden])');
    assert(/Ana Inventada/.test(await pg.textContent('#confirmar-texto')) && await pg.isHidden('#confirmar-escribir'), 'jugador: confirma con su nombre');
    await pg.click('#confirmar-no'); assert.strictEqual(POST(), n, 'decir que no no manda nada'); assert.strictEqual(await pg.locator('#reparto .tira').count(), 0);
    await pg.locator('#codigos-tabla .celda-jugadores button:has-text("Regenerar")').first().click(); await pg.click('#confirmar-si'); await pg.waitForSelector('#reparto .tira');
    let ahora = await tirasAhora(); assert.strictEqual(ahora.length, 1); assert(!codigos.includes(ahora[0]));
    await cambiado([tiras[0].codigo].filter((c) => c)); assert.strictEqual(w.sellosActivos().length, 6);
    bien('regenerar un jugador: confirmación con su nombre, «No» no manda nada, «Sí» da un código nuevo y el anterior deja de valer');
    await guardados();
    const viejos = [...w.codigos.keys()].filter((c) => w.codigos.get(c).estado === 'activo');
    await pg.locator('#codigos-tabla button:has-text("Regenerar los de la pareja")').first().click(); await pg.click('#confirmar-si'); await pg.waitForSelector('#reparto .tira');
    ahora = await tirasAhora(); assert.strictEqual(ahora.length, 2); assert(ahora.every((c) => !viejos.includes(c)));
    assert.strictEqual(w.sellosActivos().length, 6); bien('regenerar una pareja: sus dos jugadores, códigos nuevos, todos los demás siguen igual');
    await guardados();
    await pg.click('#codigos-mesas summary'); n = POST();
    await pg.locator('#codigos-mesas button:has-text("Regenerar los de la mesa")').first().click(); await pg.click('#confirmar-si'); await pg.waitForSelector('#reparto .tira');
    ahora = await tirasAhora(); assert.strictEqual(ahora.length, 3, 'mesa 1: Ana, Berta y Carla (Dora no tiene código de persona)'); assert.strictEqual(POST(), n + 1);
    assert.strictEqual(w.sellosActivos().length, 6); bien('regenerar una mesa de la jornada abierta: solo sus jugadores con código de persona');
    await guardados();
    const todos = [...w.codigos.keys()].filter((c) => w.codigos.get(c).estado === 'activo'); n = POST();
    await pg.click('#regen-campeonato'); await pg.waitForSelector('#confirmar:not([hidden])');
    assert(await pg.isDisabled('#confirmar-si') && await pg.isVisible('#confirmar-escribir'), 'el campeonato entero pide escribir una palabra');
    await pg.fill('#confirmar-escribir', 'regener'); assert(await pg.isDisabled('#confirmar-si'));
    await pg.click('#confirmar-no'); assert.strictEqual(POST(), n);
    await pg.click('#regen-campeonato'); await pg.fill('#confirmar-escribir', 'REGENERAR'); assert(!(await pg.isDisabled('#confirmar-si'))); await pg.click('#confirmar-si'); await pg.waitForSelector('#reparto .tira');
    ahora = await tirasAhora(); assert.strictEqual(ahora.length, 6); assert(ahora.every((c) => !todos.includes(c))); await cambiado(todos);
    bien('regenerar todo el campeonato: hay que escribir REGENERAR; con «No» no pasa nada; con «Sí» los 6 códigos son nuevos y los 6 anteriores dejan de valer');
    await sinCodigosEn(pg, ahora, 'tras regenerar');
    // ---- al salir de la página se vacía ----
    await pg.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.strictEqual(await pg.locator('#reparto .tira').count(), 0); assert(await pg.$eval('#reparto', (e) => e.hidden));
    assert((await pg.evaluate(() => document.body.innerText)).split(/\s+/).every((p) => !ahora.includes(p)), 'pagehide vacía la pantalla');
    bien('al salir de la página (pagehide) la lista queda vacía en memoria y en pantalla');
    await r.cerrar();
  }
  // ---- 240 jugadores: 200 por llamada, y si la segunda falla se repite con los MISMOS códigos ----
  {
    const w = W.crear(), r = await abrir(b, { w, actual: actualGrande(), pers: personasGrande() }), pg = r.pg;
    await elegir(pg); await pg.waitForSelector('#codigos-generar:not([disabled])');
    let n = 0; w.fallarEn = (m, ruta) => { if (m === 'POST' && ruta === '/codigos') { n++; return n === 2; } return false; };
    await pg.click('#codigos-generar'); await pg.waitForSelector('#reparto-reintentar:not([hidden])');
    const posts = w.peticiones.filter((x) => x.metodo === 'POST' && x.ruta.endsWith('/codigos')).map((x) => JSON.parse(x.cuerpo).codigos);
    assert.deepStrictEqual(posts.map((l) => l.length), [200, 40], 'primero 200 y luego el resto');
    assert.strictEqual(w.sellosActivos().length, 200); assert(/Registrados: 200 de 240/.test(await pg.textContent('#reparto-estado')), await pg.textContent('#reparto-estado'));
    assert.strictEqual(await pg.locator('#reparto .tira.sin-registrar').count(), 40, 'los 40 sin registrar se marcan: no se entregan');
    await pg.click('#reparto-reintentar'); await pg.waitForSelector('#reparto-reintentar', { state: 'hidden' });
    const todas = w.peticiones.filter((x) => x.metodo === 'POST' && x.ruta.endsWith('/codigos')).map((x) => JSON.parse(x.cuerpo).codigos);
    assert.deepStrictEqual(todas[2].map((x) => x.codigo), todas[1].map((x) => x.codigo), 'el reintento lleva los mismos códigos');
    assert.strictEqual(w.sellosActivos().length, 240); assert.strictEqual(await pg.locator('#reparto .tira.sin-registrar').count(), 0);
    bien('240 códigos: 200 en la primera llamada y 40 en la segunda; si la segunda falla, lo registrado vale, lo demás se marca «sin registrar» y reintentar manda los mismos códigos');
    await r.cerrar();
  }
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
