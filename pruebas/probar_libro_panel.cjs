// Prueba en el navegador de «Así he entendido el libro» (assets/libro.js en publicar.html): la plantilla oficial para torneos externos se publica sin preguntar nada, los nombres de 4 palabras
// se piden en una lista y un libro de otra mesa con dos hojas que no coinciden se enseña y no se publica hasta elegir. Archivos INVENTADOS y en memoria. Uso: node pruebas/probar_libro_panel.cjs [url-base]
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN, CONTRASENA_WEB } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const base = process.argv[2] || 'http://localhost:8765';
const raiz = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tumesa-pub-'));
const vacio = () => JSON.stringify({ version: '1.0', publicado: '2026-01-01T00:00:00Z', torneos: [] }, null, 1) + '\n';

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  const abiertos = [], externos = [], apis = [];
  // Cada escenario es un navegador limpio con su propio repositorio simulado.
  async function escenario({ semilla, token = true, acceso, clave = true, sinClave = false } = {}) {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, timezoneId: 'Europe/Madrid', locale: 'es-ES', acceptDownloads: true });
    const api = await instalar(ctx, { acceso, sinClave });
    apis.push(api);
    if (clave) await recordarWeb(ctx); // la contraseña de la web ya está escrita en este navegador
    await K.recordarPrueba(ctx); // y la de datos/_prueba, para ver la web de prueba
    if (semilla) semilla(api);
    if (token) await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token') && !sessionStorage.getItem('sin-token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    ctx.on('request', (r) => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== 'https://api.github.com') externos.push(r.url()); });
    const pg = await ctx.newPage();
    const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push('consola: ' + m.text()));
    await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    abiertos.push(ctx);
    return { ctx, pg, api, errores };
  }
  const sembrarWeb = (api) => { api.ponerCifrado('datos/indice.json', vacio()); sembrar(api, 'web', 'sp-ejemplo'); };
  const { sembrar } = require('./api_simulada.cjs');
  const abrir = async (pg) => { await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForSelector('#lista-borr[data-listo]', { state: 'attached' }); await sinEspera(pg); await desplegarListas(pg); };
  // Sin ventana de espera ni bloqueo: la carga inicial (campeonatos y archivos) ha terminado.
  // El paso «Comprobar el formato» de un PDF o un Excel de Access: aceptar lo detectado.
  const seguirFormato = async (pg) => { await pg.waitForSelector('#formato-seguir:not([disabled])'); await pg.click('#formato-seguir'); };
  const sinEspera = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
  // Las listas del paso 3 salen plegadas; los escenarios que pulsan sus botones las despliegan primero.
  const desplegarListas = (pg) => pg.evaluate(() => document.querySelectorAll('#plegable-web, #plegable-borr').forEach((d) => { d.open = true; }));
  const nombres = (pg, lista) => pg.$$eval(`#lista-${lista} li.torneo`, (l) => l.map((x) => x.dataset.id));

  const XLSX = require('../assets/xlsx.mini.min.js'), T = require('./tabla_ejemplo.cjs');
  const excel = (libro, n) => { const f = path.join(tmp, n + '.xlsx'); fs.writeFileSync(f, XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' })); return f; };
  const ID = 'torneo-de-ejemplo-2026-10-12';
  const subir = async (pg, f) => { await abrir(pg); await pg.setInputFiles('#archivo', f); await pg.waitForSelector('#libro'); };
  const sinDesborde = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);


  /* ============ 1. La plantilla oficial: sin preguntar nada ============ */
  {
    const { ctx, pg, api, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(T.plantilla(), 'plantilla'));
    assert((await pg.textContent('#libro')).includes('plantilla oficial para torneos externos'));
    const hojas = await pg.$$eval('#libro-hojas li', (l) => l.map((x) => x.textContent));
    assert.strictEqual(hojas.length, 4); assert(hojas[0].includes('INSTRUCCIONES') && hojas[0].includes('no se lee'));
    assert.strictEqual(await pg.inputValue('#libro-nombre'), 'Torneo de Ejemplo'); assert.strictEqual(await pg.inputValue('#libro-fecha'), '12/10/2026'); assert.strictEqual(await pg.inputValue('#libro-lugar'), 'Club de Ejemplo');
    assert.strictEqual(await pg.locator('#libro select').count(), 0, 'la plantilla no pregunta nada');
    assert.strictEqual(await pg.locator('#libro-seguir').isDisabled(), false, 'se sigue con un clic');
    assert((await pg.textContent('#libro-lista')).includes('Todo en orden'));
    assert.strictEqual(await sinDesborde(pg), true); await pg.setViewportSize({ width: 320, height: 800 }); assert.strictEqual(await sinDesborde(pg), true, 'a 320 px no se corta nada'); await pg.setViewportSize({ width: 1000, height: 900 });
    bien('libro: la plantilla oficial se reconoce, nombra cada hoja, prellena los datos y no pregunta nada');
    await pg.click('#libro-seguir'); await pg.waitForSelector('#detalle-access');
    assert((await pg.textContent('#detalle-access')).includes('con nombres y licencias') && (await pg.textContent('#detalle-access')).includes('Se publicará completo'));
    await pg.check('input[name=destino][value=borr]'); await pg.click('#publicar'); await pg.waitForSelector('#registro:has-text("borrador")');
    const j = api.json('borr', `datos/${ID}/actual.json`);
    assert.deepStrictEqual([j.torneo.estado, j.torneo.lugar, j.torneo.organizador, j.torneo.n_participantes, j.jornadas.map((x) => x.numero)], ['terminado', 'Club de Ejemplo', 'Organizador de Ejemplo', 12, [1, 2, 3]]);
    assert.deepStrictEqual([j.version, j.participantes[0].j1_licencia, j.participantes[0].j1_nombre], ['1.2', 9001, 'Aino']); assert.deepStrictEqual(api.enClaro, []);
    bien('libro: se publican las tres rondas como borrador, con lugar y organizador, y las licencias solo en el JSON cifrado');
    assert.deepStrictEqual(errores, []); assert.deepStrictEqual(await pg.evaluate(() => window.__csp), []); await ctx.close();
  }

  /* ============ 2. Nombres de 4 palabras: una lista, «el resto igual» y no se sigue hasta resolverlos ============ */
  {
    const nombre = (n, j) => (n <= 3 && j === 0 ? 'Aino Aomar Aorda Aada' : T.E.nombres(n, 'n12')[j]);
    const { ctx, pg, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(T.plantilla({ nombre }), 'dudosos'));
    assert.strictEqual(await pg.locator('#libro-dudosos select').count(), 3);
    assert.strictEqual(await pg.locator('#libro-seguir').isDisabled(), true, 'nada se publica hasta resolverlos');
    assert((await pg.textContent('#libro-lista')).includes('varias maneras'));
    assert.strictEqual(await sinDesborde(pg), true); await pg.setViewportSize({ width: 320, height: 800 }); assert.strictEqual(await sinDesborde(pg), true, 'a 320 px no se corta nada'); await pg.setViewportSize({ width: 1000, height: 900 });
    await pg.selectOption('#libro-nombre-1-1', '1');
    assert.strictEqual(await pg.locator('#libro-seguir').isDisabled(), true);
    await pg.click('#libro-igual-1-1');
    assert.deepStrictEqual(await pg.$$eval('#libro-dudosos select', (l) => l.map((s) => s.value)), ['1', '1', '1']);
    await pg.waitForFunction(() => !document.querySelector('#libro-seguir').disabled);
    bien('libro: los nombres dudosos salen en una lista, «el resto igual» copia la elección y solo entonces se puede seguir');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  /* ============ 3. Un libro de otra mesa: detalle y jugadores en hojas distintas, con una diferencia ============ */
  {
    const libro = T.libroVarios({ cambia: [5, 0, 'Iino Iomar Iada'] });
    libro.Sheets.Detalle = XLSX.utils.aoa_to_sheet([['Dorsal', 'Ronda', 'Mesa', 'Tantos a favor', 'Tantos en contra', 'Jugador 1', 'Jugador 2', 'Torneo', 'Fecha'], ...T.filasPP().map((f) => [...f.slice(0, 5), T.E.nombres(f[0], 'n12')[0], T.E.nombres(f[0], 'n12')[1], 'Torneo de Ejemplo', T.SERIE])]);
    const { ctx, pg, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(libro, 'varios'));
    assert((await pg.textContent('#libro')).includes('libro con varias hojas'));
    assert((await pg.textContent('#libro-hojas')).includes('«Notas»: No la uso'));
    assert.strictEqual(await pg.locator('#libro-difs select').count(), 1);
    assert.strictEqual(await pg.locator('#libro-seguir').isDisabled(), true, 'no se publica sin elegir cuál vale');
    assert((await pg.textContent('#libro-lista')).includes('no dicen lo mismo'));
    await pg.selectOption('#libro-dif-5-n1', 'b');
    await pg.waitForFunction(() => !document.querySelector('#libro-seguir').disabled);
    await pg.click('#libro-seguir'); await pg.waitForSelector('#detalle-access');
    assert.strictEqual(await pg.locator('#revision li.bloquea').count(), 0);
    bien('libro: dos hojas que no dicen lo mismo se enseñan, no se publica hasta elegir y luego se sigue');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  /* ============ 4. Un libro de una sola tabla sigue por la tarjeta de siempre ============ */
  {
    const { ctx, pg, errores } = await escenario({ semilla: sembrarWeb });
    await abrir(pg); await pg.setInputFiles('#archivo', excel(T.libro(T.CAB_PP, T.filasPP()), 'una')); await pg.waitForSelector('#tabla');
    assert.strictEqual(await pg.locator('#libro').count(), 0);
    bien('libro: una sola tabla sigue yendo a «Así he entendido el archivo», como hasta ahora');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  /* ============ 5 y 6. Grupo B: la plantilla nueva y la antigua contestando a la pregunta publican lo mismo ============ */
  const sinFecha = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'publicado' ? undefined : v)));
  const archivos = (api) => sinFecha(['actual', ...[1, 2, 3, 4, 5, 6, 7].map((k) => `jornada_0${k}`)].map((n) => api.json('borr', `datos/${ID}/${n}.json`)));
  const cortes = async (pg, donde) => { for (const w of [320, 1000]) { await pg.setViewportSize({ width: w, height: 900 }); assert.strictEqual(await sinDesborde(pg), true, `${donde}: a ${w} px no se corta nada`); } };
  const publicarBorrador = async (pg) => { await pg.click('#libro-seguir'); await pg.waitForSelector('#detalle-access'); await pg.check('input[name=destino][value=borr]'); };
  let deLaNueva;
  {
    const { ctx, pg, api, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(T.plantillaB(), 'grupo-b'));
    assert.strictEqual(await pg.locator('#libro-grupob').count(), 0, 'la plantilla nueva no pregunta');
    assert((await pg.textContent('#libro-lista')).includes('Todo en orden'));
    assert.deepStrictEqual([await pg.locator('#libro-grupo-A li').count(), await pg.locator('#libro-grupo-B li').count()], [7, 5]);
    assert((await pg.textContent('#libro-grupo-B li >> nth=0')).startsWith('Nº 12 · '));
    await cortes(pg, 'tarjeta del libro');
    await publicarBorrador(pg);
    assert.strictEqual(await pg.locator('#revision .clasi-previa').count(), 2, 'se enseñan A y B antes de publicar');
    await cortes(pg, 'revisión');
    await pg.click('#publicar'); await pg.waitForSelector('#registro:has-text("borrador")');
    deLaNueva = archivos(api);
    const j = deLaNueva[0];
    assert.deepStrictEqual([j.torneo.hay_b, j.torneo.jornada_b, j.torneo.n_b, j.clasificacion.filter((c) => c.grupo === 'B').map((c) => [c.puesto, c.id])], [true, 5, 5, [[1, 12], [2, 11], [3, 7], [4, 2], [5, 9]]]);
    assert.deepStrictEqual(api.enClaro, []);
    bien('grupo B: la plantilla nueva enseña las dos listas y publica A y B');
    // la web, con el borrador: dos grupos como los campeonatos propios
    for (const w of [320, 1200]) {
      await pg.setViewportSize({ width: w, height: 800 });
      await pg.goto(`${base}/torneo.html?t=${ID}&borrador=1&ver=clasificacion`); await pg.waitForSelector('table.clasi');
      assert.strictEqual(await pg.locator('.grupos button').count(), 2);
      assert.strictEqual(await pg.locator('table.clasi tbody tr').count(), 7);
      await pg.click('.grupos button:has-text("Grupo B")');
      await pg.waitForFunction(() => document.querySelectorAll('table.clasi tbody tr').length === 5);
      assert.deepStrictEqual(await pg.$$eval('table.clasi tbody tr td:first-child', (l) => l.map((x) => x.textContent)), ['1', '2', '3', '4', '5']);
      assert.strictEqual(await sinDesborde(pg), true, `clasificación a ${w} px`);
      if (process.env.CAPTURAS) await pg.screenshot({ path: path.join(process.env.CAPTURAS, `web-grupo-b-${w}.png`), fullPage: true });
      await pg.goto(`${base}/torneo.html?t=${ID}&borrador=1&ver=mesas`); await pg.waitForSelector('ul.mesas');
      assert.deepStrictEqual(await pg.$$eval('h2.grupo-tit', (l) => l.map((x) => x.textContent)), ['Grupo A', 'Grupo B']);
      assert.strictEqual(await sinDesborde(pg), true, `mesas a ${w} px`);
    }
    bien('grupo B: la web enseña la clasificación y las mesas de cada grupo, a 320 px y en ordenador');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }
  {
    const { ctx, pg, api, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(T.plantillaB({ antigua: true }), 'grupo-b-antigua'));
    assert.strictEqual(await pg.isChecked('#libro-b-no'), true, '«No» viene marcado');
    assert.strictEqual(await pg.isVisible('#libro-b-ronda'), false);
    assert((await pg.textContent('#libro-lista')).includes('Parece que hubo grupo B'));
    await pg.check('#libro-b-si');
    assert.strictEqual(await pg.locator('#libro-b-na').count(), 0, 'sin «Puesto final» se piden los números');
    assert.strictEqual(await pg.locator('#libro-seguir').isDisabled(), true);
    await pg.fill('#libro-b-ronda', '5'); await pg.fill('#libro-b-nums', '2, 7, 9, 11, 12');
    await pg.waitForFunction(() => !document.querySelector('#libro-seguir').disabled);
    assert.deepStrictEqual([await pg.locator('#libro-grupo-A li').count(), await pg.locator('#libro-grupo-B li').count()], [7, 5]);
    if (process.env.CAPTURAS) { await pg.setViewportSize({ width: 320, height: 900 }); await pg.screenshot({ path: path.join(process.env.CAPTURAS, 'panel-antigua-320.png'), fullPage: true }); }
    await cortes(pg, 'pregunta del grupo B');
    await publicarBorrador(pg); await pg.click('#publicar'); await pg.waitForSelector('#registro:has-text("borrador")');
    assert.deepStrictEqual(archivos(api), deLaNueva);
    bien('grupo B: con la plantilla antigua y contestando a la pregunta se publica exactamente lo mismo');
    // volver a subirlo contestando «No», con el grupo B ya guardado: se avisa antes de sustituirlo
    await subir(pg, excel(T.plantillaB({ antigua: true }), 'grupo-b-otra-vez'));
    assert.strictEqual(await pg.isChecked('#libro-b-no'), true);
    await publicarBorrador(pg);
    await pg.waitForSelector('#revision li:has-text("tiene grupo B y esto no")');
    bien('grupo B: al volver a subirlo sin grupo B, avisa de que lo publicado lo tiene');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  /* ============ 7. «Puesto final» entero y corrido: se pide cuántas parejas hay en el A ============ */
  {
    const { ctx, pg, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(T.plantillaB({ antigua: true, puestos: T.puestosB('corrido') }), 'grupo-b-final'));
    await pg.check('#libro-b-si');
    assert.strictEqual(await pg.locator('#libro-b-nums').count(), 0);
    await pg.fill('#libro-b-ronda', '5'); await pg.fill('#libro-b-na', '7');
    await pg.waitForSelector('#libro-grupo-B');
    assert.deepStrictEqual(await pg.$$eval('#libro-grupo-B li', (l) => l.map((x) => Number(/Nº (\d+)/.exec(x.textContent)[1]))), [12, 11, 7, 2, 9]);
    assert.strictEqual(await pg.locator('#libro-seguir').isDisabled(), false);
    bien('grupo B: con el «Puesto final» corrido basta decir cuántas parejas hay en el A');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  for (const c of abiertos) await c.close().catch(() => {});
  await b.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.stack || e.message); process.exit(1); });
