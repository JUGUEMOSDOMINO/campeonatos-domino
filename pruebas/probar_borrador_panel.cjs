// Prueba del panel «Publicar» de un borrador (publicar.html) cuando el campeonato ya está en la web: dice en claro qué añade y qué sustituye, pide marcar una casilla si sustituye
// algo ya publicado, no cambia la clasificación de la web con un borrador anterior, y un corte a medias se reintenta sin perder el borrador. API de GitHub simulada; datos INVENTADOS.
// Uso: node pruebas/probar_borrador_panel.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const C = require('../assets/contrato.js');
const base = process.argv[2] || 'http://localhost:8765';

const ID = 'torneo-de-borradores-de-ejemplo-2026-12-05', N = 7;
const nn = (n) => String(n).padStart(2, '0');
const ruta = (f) => `datos/${ID}/${f}`;
const partida = (n) => {
  const ganan = n % 2 ? 1 : 2;
  return { version: '1.0', publicado: '2026-12-05T10:00:00Z',
    torneo: { id: ID, nombre: 'Torneo de Borradores de Ejemplo', tipo: 'parejas', temporada: '2026-2027', fecha: '2026-12-05', estado: n === N ? 'terminado' : 'en_juego', n_jornadas: N, n_participantes: 2, hay_b: false },
    jornada: { numero: n, completa: true, mesas_pendientes: 0 },
    participantes: [{ id: 1, corto: 'Pareja Uno', grupo: 'A' }, { id: 2, corto: 'Pareja Dos', grupo: 'A' }],
    clasificacion: [{ id: ganan, grupo: 'A', puesto: 1, gan: n, jug: n }, { id: 3 - ganan, grupo: 'A', puesto: 2, gan: 0, jug: n }],
    emparejamientos: [{ mesa: 1, grupo: 'A', izq: [1], dcha: [2], estado: 'jugada', p_izq: ganan === 1 ? 1 : 0, p_dcha: ganan === 2 ? 1 : 0, t_izq: 100, t_dcha: 90 }] };
};
const entrada = (n) => ({ id: ID, nombre: 'Torneo de Borradores de Ejemplo', tipo: 'parejas', temporada: '2026-2027', fecha: '2026-12-05', estado: n === N ? 'terminado' : 'en_juego', jornada_actual: n, n_jornadas: N, n_participantes: 2, ganador: n === N ? { id: 1, corto: 'Pareja Uno' } : null });
const ficheros = (nums) => {
  const f = {}; for (const n of nums) f[`jornada_${nn(n)}.json`] = C.aTexto(partida(n));
  const u = Math.max(...nums);
  f['actual.json'] = C.aTexto(C.conJornadas(partida(u), nums.map((n) => ({ numero: n, completa: true, publicado: '2026-12-05T10:00:00Z' }))));
  return f;
};
const indice = (n) => C.aTexto({ version: '1.0', publicado: '2026-12-05T10:30:00Z', torneos: [entrada(n)] });
const siembra = (web, borr) => (api) => {
  if (web) { for (const [f, t] of Object.entries(ficheros(web))) api.ponerCifrado(ruta(f), t); api.ponerCifrado('datos/indice.json', indice(Math.max(...web))); }
  else api.ponerCifrado('datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T10:30:00Z', torneos: [] }));
  for (const [f, t] of Object.entries(ficheros(borr))) api.poner('borr', ruta(f), t);
  api.poner('borr', 'datos/indice.json', indice(Math.max(...borr)));
};

(async () => {
  const b = await chromium.launch();
  let hechos = 0; const bien = (t) => { hechos++; console.log('  ok  ' + t); };
  async function escenario(semilla, ancho = 1000) {
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    const api = await instalar(ctx, {});
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    semilla(api);
    await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    const pg = await ctx.newPage(); const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push(m.text()));
    await pg.goto(base + '/publicar.html');
    await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForSelector('#lista-borr[data-listo]', { state: 'attached' });
    await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
    await pg.evaluate(() => document.querySelectorAll('#plegable-web, #plegable-borr').forEach((d) => { d.open = true; }));
    return { ctx, pg, api, errores };
  }
  const abrirPanel = async (pg) => { await pg.click(`#lista-borr li.torneo[data-id="${ID}"] button:text("Publicar")`); await pg.waitForSelector(`#lista-borr li.torneo[data-id="${ID}"] .aviso-accion`); return pg.textContent(`#lista-borr li.torneo[data-id="${ID}"] .aviso-accion`); };
  const sinCortes = async (pg) => assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('.aviso-accion, .aviso-accion p, .acciones')].every((e) => e.scrollWidth <= e.clientWidth + 1)), true, 'se corta algo');
  const web = (api, f) => api.json('web', ruta(f)), restoBorr = (api) => [...api.repos.borr.keys()].filter((k) => k.startsWith(`datos/${ID}/`));
  const botonSi = (pg) => pg.locator('#lista-borr .aviso-accion ~ .acciones button:text("Sí, publicar en la web")');

  console.log('Borrador anterior a lo publicado');
  for (const ancho of [1000, 320]) {
    const { ctx, pg, api, errores } = await escenario(siembra([7], [1, 2, 3, 4, 5, 6]), ancho);
    const antes = web(api, 'actual.json'); const indiceAntes = api.repos.web.get('datos/indice.json').texto;
    const txt = await abrirPanel(pg);
    assert(txt.includes('última publicada') && txt.includes('Se añaden las partidas 1, 2, 3, 4, 5 y 6.'), txt);
    assert(txt.includes('no cambian') && !txt.includes('Se sustituyen'), txt);
    assert.strictEqual(await pg.locator('#sustituir-publicadas').count(), 0, 'sin sustituir no hay casilla');
    assert.strictEqual(await botonSi(pg).isDisabled(), false);
    await sinCortes(pg);
    await botonSi(pg).click();
    await pg.waitForSelector('#registro-mesa:has-text("Publicado. Se han añadido las partidas 1, 2, 3, 4, 5 y 6")');
    await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
    const a = web(api, 'actual.json');
    assert.deepStrictEqual(a.jornadas.map((x) => x.numero), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepStrictEqual([a.jornada.numero, a.torneo.estado, a.clasificacion], [7, 'terminado', antes.clasificacion && partida(7).clasificacion]);
    assert.strictEqual(api.repos.web.get('datos/indice.json').texto, indiceAntes, 'índice igual');
    assert.deepStrictEqual(restoBorr(api), []);
    assert.deepStrictEqual([api.violaciones, api.enClaro, errores], [[], [], []]);
    bien(`${ancho} px: final de 7 en la web y borrador de 1 a 6: dice qué añade, no pide casilla, la final y el índice no cambian y se ven las 7`);
    await ctx.close();
  }

  console.log('Sustituir lo ya publicado pide confirmación');
  {
    const { ctx, pg, api } = await escenario(siembra([1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6]), 390);
    const txt = await abrirPanel(pg);
    assert(txt.includes('No se añade ninguna') && txt.includes('Se sustituyen las partidas 1, 2, 3, 4, 5 y 6, que ya estaban publicadas'), txt);
    assert.strictEqual(await botonSi(pg).isDisabled(), true, 'sin marcar la casilla no se puede');
    await sinCortes(pg);
    const escrituras = api.putsProg.length + api.puts.length + api.dels.length;
    await pg.click('#lista-borr button:text("Cancelar")');
    assert.strictEqual(api.puts.length + api.putsProg.length + api.dels.length, escrituras, 'cancelar no escribe nada');
    assert.strictEqual(restoBorr(api).length, 7);
    await abrirPanel(pg);
    await pg.check('#sustituir-publicadas'); assert.strictEqual(await botonSi(pg).isDisabled(), false);
    await pg.uncheck('#sustituir-publicadas'); assert.strictEqual(await botonSi(pg).isDisabled(), true);
    await pg.check('#sustituir-publicadas'); await botonSi(pg).click();
    await pg.waitForSelector('#registro-mesa:has-text("han sustituido las partidas 1, 2, 3, 4, 5 y 6")');
    await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
    assert.deepStrictEqual(web(api, 'actual.json').jornadas.map((x) => x.numero), [1, 2, 3, 4, 5, 6, 7]);
    assert.strictEqual(web(api, 'actual.json').jornada.numero, 7);
    assert.deepStrictEqual(restoBorr(api), []);
    bien('con 1 a 7 ya en la web: dice que sustituye, el botón espera a la casilla, cancelar no escribe y al confirmar se sustituyen las seis');
    await ctx.close();
  }

  console.log('Borrador más reciente, torneo nuevo, corte a medias');
  {
    const { ctx, pg, api } = await escenario(siembra([1, 2, 3], [4, 5, 6]));
    const txt = await abrirPanel(pg);
    assert(txt.includes('Se añaden las partidas 4, 5 y 6.') && txt.includes('pasan a ser los de la partida 6'), txt);
    await botonSi(pg).click(); await pg.waitForSelector('#registro-mesa:has-text("Publicado. La web lo mostrará")');
    await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
    assert.deepStrictEqual([web(api, 'actual.json').jornada.numero, web(api, 'actual.json').jornadas.map((x) => x.numero)], [6, [1, 2, 3, 4, 5, 6]]);
    assert.strictEqual(api.json('web', 'datos/indice.json').torneos[0].jornada_actual, 6);
    bien('borrador más reciente: añade las tres y la web pasa a la 6');
    await ctx.close();
  }
  {
    const { ctx, pg, api } = await escenario(siembra(null, [1, 2, 3]));
    const txt = await abrirPanel(pg);
    assert(txt.includes('se copian 4 archivos') || txt.includes('Se copian 4 archivos'), txt);
    assert(!txt.includes('Se añaden'), 'un torneo nuevo se publica como siempre');
    await botonSi(pg).click(); await pg.waitForSelector('#registro-mesa:has-text("Publicado.")');
    await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
    assert.deepStrictEqual(web(api, 'actual.json').jornadas.map((x) => x.numero), [1, 2, 3]);
    assert.deepStrictEqual(restoBorr(api), []);
    bien('un torneo que no estaba en la web se publica como hoy');
    await ctx.close();
  }
  {
    const { ctx, pg, api } = await escenario(siembra([1, 2, 3, 4, 5, 6, 7], [3, 4]));
    let cortado = false;
    api.fallar = (m, clave, r) => { if (!cortado && m === 'PUT' && clave === 'web' && r === ruta('actual.json')) { cortado = true; return 500; } return null; };
    await abrirPanel(pg); await pg.check('#sustituir-publicadas'); await botonSi(pg).click();
    await pg.waitForSelector('#reintento-mesa button:text("Reintentar")');
    assert.strictEqual(restoBorr(api).length, 3, 'el borrador sigue entero mientras falte algo en la web');
    assert(/Falta: .*actual\.json/.test(await pg.textContent('#registro-mesa')), await pg.textContent('#registro-mesa'));
    await pg.click('#reintento-mesa button:text("Reintentar")');
    await pg.waitForSelector('#registro-mesa:has-text("han sustituido las partidas 3 y 4")');
    await pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
    assert.deepStrictEqual(web(api, 'actual.json').jornadas.map((x) => x.numero), [1, 2, 3, 4, 5, 6, 7]);
    assert.strictEqual(web(api, 'actual.json').jornada.numero, 7);
    assert.deepStrictEqual(restoBorr(api), []);
    assert.deepStrictEqual([api.violaciones, api.enClaro], [[], []]);
    bien('un corte al apuntar actual.json deja el borrador entero y «Reintentar» termina sin duplicar nada');
    await ctx.close();
  }

  await b.close();
  console.log(`\n${hechos} bien`);
})().catch((e) => { console.error(e); process.exit(1); });
