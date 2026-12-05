// Prueba del buscador único: portada, ranking y dentro de un torneo se comportan igual y la tarjeta de persona tiene tres apartados
// (Ver ficha completa · Ranking · Campeonatos). Todo con datos INVENTADOS, servidos al navegador cifrados con la contraseña de prueba: no se toca datos/.
// Uso: node pruebas/probar_buscador_unico.cjs [url-base]   (servidor: python3 -m http.server 8765)
// Con CAPTURAS=<carpeta> guarda, además, capturas de la tarjeta a 320 y 390 px (la carpeta debe estar fuera del repositorio).
const assert = require('assert');
const fs = require('fs'), path = require('path');
const B = require('../assets/buscar.js');
const K = require('./cripto_prueba.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba';
const CAPTURAS = process.env.CAPTURAS || '';

let fallos = 0, hechos = 0;
const pruebas = [];
const ok = (nombre, fn) => pruebas.push([nombre, fn]);

/* =============================== en Node: el texto de ayuda y el orden =============================== */
console.log('B · un único texto de ayuda, definido en buscar.js');
ok('el texto de ayuda dice nombre, apellido y número de licencia', () => {
  assert.ok(B.TEXTOS && typeof B.TEXTOS.ayuda === 'string', 'Buscar.TEXTOS.ayuda');
  for (const w of ['nombre', 'apellido', 'licencia']) assert.ok(B.TEXTOS.ayuda.toLowerCase().includes(w), B.TEXTOS.ayuda);
  assert.ok(typeof B.TEXTOS.ejemplo === 'string' && /licencia/i.test(B.TEXTOS.ejemplo), 'Buscar.TEXTOS.ejemplo');
});
console.log('B2 · el texto de «no encuentro» sigue a lo que se entendió');
ok('1–2 cifras: pareja (o jugador); 3 o más: licencia; el resto: texto', () => {
  const T = B.TEXTOS.sinResultado;
  assert.strictEqual(T('7'), 'No encuentro a la pareja 7.'); assert.strictEqual(T('77'), 'No encuentro a la pareja 77.');
  assert.strictEqual(T('77', 'jugador'), 'No encuentro al jugador 77.');
  assert.strictEqual(T('177'), 'No encuentro la licencia 177.'); assert.strictEqual(T('1702', 'pareja'), 'No encuentro la licencia 1702.');
  assert.strictEqual(T(' 46/1702 '), 'No encuentro la licencia 46/1702.');
  assert.strictEqual(T('zzzz'), 'No encuentro a nadie con «zzzz».');
  assert.ok(/pareja \(1 o 2 cifras\)/.test(B.TEXTOS.ayudaTorneo('pareja')) && /jugador \(1 o 2 cifras\)/.test(B.TEXTOS.ayudaTorneo('jugador')));
  assert.ok(!/pareja|jugador/.test(B.TEXTOS.ayuda));
  assert.ok(B.suficiente('177') && !B.suficiente('77'), 'el umbral del motor es 3 cifras');
});
console.log('C · la persona del ranking va antes que quien solo está en campeonatos');
ok('a igualdad, el elemento con prioridad va primero si coincide por su nombre de licencia', () => {
  const gente = [{ nombres: ['Matilde Ruiz Alonso'], id: 1 }, { nombres: ['Matilde Ruiz Soler', 'Maty Ruiz'], id: 2, prioridad: true }];
  assert.deepStrictEqual(B.buscar(gente, 'matilde ruiz').resultados.map((x) => x.item.id), [2, 1]);
});
ok('la prioridad no cambia la tolerancia: un exacto sin prioridad sigue antes que uno con errata', () => {
  const gente = [{ nombres: ['Matilde Ruis'], id: 1, prioridad: true }, { nombres: ['Matilde Ruiz'], id: 2 }];
  assert.deepStrictEqual(B.buscar(gente, 'matilde ruiz').resultados.map((x) => x.item.id), [2, 1]);
});
ok('la prioridad no vale cuando solo coincide un otro nombre', () => {
  const gente = [{ nombres: ['Maty Ruiz Alonso'], id: 1 }, { nombres: ['Matilde Soler', 'Maty Ruiz'], id: 2, prioridad: true }];
  assert.deepStrictEqual(B.buscar(gente, 'maty ruiz').resultados.map((x) => x.item.id), [1, 2]);
});

/* =============================== datos inventados =============================== */
const sobre = (obj) => JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(obj)));
const leerDato = (t, f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', t, f), 'utf8'));
// Ranking con Matilde Ruiz Soler (licencia inventada 46/ 7001; otros nombres «Maty Ruiz» y «Matilde Ruiz»), Berta Gil (solo en el ranking) y Rosa Pons.
// Campeonatos: Maty Ruiz (sin licencia), Matilde Ruiz, Matilde Ruiz Soler, la homónima Matilde Ruiz Vidal, Matilde Ruiz Alonso (solo campeonatos) y Pau Nadal Mas.
function datos({ conRanking = true, rankingCae = false } = {}) {
  const rk0 = leerDato('ranking-otros-nombres', 'actual.json');
  const J = [
    ['Matilde', 'Ruiz Soler', '46/ 7001', [{ nombre: 'Maty Ruiz', campeonatos: ['TORNEO SEGLE'] }, { nombre: 'Matilde Ruiz', campeonatos: ['TORNEO TORRENT'] }]],
    ['Berta', 'Gil', '46/ 7002'], ['Rosa', 'Pons', '46/ 7003'],
  ];
  const ranking = J.map(([nombre, apellido1, licencia, otros], i) => ({ ...rk0.ranking[0], puesto: i + 1, empate: false, nombre, apellido1, licencia, licencia_ant: null, total: 900 - i * 100, puntos: [900 - i * 100, 0, 0, 0, 0, 0], abandonos: [], otros_nombres: otros }));
  const rkDoc = { ...rk0, torneo: { ...rk0.torneo, id: 'ranking-une', n_jugadores: ranking.length }, ranking };
  const base0 = leerDato('parejas-ejemplo-2026-11-14', 'actual.json'), j10 = leerDato('parejas-ejemplo-2026-11-14', 'jornada_01.json');
  const mapa = {}, torneos = [];
  if (conRanking) torneos.push({ id: 'ranking-une', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-16', estado: 'en_juego', jornada_actual: 3, n_jornadas: 5, n_participantes: ranking.length, ganador: null });
  if (conRanking && !rankingCae) mapa['ranking-une/actual.json'] = rkDoc;
  [['c-segle', 'TORNEO SEGLE', '2026-10-03', ['Maty', 'Ruiz', '']], ['c-torrent', 'TORNEO TORRENT', '2026-10-17', ['Matilde', 'Ruiz', '']], ['c-alboraya', 'TORNEO ALBORAYA', '2026-11-07', ['Matilde', 'Ruiz', 'Soler']],
   ['c-vidal', 'TORNEO DE LA OTRA MATILDE', '2026-11-14', ['Matilde', 'Ruiz', 'Vidal']], ['c-alonso', 'TORNEO DE LA TERCERA MATILDE', '2026-11-15', ['Matilde', 'Ruiz', 'Alonso']],
   ['c-nadal', 'TORNEO NADAL', '2026-11-21', ['Pau', 'Nadal', 'Mas']]].forEach(([id, nombre, fecha, [n, a1, a2]]) => {
    const par = JSON.parse(JSON.stringify(base0)); par.version = '1.1';
    par.torneo = { ...par.torneo, id, nombre, fecha }; par.participantes = par.participantes.map((p) => (p.id === 1 ? { ...p, j1_nombre: n, j1_apellido1: a1, j1_apellido2: a2, corto: a1 } : p));
    const j1 = JSON.parse(JSON.stringify(j10)); j1.torneo = par.torneo; j1.participantes = par.participantes; j1.version = '1.1';
    mapa[id + '/actual.json'] = par; mapa[id + '/jornada_01.json'] = j1; mapa[id + '/jornada_02.json'] = par;
    torneos.push({ id, nombre, tipo: 'parejas', temporada: null, fecha, estado: 'en_juego', jornada_actual: 2, n_jornadas: 7, n_participantes: par.participantes.length, ganador: null });
  });
  mapa['indice.json'] = { version: '1.0', publicado: '2026-11-21T18:30:00Z', torneos };
  return { mapa };
}
async function servir(ctx, d) {
  await ctx.route('**/datos/_prueba/**', (route) => {
    const u = new URL(route.request().url()), rel = u.pathname.replace(/^.*\/datos\/_prueba\//, '');
    if (d.mapa[rel]) route.fulfill({ status: 200, contentType: 'application/json', body: sobre(d.mapa[rel]) }); else route.continue();
  });
}

/* =============================== en el navegador =============================== */
async function navegador() {
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  const bien = (t) => { hechos++; console.log('  ok  ' + t); };
  const nueva = async (w, op, escala = 1) => {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: escala });
    await K.recordarPrueba(ctx); await servir(ctx, datos(op));
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    return { ctx, pg, errs };
  };
  const portada = async (pg) => { await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta'); };
  const escribe = async (pg, t) => { await pg.fill('#buscar', t); await pg.waitForTimeout(450); await pg.waitForSelector('#resultados .persona h3, #resultados .aviso', { timeout: 4000 }); };
  const titulos = async (pg) => (await pg.locator('#resultados .persona h3').allInnerTexts()).map((x) => x.trim());
  const tarjetaDe = async (pg, nombre) => { const hs = await titulos(pg); const i = hs.indexOf(nombre); assert.ok(i >= 0, nombre + ' en ' + JSON.stringify(hs)); return pg.locator('#resultados .persona').nth(i); };
  const sinDesborde = async (pg, donde) => {
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda: ' + donde);
    assert.strictEqual(await pg.evaluate(() => [...document.querySelectorAll('#resultados .persona *, #quien-res *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)), true, 'algo se sale: ' + donde);
  };

  /* ---- B · el mismo texto de ayuda en los tres buscadores ---- */
  {
    const { ctx, pg, errs } = await nueva(320);
    const ayuda = async () => pg.evaluate(() => ({ pista: (document.querySelector('.pista') || {}).textContent || null, ph: (document.querySelector('#buscar, #buscar-rk, #quien') || {}).placeholder || null }));
    await portada(pg); const p1 = await ayuda();
    await pg.goto(`${base}/ranking.html?r=ranking-une&${D}`); await pg.waitForSelector('table.rk'); const p2 = await ayuda();
    await pg.goto(`${base}/torneo.html?t=c-segle&${D}`); await pg.waitForSelector('#quien'); const p3 = await ayuda();
    for (const p of [p1, p2, p3]) { assert.ok(p.pista && /nombre/i.test(p.pista) && /apellido/i.test(p.pista) && /licencia/i.test(p.pista), JSON.stringify(p)); assert.ok(p.ph && /licencia/i.test(p.ph), JSON.stringify(p)); }
    assert.deepStrictEqual(p2, p1); assert.deepStrictEqual({ ...p3, pista: p1.pista }, p1);
    assert.strictEqual(p1.pista.trim(), B.TEXTOS.ayuda); assert.strictEqual(p1.ph, B.TEXTOS.ejemplo);
    assert.strictEqual(p3.pista.trim(), B.TEXTOS.ayudaTorneo('pareja')); assert.ok(/pareja \(1 o 2 cifras\)/.test(p3.pista) && !/pareja/.test(p1.pista), p3.pista);
    bien('los tres buscadores (portada, ranking y torneo) dicen lo mismo: nombre, apellido o licencia');
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }

  for (const w of [320, 390]) {
    const { ctx, pg, errs } = await nueva(w, {}, CAPTURAS ? 2 : 1);
    console.log(`\nPortada ${w} px`);
    await portada(pg);

    /* ---- A y C · por licencia sale la tarjeta unida, una sola ---- */
    for (const q of ['46/7001', '46/ 7001', '467001', '46-7001', '46 7001', '7001', '07001']) {
      await escribe(pg, q);
      assert.deepStrictEqual(await titulos(pg), ['Matilde Ruiz Soler'], `${q}: ${JSON.stringify(await titulos(pg))}`);
    }
    bien('portada: la licencia, con o sin barra, guion o ceros, da una sola tarjeta');
    await escribe(pg, '46/7001');
    const m = await tarjetaDe(pg, 'Matilde Ruiz Soler'), tm = await m.innerText();
    assert.strictEqual(await m.locator('.apartado-campeonatos li').count(), 3, 'tres campeonatos: ' + tm);
    for (const t of ['TORNEO SEGLE', 'TORNEO TORRENT', 'TORNEO ALBORAYA']) assert.ok(tm.includes(t), tm);
    assert.ok(!/OTRA MATILDE|TERCERA MATILDE/.test(tm), 'la homónima no se une: ' + tm);
    assert.ok(/inscrito como «Maty Ruiz»/.test(tm) && /inscrito como «Matilde Ruiz»/.test(tm), tm);
    assert.ok(/RANKING FVD 2026-27\s+Puesto 1 · 900 puntos/.test(tm), tm);
    bien('portada: por licencia sale la tarjeta unida con todos sus campeonatos y «inscrito como»');
    assert.ok(!/7001|\b46\s*\//.test(await pg.locator('#resultados').innerText()) && !/7001/.test(await pg.locator('#resultados').innerHTML()), 'la licencia no se enseña');
    bien('portada: la licencia no se ve nunca');

    /* ---- los tres apartados, en orden ---- */
    const orden = await m.evaluate((el) => {
      const ver = el.querySelector('a.ver-ficha'), rk = el.querySelector('.apartado-ranking'), ca = el.querySelector('.apartado-campeonatos');
      const antes = (x, y) => !!(x && y && (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING));
      return { ver: ver && ver.textContent.trim(), rk: rk && rk.innerText, ca: ca && ca.innerText, verRk: antes(ver, rk), rkCa: antes(rk, ca), href: ver && ver.getAttribute('href'), alto: ver && ver.getBoundingClientRect().height };
    });
    assert.strictEqual(orden.ver, 'Ver ficha completa'); assert.ok(orden.verRk && orden.rkCa, JSON.stringify(orden));
    assert.ok(/RANKING FVD 2026-27\s+Puesto 1 · 900 puntos/.test(orden.rk) && /Campeonatos/.test(orden.ca) && /TORNEO SEGLE/.test(orden.ca) && !/Ranking FVD/.test(orden.ca), JSON.stringify(orden));
    assert.ok(orden.alto >= 44, 'el botón mide ' + orden.alto);
    // el apartado Ranking es un recuadro que enlaza al ranking, como cada campeonato enlaza a su torneo
    const caja = m.locator('.apartado-ranking a.caja-enlace');
    assert.strictEqual(await caja.count(), 1); assert.ok(/RANKING FVD 2026-27\s+Puesto 1 · 900 puntos/.test(await caja.innerText()));
    assert.ok(/ranking\.html\?r=ranking-une/.test(await caja.getAttribute('href')) && !/7001/.test(await caja.getAttribute('href')));
    assert.ok((await caja.evaluate((e) => getComputedStyle(e).borderTopWidth)) !== '0px', 'con recuadro');
    // como el recuadro de un torneo: el título en mayúsculas y, debajo y dentro, el puesto y los puntos en el color de acento (rojo)
    assert.strictEqual((await caja.locator('b').innerText()).trim(), 'RANKING FVD 2026-27'); assert.strictEqual((await caja.locator('.puesto').innerText()).trim(), 'Puesto 1 · 900 puntos');
    const rojo = await caja.locator('.puesto').evaluate((e) => getComputedStyle(e).color), rojoRef = await m.locator('.apartado-campeonatos .puesto').first().evaluate((e) => getComputedStyle(e).color);
    assert.strictEqual(rojo, rojoRef, 'el puesto sale del mismo rojo que en los campeonatos');
    assert.ok(/ranking\.html\?/.test(orden.href) && /r=ranking-une/.test(orden.href) && /j=1\b/.test(orden.href) && !/7001/.test(orden.href), orden.href);
    bien('tarjeta: 1 Ver ficha completa (≥ 44 px), 2 Ranking, 3 Campeonatos, en ese orden');
    await sinDesborde(pg, 'tarjeta con ranking y campeonatos');
    if (CAPTURAS) await m.screenshot({ path: path.join(CAPTURAS, `1-ranking-y-campeonatos-${w}.png`) });

    // el botón abre la misma ficha que el nombre en ranking.html
    await pg.click('#resultados .persona:has-text("TORNEO SEGLE") a.ver-ficha'); await pg.waitForSelector('#ficha:not([hidden])');
    assert.ok(/Matilde Ruiz Soler/.test(await pg.locator('#ficha h2').innerText()) && /j=1\b/.test(pg.url()), pg.url());
    bien('tarjeta: «Ver ficha completa» abre la ficha del ranking de esa persona');

    /* ---- solo en el ranking ---- */
    await portada(pg); await escribe(pg, 'berta');
    const be = await tarjetaDe(pg, 'Berta Gil'), tb = await be.innerText();
    assert.strictEqual(await be.locator('a.ver-ficha').count(), 1); assert.ok(/RANKING FVD 2026-27\s+Puesto 2 · 800 puntos/.test(tb), tb);
    assert.strictEqual(await be.locator('.apartado-campeonatos').count(), 0); assert.ok(!/Campeonatos/.test(tb), tb);
    assert.ok((await be.locator('a.ver-ficha').evaluate((e) => e.getBoundingClientRect().height)) >= 44);
    if (CAPTURAS) await be.screenshot({ path: path.join(CAPTURAS, `2-solo-ranking-${w}.png`) });
    await escribe(pg, '46/7002'); assert.deepStrictEqual(await titulos(pg), ['Berta Gil']);
    bien('tarjeta solo en el ranking: apartados 1 y 2, sin Campeonatos (y la licencia de otra persona no trae a Matilde)');

    /* ---- solo en campeonatos ---- */
    await escribe(pg, 'pau nadal');
    const na = await tarjetaDe(pg, 'Pau Nadal Mas'), tn = await na.innerText();
    assert.strictEqual(await na.locator('a.ver-ficha').count(), 0); assert.strictEqual(await na.locator('.apartado-ranking').count(), 0);
    assert.ok(/Campeonatos/.test(tn) && /TORNEO NADAL/.test(tn) && !/ranking fvd|Ver ficha/i.test(tn), tn);
    if (CAPTURAS) await na.screenshot({ path: path.join(CAPTURAS, `3-solo-campeonatos-${w}.png`) });
    bien('tarjeta solo en campeonatos: solo el apartado Campeonatos, sin «Ver ficha completa» ni Ranking');

    /* ---- la persona del ranking va antes que quien solo está en campeonatos ---- */
    await escribe(pg, 'matilde ruiz');
    assert.deepStrictEqual(await titulos(pg), ['Matilde Ruiz Soler', 'Matilde Ruiz Alonso', 'Matilde Ruiz Vidal'], JSON.stringify(await titulos(pg)));
    bien('portada: por nombre, la persona del ranking sale antes que las que solo están en campeonatos');

    /* ---- el nombre sigue dando la misma tarjeta; la homónima no se une ---- */
    const v = await tarjetaDe(pg, 'Matilde Ruiz Vidal'); assert.ok(!/ranking fvd|inscrito como|Ver ficha/i.test(await v.innerText()));
    await escribe(pg, 'maty'); assert.strictEqual((await titulos(pg))[0], 'Matilde Ruiz Soler');
    bien('portada: la homónima con otro segundo apellido sale aparte y sin ranking');
    await escribe(pg, '9999'); assert.ok(/No encuentro la licencia 9999\./.test(await pg.locator('#resultados').innerText())); assert.strictEqual(await pg.locator('.aviso.alerta').count(), 0);
    bien('portada: una licencia que no está da un aviso claro');
    await pg.goto(`${base}/index.html?${D}`); await pg.waitForSelector('.tarjeta'); await escribe(pg, 'ruiz');
    await sinDesborde(pg, 'portada con varias tarjetas');
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }

  /* ---- D · dentro de un torneo ---- */
  for (const w of [320, 390]) {
    const { ctx, pg, errs } = await nueva(w, {}, CAPTURAS ? 2 : 1);
    console.log(`\nTorneo ${w} px`);
    const abre = async (t) => { await pg.goto(`${base}/torneo.html?t=${t}&${D}`); await pg.waitForSelector('#quien'); };
    const busca = async (t) => { await pg.fill('#quien', t); await pg.waitForTimeout(500); };
    const fichas = async () => (await pg.locator('#quien-res > li.ficha').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
    await abre('c-segle');
    for (const q of ['46/7001', '467001', '46-7001', '7001', '07001']) { await busca(q); const f = await fichas(); assert.strictEqual(f.length, 1, `${q}: ${f.join(' | ')}`); assert.ok(/Maty Ruiz/.test(f[0]), f[0]); }
    bien('torneo: la licencia encuentra a quien consta sin licencia (como «Maty Ruiz»)');
    await busca('46/7001'); const html = await pg.locator('#quien-res').innerHTML(); assert.ok(!/7001/.test(html) && !/7001/.test(await pg.locator('main').innerText()), 'la licencia no se enseña');
    bien('torneo: la licencia no se ve');
    const ver = pg.locator('#quien-res a.ver-ficha');
    assert.strictEqual(await ver.count(), 1); assert.strictEqual((await ver.innerText()).trim(), 'Ver ficha completa');
    assert.ok((await ver.evaluate((e) => e.getBoundingClientRect().height)) >= 44);
    assert.ok(/ranking\.html\?/.test(await ver.getAttribute('href')) && /j=1\b/.test(await ver.getAttribute('href')));
    assert.ok(/RANKING FVD 2026-27\s+Puesto 1 · 900 puntos/.test((await fichas())[0]), (await fichas())[0]);
    await sinDesborde(pg, 'torneo con la persona del ranking');
    if (CAPTURAS) await pg.locator('#quien-res > li.ficha').first().screenshot({ path: path.join(CAPTURAS, `4-torneo-${w}.png`) });
    bien('torneo: la ficha de quien está en el ranking lleva «Ver ficha completa» y su línea de ranking');
    await busca('46/7002'); assert.deepStrictEqual(await fichas(), []);
    bien('torneo: la licencia de otra persona no trae a nadie');
    await abre('c-vidal'); await busca('46/7001'); assert.deepStrictEqual(await fichas(), []);
    bien('torneo: la homónima con otro segundo apellido no se une');
    await abre('c-alboraya'); await busca('46/7001'); assert.strictEqual((await fichas()).length, 1);
    await abre('c-segle');
    for (const q of ['MATILDE RUIZ SOLER', 'ruiz maty', 'matilde ruis', 'matílde  rúiz', 'maty']) { await busca(q); const f = await fichas(); assert.strictEqual(f.length, 1, `${q}: ${f.join(' | ')}`); }
    bien('torneo: mismas reglas que el resto (tildes, mayúsculas, orden, erratas, nombre de licencia)');
    await busca('1'); assert.strictEqual((await fichas()).length, 1); assert.strictEqual(await pg.locator('#quien-res > li.ficha').first().getAttribute('data-id'), '1');
    await busca('m'); assert.deepStrictEqual(await fichas(), []);
    bien('torneo: el número de pareja sigue valiendo y con una letra no busca');
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }

  /* ---- texto según lo entendido, y quien no está en este torneo pero sí en otros ---- */
  for (const w of [320, 390]) {
    const { ctx, pg, errs } = await nueva(w);
    await pg.goto(`${base}/torneo.html?t=c-segle&${D}`); await pg.waitForSelector('#quien');
    const aviso = async (q) => { await pg.fill('#quien', q); await pg.waitForTimeout(600); return (await pg.locator('.quien > .nota').innerText()).trim(); };
    assert.strictEqual(await aviso('77'), 'No encuentro a la pareja 77.');
    assert.strictEqual(await aviso('1702'), 'No encuentro la licencia 1702.');
    assert.strictEqual(await aviso('46/1702'), 'No encuentro la licencia 46/1702.');
    assert.strictEqual(await aviso('zzzz'), 'No encuentro a nadie con «zzzz».');
    assert.strictEqual(await aviso('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'), 'No encuentro a nadie con «zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz».');
    await sinDesborde(pg, 'torneo · aviso largo ' + w);
    assert.strictEqual(await pg.locator('#quien-otros > *').count(), 0);
    bien(`torneo ${w}: pareja si son 1–2 cifras, licencia si son 3 o más, y el texto entre «» (sin desbordar)`);
    // Pau Nadal solo está en otro torneo; Berta Gil, solo en el ranking (licencia inventada)
    for (const [q, tit, camp] of [['pau nadal', 'Pau Nadal Mas', 'TORNEO NADAL'], ['berta gil', 'Berta Gil', null], ['46/7002', 'Berta Gil', null]]) {
      await pg.fill('#quien', q); await pg.waitForSelector('#quien-otros .persona h3', { timeout: 4000 });
      assert.strictEqual((await pg.locator('#quien-otros > .nota').first().innerText()).trim(), B.TEXTOS.noEstaAqui);
      assert.strictEqual((await pg.locator('#quien-otros .persona h3').first().innerText()).trim(), tit);
      assert.strictEqual(await pg.locator('#quien-res > *').count(), 0, 'ninguna ficha de este torneo');
      assert.strictEqual(await pg.locator('.quien > .nota').innerText(), '');
      const enlaces = await pg.locator('#quien-otros a').evaluateAll((x) => x.map((e) => e.getAttribute('href')));
      assert.ok(!enlaces.some((h) => /[?&]t=c-segle\b/.test(h)), 'ningún enlace a este torneo: ' + enlaces);
      if (camp) assert.ok((await pg.locator('#quien-otros').innerText()).includes(camp));
      assert.ok(!/7002/.test(await pg.locator('#quien-otros').innerHTML()), 'la licencia no se ve');
      await sinDesborde(pg, 'torneo · en otros ' + q);
    }
    assert.strictEqual(await pg.locator('.quien mark, tr.encontrada, .ficha').count(), await pg.locator('#quien-otros mark').count(), 'nada se resalta en este torneo');
    // quien sí está aquí: como siempre, sin la línea
    await pg.fill('#quien', 'maty ruiz'); await pg.waitForSelector('#quien-res > li.ficha');
    assert.strictEqual(await pg.locator('#quien-otros > *').count(), 0);
    // si alguien lo borra, la línea desaparece
    await pg.fill('#quien', ''); await pg.waitForTimeout(300); assert.strictEqual(await pg.locator('#quien-otros > *').count(), 0);
    bien(`torneo ${w}: «No aparece en este torneo, pero sí en otros:» y sus tarjetas, sin fichas ni enlaces de este torneo; si está aquí, no cambia`);
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }

  /* ---- si el ranking no carga, se busca como hasta ahora y sin avisos ---- */
  for (const [nombre, op] of [['el ranking no carga', { rankingCae: true }], ['no hay ranking publicado', { conRanking: false }]]) {
    const { ctx, pg, errs } = await nueva(390, op);
    await pg.goto(`${base}/torneo.html?t=c-segle&${D}`); await pg.waitForSelector('#quien');
    await pg.fill('#quien', 'maty ruiz'); await pg.waitForTimeout(500);
    assert.strictEqual(await pg.locator('#quien-res > li.ficha').count(), 1);
    assert.strictEqual(await pg.locator('#quien-res a.ver-ficha').count(), 0);
    await pg.fill('#quien', '46/7001'); await pg.waitForTimeout(500);
    assert.strictEqual(await pg.locator('#quien-res > li.ficha').count(), 0);
    assert.strictEqual(await pg.locator('.aviso.alerta').count(), 0); assert.ok(!/error|no se ha podido/i.test(await pg.locator('main').innerText()));
    await portada(pg); await escribe(pg, 'matilde ruiz');
    assert.ok((await titulos(pg)).length >= 3 && !/ranking fvd|Ver ficha/i.test(await pg.locator('#resultados').innerText())); assert.strictEqual(await pg.locator('.aviso.alerta').count(), 0);
    await escribe(pg, '46/7001'); assert.deepStrictEqual(await titulos(pg), []); assert.strictEqual(await pg.locator('.aviso.alerta').count(), 0);
    bien(`si ${nombre}: torneo y portada buscan como hasta ahora, sin avisos`);
    assert.deepStrictEqual(errs, [], errs.join(' | '));
    await ctx.close();
  }
  await b.close();
}

(async () => {
  for (const [nombre, fn] of pruebas) {
    try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); }
  }
  console.log('\nNavegador');
  try { await navegador(); } catch (e) { fallos++; console.log('  FALLA en el navegador\n       ' + String(e.stack || e.message).split('\n').slice(0, 10).join('\n       ')); }
  console.log(`\n${hechos} comprobaciones bien, ${fallos} fallan`);
  process.exit(fallos ? 1 : 0);
})();
