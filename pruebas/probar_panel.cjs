// F3.3 · envios.html (el panel de envíos) en un navegador de verdad, contra un intermediario SIMULADO (pruebas/worker_simulado.cjs) y datos publicados inventados (page.route): nunca se llama a la red real.
// Conexión y token, elegir campeonato (solo sp), K_env, reparto de códigos (una sola vez, 200 por llamada, repetible), regenerar con sus confirmaciones y que ningún código queda guardado en ningún sitio.
// Uso: node pruebas/probar_panel.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { base, SERVIDOR, TOKEN, T, W, personas, kEnv, C, actualGrande, personasGrande, abrir, elegir, sinCodigosEn, selloDe } = Z;
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };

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
    await pg.waitForFunction(() => /todos tienen código/i.test(document.querySelector('#codigos-resumen').textContent));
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
  // ---- B3: regenerar (jugador, pareja, mesa) con las mismas cautelas que «Generar»: desactivado mientras se trabaja y sin efecto si ya hay algo en marcha ----
  {
    const w = W.crear(), r = await abrir(b, { w }), pg = r.pg;
    await elegir(pg); await pg.waitForSelector('#codigos-generar:not([disabled])');
    const posts = () => w.peticiones.filter((x) => x.metodo === 'POST' && x.ruta.endsWith('/codigos')).length;
    w.tarda = 400; await pg.click('#codigos-generar'); await pg.waitForFunction(() => document.querySelector('#codigos-generar').disabled);
    const activos = () => pg.evaluate(() => [...document.querySelectorAll('#codigos-tabla button, #codigos-mesas button, #codigos-generar, #regen-campeonato')].filter((x) => !x.disabled).map((x) => x.textContent.trim()));
    assert.deepStrictEqual(await activos(), [], 'mientras se registran los códigos: ni generar, ni regenerar a un jugador, una pareja o una mesa, ni todo el campeonato');
    assert(await pg.locator('#codigos-tabla button').count() > 3, 'hay botones de jugador y de pareja que mirar');
    await pg.evaluate(() => { const bt = document.querySelector('#codigos-tabla .jugador-fila button'); bt.disabled = false; bt.click(); });   // aunque alguien lo active a la fuerza
    await pg.evaluate(() => { const bt = [...document.querySelectorAll('#codigos-tabla button')].find((x) => /pareja/.test(x.textContent)); bt.disabled = false; bt.click(); });
    await pg.waitForTimeout(200); assert(await pg.isHidden('#confirmar'), 'regenerar no hace nada si ya está ocupado: ni pregunta');
    await pg.waitForSelector('#reparto .tira'); w.tarda = 0;
    await pg.waitForFunction(() => !document.querySelector('#regen-campeonato').disabled); assert.strictEqual(posts(), 1);
    assert(await activos().then((l) => l.length > 3), 'al terminar vuelven a estar activos');
    await r.cerrar();
  }
  bien('B3: regenerar por jugador, pareja y mesa queda desactivado mientras se registran códigos y, si se activa a la fuerza, no hace nada (ni pregunta)');
  // ---- B7: con ?d=datos/_prueba el panel no crea el cliente del Worker; solo lo activa una marca que ponen las pruebas, no la dirección ni el almacenamiento ----
  {
    for (const o of [{}, { sufijo: '&__panelDePrueba=1&pruebas=1&marca=true#__panelDePrueba', alIniciar: () => { for (const a of [localStorage, sessionStorage]) for (const k of ['__panelDePrueba', 'pruebas', 'tumesa.pruebas']) a.setItem(k, 'true'); } }]) {
      const w = W.crear(), r = await abrir(b, { w, marca: false, ...o }); await elegir(r.pg);
      await r.pg.waitForSelector('#campeonato-estado:has-text("modo de prueba")');
      assert(/no habla con el intermediario/.test(await r.pg.textContent('#campeonato-estado')), await r.pg.textContent('#campeonato-estado'));
      await r.pg.waitForTimeout(300); assert.strictEqual(w.peticiones.length, 0, 'ni una petición al Worker: el token no sale'); assert(await r.pg.isHidden('#paso-codigos'));
      await r.cerrar();
    }
    const dir = path.join(__dirname, '../assets'), fuentes = fs.readdirSync(dir).filter((x) => x.endsWith('.js') && /__panelDePrueba/.test(fs.readFileSync(path.join(dir, x), 'utf8')));
    assert.deepStrictEqual(fuentes, ['panel.js'], 'la marca solo se mira en panel.js');
    const usos = fs.readFileSync(path.join(dir, 'panel.js'), 'utf8').split('\n').filter((l) => /__panelDePrueba/.test(l));
    assert(usos.length === 1 && /raiz\.__panelDePrueba === true/.test(usos[0]) && !/location|localStorage|sessionStorage|URLSearchParams|qs\b|cookie|hash|search/.test(usos[0]), 'la marca es una propiedad de la ventana: ' + usos.join(' | '));
    const w = W.crear(), r = await abrir(b, { w }); await elegir(r.pg); await r.pg.waitForSelector('#paso-codigos:not([hidden])'); assert(w.peticiones.length > 0); await r.cerrar();
  }
  bien('B7: en modo de prueba, sin la marca de las pruebas, el panel no crea el cliente del Worker (ninguna petición, aunque la dirección o el almacenamiento digan «prueba»); con ella, funciona como siempre');
  // ---- B8: dentro de otra página (clickjacking) el panel no se abre ----
  {
    const w = W.crear(), r = await abrir(b, { w, enMarco: true }), f = r.marco;
    await f.waitForSelector('#conexion-estado:has-text("otra página")');
    assert(await f.isHidden('#paso-campeonato') && await f.isHidden('#paso-codigos'), 'ni el selector de campeonato');
    await r.pg.waitForTimeout(300); assert.strictEqual(w.peticiones.length, 0, 'no sale nada hacia el Worker'); assert.strictEqual(await f.locator('#campeonato option').count(), 1, 'no ha leído la lista de campeonatos');
    await r.cerrar();
  }
  bien('B8: envios.html dentro de otra página no se abre: lo dice, no enseña campeonatos y no habla con el Worker');
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
