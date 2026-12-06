// Prueba, en un navegador (Playwright), de ranking.html con «Soy yo» y de la ficha de cada jugador:
//  · con «Soy yo» y sin destino en el enlace, el ranking baja a la fila de esa persona UNA vez y la resalta; con ?q=, ?j= o ancla manda el enlace; sin «Soy yo», o con una persona que no sale, nada cambia;
//  · la ficha solo dice «Campeonato de España» si hay plaza (propia, media o por repartir), y nunca «Sin plaza»;
//  · «Puntos por torneo» enseña los torneos donde la persona aparece (también si sacó 0 puntos), y si no aparece en ninguno lo dice con una frase corta. Los casos de nombre distinto, código, duda y retirada están en probar_ficha_torneos.cjs.
// Todo INVENTADO y servido cifrado con la contraseña de prueba: no se toca datos/.
// Uso: node pruebas/probar_ranking_yo.cjs [url-base, por defecto http://localhost:8765]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba';
const sobre = (obj) => JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(obj)));
const [cM, cB, cAusente] = Array.from({ length: 3 }, () => P.nuevo());

const rk0 = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-medias', 'actual.json'), 'utf8'));
const NOMBRES_T = ['TORNEO UNO', 'TORNEO DOS', 'TORNEO TRES', 'TORNEO CUATRO', 'TORNEO CINCO'];
const sinPlaza = { plaza_ce: false, plaza_sp: 0, plaza_open: 0, plaza_ranking: false, por_repartir: null, pareja_n: null };
const fila = (nombre, apellido1, puntos, extra = {}) => ({ puesto: 0, empate: false, nombre, apellido1, licencia: '46/ 0000', licencia_ant: null, asociacion: 'Asociación de ejemplo', total: puntos.reduce((s, x) => s + (x || 0), 0), ...sinPlaza, puntos, abandonos: [], ...extra });
// Matilde (puesto 30) juega en los torneos 1 y 2; Fran juega en el 3 y saca 0; Berta no sale en ninguno. Carla, Dani y Emma, para las plazas.
const jugadores = [
  ...Array.from({ length: 29 }, (_, i) => fila('Jugador' + (i + 1), 'Apellido' + (i + 1), [100, 0, 0, 0, 0])),
  fila('Matilde', 'Ruiz', [900, 800, 0, 0, 0], { codigo: cM }),
  fila('Berta', 'Gil', [0, 0, 0, 0, 0], { codigo: cB }),
  fila('Fran', 'Mas', [0, 0, 0, 0, 0]),
  fila('Carla', 'Vidal', [0, 0, 700, 0, 0], { plaza_ce: true, plaza_sp: 1 }),
  fila('Dani', 'Ortí', [0, 0, 600, 0, 0], { plaza_ce: true, plaza_sp: 0.5 }),
  fila('Emma', 'Pons', [0, 0, 500, 0, 0], { plaza_ce: true, por_repartir: 'sp', pareja_n: 3 })
].map((f, i) => ({ ...f, puesto: i + 1 }));
const ranking = { ...rk0, version: '1.6', torneo: { ...rk0.torneo, id: 'ranking-yo', n_jugadores: jugadores.length, plazas_provisionales: false },
  torneos: rk0.torneos.map((x, k) => ({ ...x, nombre: NOMBRES_T[k], id: 'r-t' + (k + 1) })), ranking: jugadores };
const part = (id, n1, a1, n2, a2) => ({ id, j1_nombre: n1, j1_apellido1: a1, j2_nombre: n2, j2_apellido1: a2, corto: `${a1}-${a2}` });
const juegan = { 1: [part(1, 'Matilde', 'Ruiz', 'Pau', 'Nadal')], 2: [part(1, 'Rosa', 'Soto', 'Matilde', 'Ruiz')], 3: [part(1, 'Fran', 'Mas', 'Lola', 'Mora'), part(2, 'Carla', 'Vidal', 'Dani', 'Ortí'), part(3, 'Emma', 'Pons', 'Raúl', 'Sanz')], 4: [part(1, 'Eloy', 'Sanz', 'Lola', 'Mora')], 5: [part(1, 'Eloy', 'Sanz', 'Pau', 'Nadal')] };
const mapa = { 'ranking-yo/actual.json': ranking, 'personas.json': P.vacio(),
  'indice.json': { version: '1.0', publicado: '2026-12-05T18:30:00Z', torneos: [{ id: 'ranking-yo', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-23', estado: 'en_juego', jornada_actual: 5, n_jornadas: 5, n_participantes: jugadores.length, ganador: null }] } };
for (const k of [1, 2, 3, 4, 5]) mapa[`r-t${k}/actual.json`] = { torneo: { id: 'r-t' + k, nombre: NOMBRES_T[k - 1], tipo: 'parejas' }, participantes: juegan[k], clasificacion: [] };

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  async function nueva(w, yo) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    await K.recordarPrueba(ctx);
    await ctx.route('**/datos/_prueba/**', (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^.*\/datos\/_prueba\//, '');
      if (mapa[rel]) route.fulfill({ status: 200, contentType: 'application/json', body: sobre(mapa[rel]) }); else route.continue();
    });
    await ctx.addInitScript((yo) => {
      window.__scrolls = [];
      const f = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...a) { window.__scrolls.push(this.tagName); return f.apply(this, a); };
      if (yo && !sessionStorage.getItem('yo-puesto')) { sessionStorage.setItem('yo-puesto', '1'); localStorage.setItem('tumesa.yo', yo); }
    }, yo);
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errs.push('consola: ' + m.text()));
    return { ctx, pg, errs };
  }
  const ir = async (pg, extra = '') => { await pg.goto(`${base}/ranking.html?r=ranking-yo&${D}${extra}`); await pg.waitForSelector('table.rk tbody tr'); await pg.waitForTimeout(500); };
  const filasTR = (pg) => pg.evaluate(() => window.__scrolls.filter((x) => x === 'TR').length);
  const visible = (pg, texto) => pg.evaluate((t) => { const tr = [...document.querySelectorAll('table.rk tbody tr')].find((x) => x.querySelector('.nombre-rk').textContent === t); const r = tr.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, texto);
  const marcadas = (pg) => pg.locator('table.rk tr.encontrada .nombre-rk').allInnerTexts();
  const sinDesborde = (pg, sel) => pg.evaluate((s) => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(s)].every((e) => { const r = e.getBoundingClientRect(); return r.width === 0 || (r.left >= -1 && r.right <= innerWidth + 1); }), sel);

  for (const w of [320, 390]) {
    console.log(`A ${w} px · el ranking con «Soy yo»`);
    {
      const { ctx, pg, errs } = await nueva(w, cM);
      await ir(pg);
      assert.strictEqual(await pg.evaluate(() => scrollY > 0), true, 'no ha bajado');
      assert.strictEqual(await visible(pg, 'Matilde Ruiz'), true, 'su fila no se ve');
      assert.deepStrictEqual(await marcadas(pg), ['Matilde Ruiz']);
      assert.strictEqual(await filasTR(pg), 1, 'se desplaza una sola vez');
      await pg.fill('#buscar-rk', 'jugador'); await pg.waitForTimeout(500);                       // filtrar no vuelve a desplazar
      await pg.fill('#buscar-rk', ''); await pg.waitForTimeout(500);
      assert.strictEqual(await filasTR(pg), 1, 'filtrar no desplaza');
      assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'la página desborda');
      assert.deepStrictEqual(errs, []);
      bien('con «Soy yo» baja a su fila una sola vez y la resalta; buscar o filtrar no vuelve a desplazar');
      await ctx.close();
    }
    for (const [q, que] of [['&q=jugador1', 'una búsqueda'], ['&j=2', 'una ficha'], ['#plazas-leyenda', 'un ancla']]) {
      const { ctx, pg } = await nueva(w, cM);
      await ir(pg, q);
      assert(!(await marcadas(pg)).includes('Matilde Ruiz'), 'no debe resaltarla con ' + que);
      if (q === '&q=jugador1') assert.strictEqual(await filasTR(pg), 0, 'manda ' + que);
      if (q === '&j=2') assert.deepStrictEqual(await marcadas(pg), ['Jugador2 Apellido2']);
      await ctx.close();
    }
    bien('con una búsqueda, una ficha o un ancla en el enlace no se desplaza a su fila: manda el enlace');
    for (const [yo, que] of [[null, 'sin «Soy yo»'], [cAusente, 'una persona que no sale en el ranking']]) {
      const { ctx, pg } = await nueva(w, yo);
      await ir(pg);
      assert.strictEqual(await pg.evaluate(() => scrollY), 0); assert.strictEqual(await filasTR(pg), 0); assert.deepStrictEqual(await marcadas(pg), []);
      await ctx.close(); void que;
    }
    bien('sin «Soy yo», o con alguien que no sale en el ranking, la página queda como siempre');
  }

  for (const w of [320, 390]) {
    console.log(`B ${w} px · la ficha`);
    const { ctx, pg, errs } = await nueva(w, null);
    const ficha = async (n) => { await ir(pg, '&j=' + (1 + jugadores.findIndex((f) => `${f.nombre} ${f.apellido1}` === n))); await pg.waitForSelector('#ficha:not([hidden]) .puntos-ficha, #ficha:not([hidden]) .vacio'); return pg.locator('#ficha'); };
    const sinFila = async (f) => { const t = await f.innerText(); assert(!/Campeonato de España/.test(t) && !/Sin plaza/.test(t), t); };
    await sinFila(await ficha('Berta Gil'));
    for (const [n, texto] of [['Carla Vidal', 'Plaza SP'], ['Dani Ortí', 'Media plaza del Súper Prestigio'], ['Emma Pons', 'todavía no han dicho si van']]) {
      const t = await (await ficha(n)).innerText();
      assert(/Campeonato de España/.test(t) && t.includes(texto) && !/Sin plaza/.test(t), n + ': ' + t);
    }
    bien('ficha: sin plaza no sale la fila ni «Sin plaza»; con plaza, media plaza o plaza por repartir, sí');
    const lista = async (n) => (await (await ficha(n)).locator('.puntos-ficha li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
    assert.deepStrictEqual(await lista('Matilde Ruiz'), ['TORNEO UNO 900', 'TORNEO DOS 800']);
    assert.deepStrictEqual(await lista('Fran Mas'), ['TORNEO TRES 0']);                              // jugó y sacó 0: sigue saliendo
    bien('ficha: con 2 de 5 torneos jugados salen solo esos dos; quien jugó y sacó 0 puntos sigue saliendo');
    const f = await ficha('Berta Gil');
    assert.strictEqual(await f.locator('.puntos-ficha').count(), 0);
    const vacio = (await f.locator('.vacio').innerText()).trim();
    assert(/^No aparece en ningún torneo de esta temporada\.$/.test(vacio), vacio);
    assert.strictEqual(await sinDesborde(pg, '#ficha *'), true, 'la ficha desborda a ' + w + ' px');
    assert.deepStrictEqual(errs, []);
    bien('ficha: quien no sale en ningún torneo lo dice con una frase corta, sin desbordar');
    await ctx.close();
  }
  await b.close();
  console.log(`\n${ok} comprobaciones correctas`);
})().catch((e) => { console.error(e); process.exit(1); });
