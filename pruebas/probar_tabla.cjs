// Prueba en el navegador de «Así he entendido el archivo» (assets/detector.js en publicar.html): una tabla de otra mesa, con columnas de otros nombres, se entiende, enseña qué hay y qué falta,
// pregunta lo que no sabe y publica. Archivos INVENTADOS y en memoria (pruebas/tabla_ejemplo.cjs). Uso: node pruebas/probar_tabla.cjs [url-base, por defecto http://localhost:8765]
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
  const excel = (cab, filas, n) => { const f = path.join(tmp, n + '.xlsx'); fs.writeFileSync(f, XLSX.write(T.libro(cab, filas), { type: 'buffer', bookType: 'xlsx' })); return f; };
  const ID = 'torneo-de-ejemplo-2026-10-12';
  const subir = async (pg, f) => { await abrir(pg); await pg.setInputFiles('#archivo', f); await pg.waitForSelector('#tabla'); };
  const columnas = (pg) => pg.$$eval('#tabla-papeles select', (l) => Object.fromEntries(l.map((s) => [s.id.replace('tabla-col-', ''), s.value])));
  const sinDesborde = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  /* ============ 1. La hoja RESULTADOS sola: una fila por mesa, sin nombres ni fecha ============ */
  {
    const { ctx, pg, api, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(T.CAB_MESA, T.MESAS, 'resultados'));
    assert.strictEqual(await pg.inputValue('#tabla-forma'), 'mesa');
    const c = await columnas(pg);
    assert.deepStrictEqual([c.partida, c.mesa, c.pareja, c.tantos, c.rival, c.tantosRival, c.jugador1, c.licencia1], ['0', '1', '2', '3', '4', '5', '', ''], 'lo decidido sale marcado; lo que no está, vacío');
    assert((await pg.textContent('#tabla')).includes('Lo he reconocido solo'));
    assert((await pg.textContent('#tabla-vista')).includes('Hay: 12 parejas, 3 rondas con mesas y tantos'));
    assert((await pg.textContent('#tabla-lista')).includes('Falta: los nombres de las 12 parejas'));
    assert((await pg.textContent('#tabla-lista')).includes('Falta decir') === false);
    assert.strictEqual(await pg.locator('#tabla-seguir').isDisabled(), true, 'sin fecha no se sigue: no se inventa');
    assert((await pg.textContent('#tabla-lista')).includes('Falta la fecha del torneo'));
    assert.strictEqual(await sinDesborde(pg), true); await pg.setViewportSize({ width: 320, height: 800 }); assert.strictEqual(await sinDesborde(pg), true, 'a 320 px no se corta nada'); await pg.setViewportSize({ width: 1000, height: 900 });
    await pg.fill('#tabla-nombre', 'Torneo de Ejemplo'); await pg.fill('#tabla-fecha', '12/10/2026');
    await pg.waitForFunction(() => !document.querySelector('#tabla-seguir').disabled);
    assert((await pg.textContent('#tabla-publicara')).includes('INCOMPLETO'));
    bien('tabla: la hoja RESULTADOS sola se entiende sin preguntar, dice qué hay y qué falta, y pide la fecha que el archivo no trae');
    await pg.click('#tabla-seguir');
    await pg.waitForSelector('#detalle-access');
    const t = await pg.textContent('#detalle-access');
    assert(t.includes('Partidas 1 a 3 de «Torneo de Ejemplo», 12 parejas, sin nombres ni licencias') && t.includes('Se publicará INCOMPLETO'), t);
    assert((await pg.textContent('#revision')).includes('Es una tabla de resultados de un organizador'));
    assert.strictEqual(await pg.locator('#revision li.bloquea').count(), 0); assert.strictEqual(await pg.locator('#copiar-bloque').count(), 0, 'incompleto: sin bloque del ranking');
    await pg.check('input[name=destino][value=borr]'); await pg.click('#publicar'); await pg.waitForSelector('#registro:has-text("borrador")');
    const j = api.json('borr', `datos/${ID}/actual.json`);
    assert.deepStrictEqual([j.torneo.estado, j.jornada.numero, j.torneo.n_participantes, j.emparejamientos.length, j.version, j.participantes[3].corto], ['terminado', 3, 12, 6, '1.0', 'Pareja 4']);
    assert.deepStrictEqual(j.jornadas.map((x) => x.numero), [1, 2, 3]); assert.deepStrictEqual(api.enClaro, []);
    bien('tabla: se publican las tres rondas como borrador, incompleto («Pareja N»), con sus mesas, sin nada en claro');
    assert.deepStrictEqual(errores, []); assert.deepStrictEqual(await pg.evaluate(() => window.__csp), []); await ctx.close();
  }

  /* ============ 2. Una fila por pareja y ronda, otros títulos y desordenada, con nombres, licencias y fecha ============ */
  {
    const [cab, filas] = T.mover(T.CAB_PP, T.filasPP(), [6, 5, 0, 3, 4, 1, 2, 8, 7, 9, 10, 11]);
    const { ctx, pg, api, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(cab, filas, 'pp'));
    assert.strictEqual(await pg.inputValue('#tabla-forma'), 'pareja-partida');
    assert.strictEqual(await pg.inputValue('#tabla-nombre'), 'Torneo de Ejemplo'); assert.strictEqual(await pg.inputValue('#tabla-fecha'), '12/10/2026');
    assert.strictEqual(await pg.locator('#tabla-seguir').isDisabled(), false, 'todo reconocido: se sigue con un clic');
    assert((await pg.textContent('#tabla-lista')).includes('Todo en orden'));
    await pg.click('#tabla-seguir'); await pg.waitForSelector('#detalle-access');
    assert((await pg.textContent('#detalle-access')).includes('con nombres y licencias') && (await pg.textContent('#detalle-access')).includes('Se publicará completo'));
    await pg.check('input[name=destino][value=borr]'); await pg.click('#publicar'); await pg.waitForSelector('#registro:has-text("borrador")');
    const j = api.json('borr', `datos/${ID}/actual.json`);
    assert.deepStrictEqual(j.clasificacion.map((c) => c.id), [11, 7, 2, 9, 5, 3, 6, 12, 4, 1, 10, 8], 'la misma clasificación que el Excel de Access con las mismas rondas');
    assert.deepStrictEqual([j.version, j.participantes[0].j1_licencia, j.participantes[0].j1_nombre, j.participantes[0].j1_apellido2], ['1.2', 90001, 'Aino', 'Aorda']); assert.deepStrictEqual(api.enClaro, []);
    bien('tabla: por pareja y ronda, con otros títulos y desordenada, se reconoce, se publica y da la misma clasificación que el Access; las licencias solo en el JSON cifrado');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  /* ============ 3. Una columna que no reconoce: lo marca, pregunta y no sigue hasta que se elija ============ */
  {
    const { ctx, pg, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(['Ronda', 'Mesa', 'Pareja', 'Tantos', 'Rival', 'Col6'], T.MESAS, 'raro'));
    assert((await pg.textContent('#tabla')).includes('No estoy seguro de todo'));
    const c = await columnas(pg);
    assert.deepStrictEqual([c.partida, c.pareja, c.tantos, c.rival, c.tantosRival], ['0', '2', '3', '4', ''], 'lo seguro, marcado; lo que no, vacío');
    await pg.fill('#tabla-nombre', 'Torneo de Ejemplo'); await pg.fill('#tabla-fecha', '12/10/2026');
    assert.strictEqual(await pg.locator('#tabla-seguir').isDisabled(), true); assert((await pg.textContent('#tabla-lista')).includes('Falta decir qué columna es los tantos de la pareja rival'));
    await pg.selectOption('#tabla-col-tantosRival', '5');
    await pg.waitForFunction(() => !document.querySelector('#tabla-seguir').disabled);
    bien('tabla: con una columna que no reconoce, deja marcado lo seguro, pregunta el resto y se sigue cuando la mesa elige');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  /* ============ 4. Lo que bloquea: una pareja dos veces en la misma ronda ============ */
  {
    const { ctx, pg, errores } = await escenario({ semilla: sembrarWeb });
    await subir(pg, excel(T.CAB_MESA, [...T.MESAS, [1, 7, 5, 300, 9, 100]], 'repetida'));
    await pg.fill('#tabla-fecha', '12/10/2026');
    assert.strictEqual(await pg.locator('#tabla-seguir').isDisabled(), true);
    assert(/La pareja 5 sale dos veces en la ronda 1/.test(await pg.textContent('#tabla-lista')), await pg.textContent('#tabla-lista'));
    assert.strictEqual(await pg.locator('#tabla-lista li.bloquea').count() >= 1, true);
    bien('tabla: una pareja dos veces en la misma ronda bloquea y lo dice con sus palabras');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  /* ============ 5. Lo de siempre sigue igual: una clasificación por pareja va a «¿Dónde está cada dato?» ============ */
  {
    const { ctx, pg, errores } = await escenario({ semilla: sembrarWeb });
    const cab = ['Equipo', 'Jugador A', 'Lic. A', 'Jugador B', 'Lic. B', 'Cat', 'Victorias', 'Derrotas', 'Tantos a favor', 'Tantos en contra', 'Saldo'];
    const filas = [[5, 'Aino Aomar Aorda', '46/9001', 'Bino Bomar Borda', '46/9002', 'A', 6, 1, 2100, 600, 1500], [3, 'Cino Comar', '46/9003', 'Dino Domar Dorda', '', 'A', 5, 2, 1994, 4094, -2100], [7, 'Eino Eomar Eorda', '', 'Fino Fomar Forda', '46/9005', 'A', 4, 3, 1200, 1188, 12], [12, 'Gino Gomar', '46/9006', 'Hino Homar', '46/9007', 'B', 3, 0, 900, 420, 480]];
    await abrir(pg); await pg.setInputFiles('#archivo', excel(cab, filas, 'clasif')); await pg.waitForSelector('#columnas');
    assert.strictEqual(await pg.locator('#tabla').count(), 0);
    bien('tabla: una fila por pareja (clasificación) sigue yendo a «¿Dónde está cada dato?», como hasta ahora');
    assert.deepStrictEqual(errores, []); await ctx.close();
  }

  for (const c of abiertos) await c.close().catch(() => {});
  await b.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.error('FALLA:', e.stack || e.message); process.exit(1); });
