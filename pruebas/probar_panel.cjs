// F3.3 · envios.html (el panel de envíos) en un navegador de verdad, contra un intermediario SIMULADO (pruebas/worker_simulado.cjs) y datos publicados inventados (page.route): nunca se llama a la red real.
// Conexión y token, elegir campeonato (solo sp), K_env, registrar las licencias de los jugadores (una sola llamada con la lista entera, repetible), los sin licencia y que ninguna licencia queda guardada en ningún sitio.
// Uso: node pruebas/probar_panel.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const Z = require('./panel_comun.cjs');
const { base, SERVIDOR, TOKEN, T, W, personas, kEnv, E, lic, actualChico, actualGrande, personasGrande, abrir, elegir, selloDe } = Z;
// A 320 px nada del panel se sale del ancho.
const sinCortes = async (pg, donde) => { await pg.setViewportSize({ width: 320, height: 800 }); const m = await pg.evaluate(() => { const a = window.innerWidth; return [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return (r.width || r.height) && (r.right > a + 0.5 || r.left < -0.5); }).map((e) => e.tagName + '.' + e.className); }); await pg.setViewportSize({ width: 1000, height: 900 }); assert.deepStrictEqual(m, [], donde + ': a 320 px se corta algo'); };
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
    assert.strictEqual(m.peticiones.length, 1); assert.strictEqual(m.peticiones[0].metodo, 'GET'); assert(/\/licencias$/.test(m.peticiones[0].ruta));
    assert.strictEqual(await x.pg.locator('#paso-licencias:visible').count(), 0); await x.cerrar();
    const g = W.crear(); const y = await abrir(b, { w: g }); await elegir(y.pg);
    await y.pg.waitForSelector('#conexion-estado:has-text("conexión con el intermediario funciona")');
    assert.strictEqual(await y.pg.evaluate(() => localStorage.getItem('tumesa.tokenenv')), TOKEN);
    assert(g.peticiones.every((p) => !p.ruta.includes(TOKEN) && p.cab.authorization === 'Bearer ' + TOKEN), 'el token solo va en la cabecera');
    bien('conexión: sin token no sale nada y manda a publicar.html; uno con forma rara no se usa; un 401 lo borra y lo dice; el bueno va solo en la cabecera Authorization');
    await y.pg.click('#token-env-quitar'); assert.strictEqual(await y.pg.evaluate(() => localStorage.getItem('tumesa.tokenenv')), null);
    assert.strictEqual(await y.pg.locator('#paso-licencias:visible').count(), 0, 'sin token no queda nada a la vista');
    bien('«Quitar el token» lo borra de este navegador y esconde los pasos que lo necesitan');
    await y.cerrar();
  }
  // ---- campeonato y K_env ----
  {
    const r = await abrir(b);
    await r.pg.waitForSelector('#campeonato option[value="' + T + '"]', { state: 'attached' });
    assert.deepStrictEqual(await r.pg.$$eval('#campeonato option', (o) => o.map((x) => x.value).filter(Boolean)), [T, Z.OTRO], 'los SP y las parejas en juego; las parejas terminadas no');
    await r.cerrar();
    const q = await abrir(b, { envios: null });
    await elegir(q.pg); await q.pg.waitForSelector('#campeonato-estado:has-text("todavía no están abiertos")');
    assert(await q.pg.locator('#campeonato-estado a[href^="publicar.html"]').count() === 1, 'enlace a publicar.html');
    assert.strictEqual(await q.pg.locator('#paso-licencias:visible').count(), 0, 'sin K_env no hay licencias');
    assert.strictEqual(q.w.peticiones.length, 0, 'ni una petición al Worker');
    bien('solo se pueden elegir los SP y las parejas en juego (no las terminadas ni otros tipos); sin envios.json «todavía no están abiertos», con enlace a publicar.html, y no se pide nada al Worker');
    await q.cerrar();
    for (const malo of [{ version: 1, k_env: 'corta' }, { version: 2, k_env: kEnv.toString('base64url') }, []]) {
      const m = await abrir(b, { envios: malo }); await elegir(m.pg); await m.pg.waitForSelector('#campeonato-estado:has-text("todavía no están abiertos")'); assert.strictEqual(m.w.peticiones.length, 0); await m.cerrar();
    }
    bien('un envios.json dañado cuenta como «no abiertos»: nunca se deriva otra clave');
  }
  // ---- registrar licencias ----
  {
    const w = W.crear(), r = await abrir(b, { w }), pg = r.pg;
    await elegir(pg);
    await pg.waitForSelector('#licencias-registrar');
    assert.strictEqual(await pg.textContent('#t-licencias'), '3. Licencias de los jugadores');
    assert.strictEqual(await pg.locator('#reparto, #codigos-generar, #regen-campeonato, #reparto-copiar, #reparto-imprimir').count(), 0, 'ya no hay nada que generar, copiar ni imprimir');
    const filas = await pg.$$eval('#licencias-tabla tbody tr', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    assert.strictEqual(filas.length, 5); assert(filas[0].includes('Inventada-Imaginaria') && filas[0].includes('Ana Inventada') && filas[0].includes('Berta Imaginaria'), filas[0]);
    const cuerpo = await pg.innerText('#paso-licencias');
    assert.strictEqual((cuerpo.match(/Sin identificar: búscalo en el paso 6 de la mesa de control/g) || []).length, 3, 'Dora y los dos de la pareja 4');
    assert(!/c[óo]digo de persona/i.test(await pg.textContent('body')), 'el panel de envíos no nombra los códigos de persona');
    assert(/6 jugadores sin registrar/.test(await pg.textContent('#licencias-resumen')), await pg.textContent('#licencias-resumen'));
    assert(!/\d{2}\/\d{4}|1002|1003/.test(cuerpo), 'el panel no enseña ninguna licencia');
    await pg.click('#licencias-registrar');
    await pg.waitForFunction(() => /Todas las licencias están registradas/.test(document.querySelector('#licencias-resumen').textContent));
    assert.strictEqual(await pg.textContent('#licencias-estado'), 'Registradas 6 licencias.');
    // lo que hay en el Worker: una entrada por jugador con persona y licencia; el sello sale de K_env y del código de persona, la clave de K_env y de las 4 cifras
    assert.strictEqual(w.entradas.size, 6);
    const k = await E.claves(new Uint8Array(kEnv));
    for (const [i, p, n] of [[0, personas[0], 2], [1, personas[1], 3], [2, personas[2], 4], [3, personas[3], 6], [4, personas[4], 7], [5, personas[5], 10]]) {   // n: la licencia inventada de esa persona (2·id o 2·id + 1)
      const s = await selloDe(p), x = w.entradas.get(s); assert(x, 'el sello de la persona ' + i + ' está registrado');
      assert.strictEqual(x.clave, await E.clave4(k, T, E.cuatroCifras(lic(n))), 'su clave sale de K_env y de las 4 cifras de su licencia');
    }
    const puts = w.peticiones.filter((p) => p.ruta.endsWith('/licencias') && p.metodo === 'PUT');
    assert.strictEqual(puts.length, 1); const cuerpoPut = JSON.parse(puts[0].cuerpo);
    assert.deepStrictEqual(Object.keys(cuerpoPut), ['entradas']); assert(cuerpoPut.entradas.every((x) => Object.keys(x).sort().join() === 'clave,pareja,puesto,sello' && Number.isInteger(x.pareja)));
    // Sello y clave son 22 caracteres al azar («Ana» sale por casualidad); arriba se comprueban los seis: se quitan y se busca en el resto.
    const sinAzar = JSON.stringify(cuerpoPut, (k, v) => ((k === 'sello' || k === 'clave') && /^[A-Za-z0-9_-]{22}$/.test(v) ? '' : v));
    for (const prohibido of ['99/', '/10', 'Ana', 'Berta', 'Inventada']) assert(!sinAzar.includes(prohibido), 'al Worker no llega ' + prohibido);
    assert.strictEqual(await pg.locator('#licencias-tabla .jugador-estado:has-text("Registrada")').count(), 6);
    bien('«Registrar licencias»: una sola llamada PUT con una entrada por jugador con código de persona y licencia (sello, clave, pareja, puesto); los 3 sin identificar se dicen aparte; ni licencias ni nombres llegan al Worker ni se enseñan en el panel');
    const todasCifras = [2, 3, 4, 6, 7, 10].flatMap((n) => [lic(n), E.cuatroCifras(lic(n))]);
    // Como sinCodigosEn de panel_comun, pero sin mirar dentro de la huella: es un SHA-256 distinto cada vez y en 64 cifras hexadecimales «1002» sale por azar.
    const rastro = await pg.evaluate(() => ({ ls: { ...localStorage }, ss: { ...sessionStorage }, titulo: document.title, url: location.href, ck: document.cookie,
      attrs: [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name + '=' + a.value)).join('\n'), dbs: indexedDB.databases ? indexedDB.databases().then((d) => d.map((x) => x.name).join()) : '' }));
    const huella = 'tumesa.huella.' + T;
    assert(/^[0-9a-f]{64}$/.test(rastro.ls[huella]), 'la huella es un SHA-256 y nada más');
    rastro.ls[huella] = '';
    for (const c of todasCifras) for (const [k, v] of Object.entries(rastro)) assert(!(typeof v === 'string' ? v : JSON.stringify(v)).includes(c), `tras registrar: el código ${c} aparece en ${k}`);
    assert(!r.consola.some((c) => todasCifras.some((x) => c.includes(x))), 'ninguna licencia en la consola');
    assert(w.peticiones.every((p) => !todasCifras.some((x) => p.ruta.includes(x))), 'ninguna licencia en una dirección');
    bien('ninguna licencia ni sus 4 cifras en localStorage, sessionStorage, cookies, título, dirección, atributos (data-*…) ni consola');
    // volver a registrar: la lista nueva sustituye a la anterior (se puede repetir cuando cambia algo)
    assert(await pg.isDisabled('#licencias-registrar'), 'todo registrado: «Registrar licencias» en gris');
    await pg.click('#licencias-modificar'); await pg.click('#confirmar-si'); await pg.fill('#confirmar-escribir', 'MODIFICAR'); await pg.click('#confirmar-si'); await pg.waitForFunction(() => document.querySelectorAll('#licencias-estado').length && /Registradas 6/.test(document.querySelector('#licencias-estado').textContent));
    assert.strictEqual(w.peticiones.filter((p) => p.ruta.endsWith('/licencias') && p.metodo === 'PUT').length, 2); assert.strictEqual(w.entradas.size, 6);
    bien('«Registrar licencias» se puede repetir: otra llamada con la lista entera, sin duplicar nada');
    // sin recordatorios de copiar o imprimir: el panel no guarda ni deja en el portapapeles nada de los jugadores
    assert.strictEqual(await pg.evaluate(() => window.__impreso), 0);
    await r.cerrar();
  }
  // ---- un jugador sin licencia en los datos: «sin identificar», no se registra; dos con las mismas 4 cifras: se avisa ----
  {
    const act = actualChico(); act.participantes = act.participantes.map((p) => (p.id === 1 ? { ...p, j2_licencia: null } : p.id === 3 ? { ...p, j1_licencia: '98/' + lic(2).slice(3) } : p));   // Berta sin licencia; Eva con las cifras de Ana
    const w = W.crear(), r = await abrir(b, { w, actual: act }), pg = r.pg; await elegir(pg); await pg.waitForSelector('#licencias-registrar');
    const resumen = await pg.textContent('#licencias-resumen');
    assert(/1 jugador sin licencia en los datos \(sin identificar\): Berta Imaginaria \(pareja 1\)\. No pueden enviar; envía su compañero o la otra pareja\./.test(resumen), resumen);
    assert(/comparte las 4 cifras .*Ana Inventada \(pareja 1\) y Eva Inventada \(pareja 3\).*elegirán su nombre/.test(resumen), resumen);
    assert.strictEqual(await pg.locator('#licencias-tabla .jugador-estado:has-text("Sin licencia en los datos")').count(), 1);
    await pg.click('#licencias-registrar'); await pg.waitForFunction(() => /Registradas 5/.test(document.querySelector('#licencias-estado').textContent));
    assert.strictEqual(w.entradas.size, 5, 'sin la licencia de Berta: 5');
    assert(!w.entradas.has(await selloDe(personas[1])), 'Berta no está registrada'); await sinCortes(pg, 'sin licencia y cifras compartidas');
    await r.cerrar();
  }
  bien('sin licencia en los datos: «sin identificar» (no se registra, lo dice con quién envía en su lugar); mismas 4 cifras: se avisa de que elegirán su nombre');
  // ---- 240 jugadores: una sola llamada (hasta 1200), y si falla se puede repetir ----
  {
    const w = W.crear(), r = await abrir(b, { w, actual: actualGrande(), pers: personasGrande() }), pg = r.pg;
    await elegir(pg); await pg.waitForSelector('#licencias-registrar:not([disabled])');
    let n = 0; w.fallarEn = (m, ruta) => { if (m === 'PUT' && ruta === '/licencias') { n++; return n === 1; } return false; };
    await pg.click('#licencias-registrar'); await pg.waitForFunction(() => document.querySelector('#licencias-estado').classList.contains('malo'));
    assert(/Prueba otra vez antes de dar el enlace a los jugadores/.test(await pg.textContent('#licencias-estado')), await pg.textContent('#licencias-estado'));
    assert.strictEqual(w.entradas.size, 0, 'si falla no queda nada a medias'); assert(!(await pg.isDisabled('#licencias-registrar')), 'se puede repetir');
    await pg.click('#licencias-registrar'); await pg.waitForFunction(() => /Registradas 240/.test(document.querySelector('#licencias-estado').textContent));
    const puts = w.peticiones.filter((x) => x.metodo === 'PUT' && x.ruta.endsWith('/licencias')).map((x) => JSON.parse(x.cuerpo).entradas);
    assert.deepStrictEqual(puts.map((l) => l.length), [240, 240], 'una sola llamada con los 240, también al repetir'); assert.strictEqual(w.entradas.size, 240);
    bien('240 jugadores: una sola llamada con todos; si falla no queda nada a medias, lo dice y repetir manda la lista entera');
    await r.cerrar();
  }
  // ---- el botón queda desactivado mientras se registra y, si se activa a la fuerza, no manda otra llamada ----
  {
    const w = W.crear(), r = await abrir(b, { w }), pg = r.pg;
    await elegir(pg); await pg.waitForSelector('#licencias-registrar:not([disabled])');
    w.tarda = 400; await pg.click('#licencias-registrar'); await pg.waitForFunction(() => document.querySelector('#licencias-registrar').disabled);
    await pg.evaluate(() => { const bt = document.querySelector('#licencias-registrar'); bt.disabled = false; bt.click(); });
    await pg.waitForFunction(() => /Registradas 6/.test(document.querySelector('#licencias-estado').textContent)); w.tarda = 0;
    assert.strictEqual(w.peticiones.filter((x) => x.metodo === 'PUT').length, 1, 'ya estaba ocupado: una sola llamada');
    await r.cerrar();
  }
  bien('B3: mientras se registran las licencias el botón queda desactivado y, si se activa a la fuerza, no manda otra llamada');
  // ---- B7: con ?d=datos/_prueba el panel no crea el cliente del Worker; solo lo activa una marca que ponen las pruebas, no la dirección ni el almacenamiento ----
  {
    for (const o of [{}, { sufijo: '&__panelDePrueba=1&pruebas=1&marca=true#__panelDePrueba', alIniciar: () => { for (const a of [localStorage, sessionStorage]) for (const k of ['__panelDePrueba', 'pruebas', 'tumesa.pruebas']) a.setItem(k, 'true'); } }]) {
      const w = W.crear(), r = await abrir(b, { w, marca: false, ...o }); await elegir(r.pg);
      await r.pg.waitForSelector('#campeonato-estado:has-text("modo de prueba")');
      assert(/no habla con el intermediario/.test(await r.pg.textContent('#campeonato-estado')), await r.pg.textContent('#campeonato-estado'));
      await r.pg.waitForTimeout(300); assert.strictEqual(w.peticiones.length, 0, 'ni una petición al Worker: el token no sale'); assert(await r.pg.isHidden('#paso-licencias'));
      await r.cerrar();
    }
    const dir = path.join(__dirname, '../assets'), fuentes = fs.readdirSync(dir).filter((x) => x.endsWith('.js') && /__panelDePrueba/.test(fs.readFileSync(path.join(dir, x), 'utf8')));
    assert.deepStrictEqual(fuentes, ['panel.js'], 'la marca solo se mira en panel.js');
    const usos = fs.readFileSync(path.join(dir, 'panel.js'), 'utf8').split('\n').filter((l) => /__panelDePrueba/.test(l));
    assert(usos.length === 1 && /raiz\.__panelDePrueba === true/.test(usos[0]) && !/location|localStorage|sessionStorage|URLSearchParams|qs\b|cookie|hash|search/.test(usos[0]), 'la marca es una propiedad de la ventana: ' + usos.join(' | '));
    const w = W.crear(), r = await abrir(b, { w }); await elegir(r.pg); await r.pg.waitForSelector('#paso-licencias:not([hidden])'); assert(w.peticiones.length > 0); await r.cerrar();
  }
  bien('B7: en modo de prueba, sin la marca de las pruebas, el panel no crea el cliente del Worker (ninguna petición, aunque la dirección o el almacenamiento digan «prueba»); con ella, funciona como siempre');
  // ---- los terminados no salen salvo con «Ver también los terminados» ----
  {
    const e = (id, tipo, estado) => ({ id, nombre: id.toUpperCase(), tipo, estado, n_jornadas: 14, jornada_actual: 3 });
    const vivos = [e('sp-vivo', 'sp', 'en_juego'), e('parejas-vivas', 'parejas', 'en_juego'), e('equipos-vivos', 'equipos', 'proximo')];
    const fin = [e(T, 'sp', 'terminado'), e('parejas-fin', 'parejas', 'terminado'), e('equipos-fin', 'equipos', 'terminado')];
    const ind = (torneos) => ({ version: '1.0', publicado: '2026-12-07T10:00:00Z', torneos });
    const opciones = (pg) => pg.$$eval('#campeonato option', (o) => o.map((x) => x.value).filter(Boolean));
    const textos = (pg) => pg.$$eval('#campeonato option', (o) => o.slice(1).map((x) => x.textContent));
    const actual = actualChico(); actual.torneo.estado = 'terminado';

    const s = await abrir(b, { ind: ind(vivos) }); await s.pg.waitForSelector('#campeonato option[value="sp-vivo"]', { state: 'attached' });
    assert(await s.pg.isHidden('#terminados-caja'), 'sin terminados no sale la casilla'); await s.cerrar();

    const r = await abrir(b, { actual, ind: ind([...vivos, ...fin]) }); await r.pg.waitForSelector('#campeonato option[value="sp-vivo"]', { state: 'attached' });
    assert.deepStrictEqual(await opciones(r.pg), vivos.map((x) => x.id), 'los terminados no salen');
    assert(await r.pg.isVisible('#terminados-caja') && !(await r.pg.isChecked('#ver-terminados')), 'la casilla, sin marcar');
    await r.pg.check('#ver-terminados');
    assert.deepStrictEqual(await opciones(r.pg), [...vivos, ...fin].map((x) => x.id), 'con la casilla salen los tres tipos');
    assert.deepStrictEqual(await textos(r.pg), [...vivos.map((x) => x.nombre), ...fin.map((x) => x.nombre + ' (terminado)')]);
    await sinCortes(r.pg, 'con la casilla');
    await elegir(r.pg); await r.pg.waitForSelector('#paso-licencias:not([hidden])');
    if (!(await r.pg.isVisible('#licencias-registrar'))) await r.pg.click('#plegar-licencias > summary');
    await r.pg.click('#licencias-registrar'); await r.pg.waitForSelector('#licencias-estado:has-text("Registradas")');
    await r.pg.selectOption('#campeonato', ''); await elegir(r.pg); await r.pg.waitForSelector('#paso-cierre:not([hidden])');
    await r.pg.click('#plegar-cierre > summary'); await r.pg.waitForSelector('#cierre-abrir:not([disabled])');
    await r.pg.click('#cierre-abrir'); await r.pg.click('#confirmar-si'); await r.pg.fill('#confirmar-escribir', 'CERRAR'); await r.pg.click('#confirmar-si');
    await r.pg.waitForSelector('#cierre-reabrir:not([disabled])');
    await r.pg.click('#cierre-reabrir'); await r.pg.click('#confirmar-si'); await r.pg.fill('#confirmar-escribir', 'REABRIR'); await r.pg.click('#confirmar-si');
    await r.pg.waitForSelector('#cierre-abrir:not([disabled])');
    await r.pg.uncheck('#ver-terminados');
    assert.deepStrictEqual([await r.pg.inputValue('#campeonato'), await opciones(r.pg)], ['', vivos.map((x) => x.id)], 'vuelve a «Elige un campeonato…»');
    for (const id of ['#paso-licencias', '#paso-jornada', '#paso-excel', '#paso-cierre', '#envio-enlace']) assert(await r.pg.isHidden(id), id + ' se oculta');
    await r.cerrar();

    const v = await abrir(b, { ind: ind(fin) }); await v.pg.waitForSelector('#campeonato-estado:has-text("Ver también los terminados")');
    assert.deepStrictEqual(await opciones(v.pg), []);
    await v.pg.check('#ver-terminados'); assert.strictEqual(await v.pg.textContent('#campeonato-estado'), '', 'con la casilla el aviso sobra');
    await v.pg.uncheck('#ver-terminados'); await v.pg.waitForSelector('#campeonato-estado:has-text("Ver también los terminados")');
    await v.cerrar();
  }
  bien('terminados: fuera de la lista hasta marcar la casilla; se cierran y reabren igual; con solo terminados el aviso nombra la casilla');
  // ---- B8: dentro de otra página (clickjacking) el panel no se abre ----
  {
    const w = W.crear(), r = await abrir(b, { w, enMarco: true }), f = r.marco;
    await f.waitForSelector('#conexion-estado:has-text("otra página")');
    assert(await f.isHidden('#paso-campeonato') && await f.isHidden('#paso-licencias'), 'ni el selector de campeonato');
    await r.pg.waitForTimeout(300); assert.strictEqual(w.peticiones.length, 0, 'no sale nada hacia el Worker'); assert.strictEqual(await f.locator('#campeonato option').count(), 1, 'no ha leído la lista de campeonatos');
    await r.cerrar();
  }
  bien('B8: envios.html dentro de otra página no se abre: lo dice, no enseña campeonatos y no habla con el Worker');
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(1); });
