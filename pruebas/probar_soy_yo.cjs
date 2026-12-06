// Prueba, en un navegador (Playwright), del «Soy yo» de toda la web: se guarda SOLO el código de persona (localStorage, sin cookies), el botón sale junto al nombre en la portada, en la ficha
// completa y dentro de un torneo (en parejas: «Esta es mi pareja» y se pregunta cuál de las dos), al entrar en un torneo donde juega se abre la Clasificación y se baja a su fila una sola vez,
// «No soy yo» lo borra y, si el navegador no deja guardar, no pasa nada. Sin código (campeonatos de antes) sigue por torneo.
// Todo INVENTADO y servido cifrado con la contraseña de prueba: no se toca datos/.
// Uso: node pruebas/probar_soy_yo.cjs [url-base, por defecto http://localhost:8765]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba';

const sobre = (obj) => JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(obj)));
const leerDato = (t, f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', t, f), 'utf8'));
const [cM, cT, cP, cR, cI, cViejo] = Array.from({ length: 6 }, () => P.nuevo());
const J = { cM, cT, cP, cR, cI };

// Cuatro campeonatos de parejas (el 1 de cada uno con jugadores inventados), uno individual y uno «de antes» sin códigos; el ranking lleva a Matilde con su código.
function datos() {
  const rk0 = leerDato('ranking-otros-nombres', 'actual.json');
  const ranking = [['Matilde', 'Ruiz', 'Soler', '46/ 7001', cM], ['Berta', 'Gil', '', '46/ 7002', null]].map(([nombre, apellido1, apellido2, licencia, codigo], i) => ({ ...rk0.ranking[0], puesto: i + 1, empate: false, nombre, apellido1,
    ...(apellido2 ? { apellido2 } : {}), licencia, licencia_ant: null, total: 900 - i * 100, puntos: [900 - i * 100, 0, 0, 0, 0, 0], otros_nombres: undefined, ...(codigo ? { codigo } : {}) }));
  const rkDoc = { ...rk0, version: '1.6', torneo: { ...rk0.torneo, id: 'ranking-une', n_jugadores: ranking.length }, ranking };
  const base0 = leerDato('parejas-ejemplo-2026-11-14', 'actual.json'), j10 = leerDato('parejas-ejemplo-2026-11-14', 'jornada_01.json');
  const ind0 = leerDato('individual-ejemplo-2026-11-14', 'actual.json'), i10 = leerDato('individual-ejemplo-2026-11-14', 'jornada_01.json');
  const mapa = {}, torneos = [{ id: 'ranking-une', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-16', estado: 'en_juego', jornada_actual: 3, n_jornadas: 5, n_participantes: ranking.length, ganador: null }];
  mapa['ranking-une/actual.json'] = rkDoc;
  let pj = P.vacio();
  const poner = (id, nombre, fecha, doc, j1, cambios, codigos) => {
    const par = JSON.parse(JSON.stringify(doc)); par.torneo = { ...par.torneo, id, nombre, fecha };
    par.participantes = par.participantes.map((p) => (p.id === 1 ? { ...p, ...cambios } : p));
    const jo = JSON.parse(JSON.stringify(j1)); jo.torneo = par.torneo; jo.participantes = par.participantes;
    mapa[id + '/actual.json'] = par; mapa[id + '/jornada_01.json'] = jo; mapa[id + '/jornada_02.json'] = par;
    torneos.push({ id, nombre, tipo: par.torneo.tipo, temporada: null, fecha, estado: 'en_juego', jornada_actual: 2, n_jornadas: 7, n_participantes: par.participantes.length, ganador: null });
    if (codigos) pj = P.conTorneo(pj, id, { 1: codigos });
  };
  const pareja = (n1, a1, a21, n2, a2) => ({ j1_nombre: n1, j1_apellido1: a1, ...(a21 ? { j1_apellido2: a21 } : {}), j2_nombre: n2, j2_apellido1: a2, corto: `${a1}-${a2}` });
  poner('c-segle', 'TORNEO SEGLE', '2026-10-03', base0, j10, pareja('Maty', 'Ruiz', '', 'Toni', 'Ballester'), [cM, cT]);
  poner('c-alboraya', 'TORNEO ALBORAYA', '2026-11-07', base0, j10, pareja('Matilde', 'Ruiz', 'Soler', 'Toni', 'Ballester'), [cM, cT]);
  poner('c-nadal', 'TORNEO NADAL', '2026-11-21', base0, j10, pareja('Pau', 'Nadal', 'Mas', 'Rosa', 'Gil'), [cP, cR]);
  poner('c-viejo', 'TORNEO DE ANTES', '2026-05-09', base0, j10, pareja('Eloy', 'Sanz', 'Roca', 'Lola', 'Mora'), null);                  // sin códigos de persona
  poner('i-ejemplo', 'INDIVIDUAL DE EJEMPLO', '2026-12-05', ind0, i10, { j1_nombre: 'Nuria', j1_apellido1: 'Pons', corto: 'Nuria Pons' }, [cI]);
  pj = P.conAlias(pj, { [cViejo]: cM });                                                  // un código que se unió al de Matilde
  mapa['indice.json'] = { version: '1.0', publicado: '2026-12-05T18:30:00Z', torneos };
  mapa['personas.json'] = pj;
  return { mapa };
}

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  async function nueva(w, { yo = null, bloquear = false, personas = null } = {}) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    await K.recordarPrueba(ctx);
    const d = datos();
    if (personas === 'falta') delete d.mapa['personas.json']; else if (personas === 'malo') d.mapa['personas.json'] = { v: 9, torneos: 'no' };
    await ctx.route('**/datos/_prueba/**', (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^.*\/datos\/_prueba\//, '');
      if (d.mapa[rel]) route.fulfill({ status: 200, contentType: 'application/json', body: sobre(d.mapa[rel]) }); else route.continue();
    });
    await ctx.addInitScript(({ yo, bloquear }) => {
      window.__scrolls = [];
      const f = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...a) { window.__scrolls.push(this.id || this.tagName); return f.apply(this, a); };
      if (yo && !sessionStorage.getItem('yo-puesto')) { sessionStorage.setItem('yo-puesto', '1'); localStorage.setItem('tumesa.yo', yo); }
      if (bloquear) {                                                                      // el navegador no deja guardar ni leer «Soy yo»
        const set = Storage.prototype.setItem, get = Storage.prototype.getItem;
        Storage.prototype.setItem = function (k, v) { if (k === 'tumesa.yo') throw new DOMException('bloqueado', 'QuotaExceededError'); return set.call(this, k, v); };
        Storage.prototype.getItem = function (k) { if (k === 'tumesa.yo') throw new DOMException('bloqueado', 'SecurityError'); return get.call(this, k); };
      }
    }, { yo, bloquear });
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errs.push('consola: ' + m.text()));
    return { ctx, pg, errs };
  }
  const guardadoYo = (pg) => pg.evaluate(() => localStorage.getItem('tumesa.yo'));
  const portada = async (pg) => { await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta'); };
  const escribe = async (pg, t) => { await pg.fill('#buscar', t); await pg.waitForTimeout(450); await pg.waitForSelector('#resultados .persona h3, #resultados .aviso', { timeout: 5000 }); };
  const torneo = async (pg, q) => { await pg.goto(`${base}/torneo.html?${q}&${D}`); await pg.waitForSelector('#pestanas a'); await pg.waitForFunction(() => document.querySelector('#contenido') && document.querySelector('#contenido').children.length > 0); };
  const pestana = (pg) => pg.locator('#pestanas a[aria-current="page"]').innerText();
  const sinDesborde = (pg, sel) => pg.evaluate((s) => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(s)].every((e) => { const r = e.getBoundingClientRect(); return r.width === 0 || (r.left >= -1 && r.right <= innerWidth + 1); }), sel);

  for (const w of [320, 390]) {
    console.log(`A ${w} px · la portada`);
    {
      const { ctx, pg, errs } = await nueva(w);
      await portada(pg);
      await escribe(pg, 'matilde');
      const card = pg.locator('#resultados .persona').first();
      const h3 = card.locator('.persona-cab h3'), boton = card.locator('.persona-cab .soy-yo');
      assert.strictEqual((await h3.innerText()).trim(), 'Matilde Ruiz Soler');
      assert.strictEqual((await boton.innerText()).trim(), 'Soy yo');
      const bh = await h3.boundingBox(), bb = await boton.boundingBox();
      if (w === 390) assert(Math.abs(bb.y - bh.y) < bh.height + 12, 'el botón va junto al nombre: ' + JSON.stringify([bh, bb]));
      assert.strictEqual(await sinDesborde(pg, '#resultados *'), true, `la tarjeta desborda a ${w} px`);
      assert.strictEqual(await guardadoYo(pg), null, 'no se guarda nada hasta que se pide');
      await boton.click();
      assert.strictEqual(await guardadoYo(pg), cM, 'se guarda solo el código de persona');
      assert.strictEqual((await boton.innerText()).trim(), 'No soy yo');
      const claves = await pg.evaluate(() => Object.keys(localStorage).sort());
      assert(claves.every((k) => /^tumesa\.(yo|clave)/.test(k)), 'solo las claves de siempre y «yo»: ' + claves);
      const todo = await pg.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
      assert(!/Matilde|Ruiz|Soler|Toni|7001/.test(todo.replace(/tumesa\.clave[^"]*":"[^"]*"/, '')), 'ni nombres ni licencias en el navegador');
      assert.deepStrictEqual(await ctx.cookies(), [], 'sin cookies');
      assert.strictEqual(await pg.evaluate(() => document.cookie), '');
      await boton.click();
      assert.strictEqual(await guardadoYo(pg), null, '«No soy yo» lo borra');
      assert.strictEqual((await boton.innerText()).trim(), 'Soy yo');
      assert.deepStrictEqual(errs, []);
      bien(`la tarjeta de la portada lleva «Soy yo» junto al nombre (${w} px sin desborde); guarda solo el código, sin cookies ni nombres; «No soy yo» lo borra`);
      await ctx.close();
    }
  }

  console.log('B · dentro de un torneo, en parejas');
  for (const w of [320, 390]) {
    const { ctx, pg, errs } = await nueva(w);
    await torneo(pg, 't=c-segle&ver=resumen');
    await pg.fill('#quien', '1');
    await pg.waitForSelector('#quien-res .ficha');
    const ficha = pg.locator('#quien-res .ficha').first();
    assert.strictEqual((await ficha.locator('.ficha-enlaces .soy-yo').innerText()).trim(), 'Esta es mi pareja');
    assert.strictEqual(await pg.locator('.pregunta-yo').isHidden(), true, 'la pregunta no sale hasta pulsar');
    await ficha.locator('.ficha-enlaces .soy-yo').click();
    const pregunta = pg.locator('.pregunta-yo');
    assert.strictEqual(await pregunta.isVisible(), true);
    assert(/¿Cuál de las dos eres\?/.test(await pregunta.innerText()));
    assert.deepStrictEqual((await pregunta.locator('button').allInnerTexts()).map((x) => x.trim()), ['Maty Ruiz', 'Toni Ballester']);
    assert.strictEqual(await sinDesborde(pg, '#quien-res *'), true, `la ficha con la pregunta desborda a ${w} px`);
    assert.strictEqual(await guardadoYo(pg), null);
    await pregunta.locator('button', { hasText: 'Toni Ballester' }).click();
    assert.strictEqual(await guardadoYo(pg), cT, 'guarda el código de la persona elegida, no el de la pareja');
    assert.strictEqual(await pg.evaluate(() => Object.keys(localStorage).filter((k) => /quien/.test(k)).length), 0, 'y nada por campeonato');
    await pg.waitForSelector('#quien-mia .ficha.mia');
    assert.strictEqual((await pg.locator('#quien-mia .ficha .soy-yo').innerText()).trim(), 'No soy yo');
    assert.deepStrictEqual(errs, []);
    bien(`en parejas sale «Esta es mi pareja», luego «¿Cuál de las dos eres?» con sus dos nombres, y se guarda el código de quien eres (${w} px)`);
    // en otro campeonato donde juega Toni, ya sale «tu ficha»
    await torneo(pg, 't=c-alboraya&ver=resumen');
    await pg.waitForSelector('#quien-mia .ficha.mia');
    assert.strictEqual(await pg.locator('#quien-mia .ficha').getAttribute('data-id'), '1');
    // y en la portada, su tarjeta lleva «No soy yo»
    await portada(pg); await escribe(pg, 'toni');
    assert.strictEqual((await pg.locator('#resultados .persona .soy-yo').first().innerText()).trim(), 'No soy yo');
    bien('lo guardado vale en todos los campeonatos donde juega y en la portada');
    await ctx.close();
  }

  for (const w of [320, 390]) {
  console.log(`C · entrar en un torneo donde juegas (${w} px)`);
  {
    const { ctx, pg, errs } = await nueva(w, { yo: cM });
    await pg.goto(`${base}/torneo.html?t=c-segle&${D}`);
    await pg.waitForSelector('#fila-1.resalte', { timeout: 10000 });
    assert.strictEqual((await pestana(pg)).trim(), 'Clasificación');
    assert(/ver=clasificacion/.test(pg.url()) && /[?&]p=1(&|$)/.test(pg.url()), pg.url());
    assert.strictEqual(await pg.evaluate(() => window.__scrolls.filter((x) => x === 'fila-1').length), 1, 'se baja a su fila, una vez');
    // cambiar de pestaña y volver no vuelve a desplazar
    await pg.locator('#pestanas a', { hasText: 'Resumen' }).click(); await pg.waitForSelector('#quien');
    await pg.locator('#pestanas a', { hasText: 'Clasificación' }).click(); await pg.waitForSelector('#fila-1');
    assert.strictEqual(await pg.evaluate(() => window.__scrolls.filter((x) => x === 'fila-1').length), 1, 'solo al entrar');
    assert.deepStrictEqual(errs, []);
    bien('con «Soy yo» marcado, al entrar en un torneo donde juega se abre la Clasificación, se resalta su fila y se baja a ella una sola vez');
    // el código viejo (que se unió al suyo) también vale
    await ctx.close();
    const v = await nueva(w, { yo: cViejo });
    await v.pg.goto(`${base}/torneo.html?t=c-alboraya&${D}`);
    await v.pg.waitForSelector('#fila-1.resalte', { timeout: 10000 });
    assert.strictEqual((await pestana(v.pg)).trim(), 'Clasificación');
    bien('un «Soy yo» guardado con un código que luego se unió a otro sigue funcionando (por alias)');
    await v.ctx.close();
  }
  {
    const { ctx, pg } = await nueva(w, { yo: cM });
    for (const [q, esperada, resalte] of [['t=c-segle&ver=mesas', 'Partidas', null], ['t=c-segle&p=3', 'Resumen', null], ['t=c-segle&ver=clasificacion&p=3', 'Clasificación', 'fila-3']]) {
      await pg.goto(`${base}/torneo.html?${q}&${D}`);
      await pg.waitForSelector('#pestanas a'); await pg.waitForFunction(() => document.querySelector('#contenido').children.length > 0);
      assert.strictEqual((await pestana(pg)).trim(), esperada, q);
      if (resalte) { await pg.waitForSelector('#' + resalte + '.resalte'); assert.strictEqual(await pg.locator('#fila-1.resalte').count(), 0, 'manda el enlace, no «Soy yo»'); }
      assert(!/p=1(&|$)/.test(pg.url()), q + ' → ' + pg.url());
    }
    bien('si el enlace trae pestaña o pareja, manda el enlace: «Soy yo» no lo cambia');
    await torneo(pg, 't=c-nadal');
    assert.strictEqual((await pestana(pg)).trim(), 'Resumen');
    assert.strictEqual(await pg.locator('#fila-1').count(), 0);
    await torneo(pg, 't=c-viejo');
    assert.strictEqual((await pestana(pg)).trim(), 'Resumen');
    bien('en un campeonato donde no juega (o que no tiene códigos) se ve como siempre: Resumen');
    // «null» bajo «No aparece en este torneo, pero sí en otros»
    await torneo(pg, 't=c-nadal');
    await pg.fill('#quien', 'matilde ruiz');
    await pg.waitForSelector('#quien-otros .persona', { timeout: 5000 });
    const txt = await pg.locator('#quien-otros').innerText();
    assert(!/null/.test(txt), 'no sale «null»: ' + txt);
    assert(/No aparece en este torneo/.test(txt));
    assert.strictEqual((await pg.locator('#quien-otros .persona .soy-yo').first().innerText()).trim(), 'No soy yo', 'la tarjeta de otros campeonatos también lleva el botón');
    bien('«No aparece en este torneo, pero sí en otros» ya no deja un «null» debajo, y su tarjeta lleva el botón');
    // «No soy yo» en la ficha de un torneo
    await torneo(pg, 't=c-segle&ver=resumen');
    await pg.waitForSelector('#quien-mia .ficha.mia');
    await pg.locator('#quien-mia .soy-yo').click();
    assert.strictEqual(await guardadoYo(pg), null);
    assert.strictEqual(await pg.locator('#quien-mia .ficha').count(), 0);
    await torneo(pg, 't=c-segle');
    assert.strictEqual((await pestana(pg)).trim(), 'Resumen', 'ya no entra solo');
    bien('«No soy yo» borra el código: la ficha desaparece y ya no se entra directo a la clasificación');
    await ctx.close();
  }

  console.log(`D · individual, ficha completa y campeonatos sin códigos (${w} px)`);
  {
    const { ctx, pg, errs } = await nueva(w);
    await torneo(pg, 't=i-ejemplo&ver=resumen');
    await pg.fill('#quien', '1');
    await pg.waitForSelector('#quien-res .ficha');
    const bt = pg.locator('#quien-res .ficha .soy-yo');
    assert.strictEqual((await bt.innerText()).trim(), 'Soy yo', 'en individual no hay pareja que preguntar');
    await bt.click();
    assert.strictEqual(await guardadoYo(pg), cI);
    await pg.goto(`${base}/torneo.html?t=i-ejemplo&${D}`);
    await pg.waitForSelector('#fila-1.resalte', { timeout: 10000 });
    assert.strictEqual((await pestana(pg)).trim(), 'Clasificación');
    bien('en un individual, «Soy yo» sin preguntar nada, y al volver entra a la clasificación');
    // ficha completa del ranking
    await pg.goto(`${base}/ranking.html?r=ranking-une&j=1&${D}`);
    await pg.waitForSelector('#ficha .ficha-titulo');
    assert.strictEqual(await sinDesborde(pg, '#ficha *'), true, `la ficha completa desborda a ${w} px`);
    const bf = pg.locator('#ficha .ficha-titulo .soy-yo');
    assert.strictEqual((await bf.innerText()).trim(), 'Soy yo');
    await bf.click();
    assert.strictEqual(await guardadoYo(pg), cM);
    assert.strictEqual((await bf.innerText()).trim(), 'No soy yo');
    bien(`la ficha completa del ranking lleva «Soy yo» junto al nombre (sin desborde a ${w} px) y guarda el código de la fila`);
    // un campeonato sin códigos sigue por torneo
    await pg.evaluate(() => localStorage.removeItem('tumesa.yo'));
    await torneo(pg, 't=c-viejo&ver=resumen');
    await pg.fill('#quien', '1');
    await pg.waitForSelector('#quien-res .ficha');
    const bv = pg.locator('#quien-res .ficha .soy-yo');
    assert.strictEqual((await bv.innerText()).trim(), 'Soy yo', 'sin códigos no hay pregunta de pareja: como siempre');
    await bv.click();
    assert.strictEqual(await guardadoYo(pg), null, 'no hay código que guardar');
    assert.strictEqual(await pg.evaluate(() => localStorage.getItem('tumesa.quien:c-viejo')), '1', 'se guarda solo para este campeonato');
    await pg.waitForSelector('#quien-mia .ficha.mia');
    assert.deepStrictEqual(errs, []);
    bien('en un campeonato sin códigos de persona, «Soy yo» sigue siendo por campeonato (solo el número)');
    await ctx.close();
  }

  console.log(`E · el navegador no deja guardar (${w} px)`);
  {
    const { ctx, pg, errs } = await nueva(w, { bloquear: true });
    await portada(pg); await escribe(pg, 'matilde');
    const boton = pg.locator('#resultados .persona .soy-yo').first();
    await boton.click();
    assert.strictEqual((await boton.innerText()).trim(), 'Soy yo', 'no se pudo guardar: sigue como estaba');
    await torneo(pg, 't=c-segle');
    assert.strictEqual((await pestana(pg)).trim(), 'Resumen');
    await pg.fill('#quien', '1');
    await pg.waitForSelector('#quien-res .ficha');
    await pg.locator('#quien-res .ficha .ficha-enlaces .soy-yo').click();
    await pg.locator('.pregunta-yo .elige-yo').first().click();
    assert.deepStrictEqual(errs, [], 'sin errores');
    bien('si el navegador impide guardar, no pasa nada: ni errores ni cambios, y la web sigue funcionando');
    await ctx.close();
  }
  console.log(`F · sin datos/personas.json, o sin poder leerlo (${w} px)`);
  for (const personas of ['falta', 'malo']) {
    const { ctx, pg, errs } = await nueva(w, { personas });
    await pg.goto(`${base}/ranking.html?r=ranking-une&j=1&${D}`);
    await pg.waitForSelector('#ficha .ficha-titulo');
    const bf = pg.locator('#ficha .ficha-titulo .soy-yo');
    assert.strictEqual((await bf.innerText()).trim(), 'Soy yo', `la ficha del ranking 1.6 ofrece «Soy yo» con personas.json «${personas}»`);
    await bf.click();
    assert.strictEqual(await guardadoYo(pg), cM, 'guarda el código de la fila');
    assert.strictEqual((await bf.innerText()).trim(), 'No soy yo');
    await portada(pg); await escribe(pg, 'matilde');
    assert.strictEqual((await pg.locator('#resultados .persona .soy-yo').first().innerText()).trim(), 'No soy yo', 'la portada reconoce el mismo código');
    await torneo(pg, 't=c-segle');                                                              // los campeonatos sin personas.json siguen sin códigos: por torneo, como siempre
    assert.deepStrictEqual(errs, []);
    await ctx.close();
  }
  bien('sin personas.json (o con uno que no vale), la ficha del ranking y la portada siguen ofreciendo «Soy yo» con el código de la fila');
  }
  console.log(`\n${ok} bloques bien.`);
  await b.close();
})().catch((e) => { console.error('FALLA:', e); process.exit(1); });
