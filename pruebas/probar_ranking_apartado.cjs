// publicar.html, apartado «8. Ranking» (assets/ranking-apartado.js), en un navegador de verdad con GitHub simulado.
// Datos inventados (licencias 9001 a 9999; nombre y apellidos con la misma inicial). Nunca se llama a la red real.
// Uso: python3 -m http.server 8765 &   node pruebas/probar_ranking_apartado.cjs
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const M = require('../assets/motor_ranking.js');
const base = process.argv[2] || 'http://localhost:8765';
const T = '2026-27', DATOS = `entregables/del_arbitro/ranking-fvd/datos_ranking_${T}.json`, EXCEL = `entregables/del_arbitro/ranking-fvd/Ranking_FVD_${T}.xlsx`, WEB = 'datos/ranking-de-prueba/actual.json';

const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const persona = (i) => { const c = L[i % 26], s = i >= 26 ? 'o' : ''; return { nombre: `${c}da${s}`, apellido1: `${c}rco${s}`, apellido2: `${c}lto${s}` }; };
const completo = (i) => `${persona(i).nombre} ${persona(i).apellido1}`;
const cod = (i) => 'J' + String(i + 1).padStart(4, '0');
const N = 44;
const fila = (puesto, i, j) => ({ fila: puesto, grupo: 'A', puesto, lic1: 9001 + i, nombre1: completo(i), lic2: 9001 + j, nombre2: completo(j), retirada: null, lic_sust: null, nombre_sust: null, sustituye_a: null, partidas_sust: null, caso: null });
const torneo = (col, nombre, fecha, tipo) => ({ col, nombre, fecha, tipo, fecha_licencias: null, partidas: 7, categoria_forzada: null, web_id: null, resultados: Array.from({ length: 20 }, (_, k) => fila(k + 1, 2 * k, 2 * k + 1)) });
const datosDePrueba = () => ({ formato: 'ranking-fvd-datos', version: 1, temporada: T, cerrada: false, plazas_manual: { sp: [], open: [] },
  ajustes: { antes_alta: true, n_mejores: 7, plazas_ce: 6, web_id: 'ranking-de-prueba', normativa_url: null, contacto: 'openpyxl' },
  jugadores: Array.from({ length: N }, (_, i) => ({ fila: 3 + i, codigo: cod(i), ...persona(i), renuncia_ce: false, plaza_suelta: null, notas: null })),
  licencias: Array.from({ length: N }, (_, i) => ({ fila: 3 + i, licencia: 9001 + i, codigo: cod(i), asociacion: 'Asociación de ejemplo', desde: 2026, hasta: null, alta: null })),
  torneos: [torneo(1, '1º Torneo de prueba', '2026-09-12', 'sp'), torneo(2, '2º Open de prueba', '2026-10-10', 'federacion')] });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rka-'));
let nExcel = 0;
// Un Excel del ranking de prueba (hoja WEB y hojas de entrada). `web`: lo que dice su hoja WEB, por defecto lo que sale de los datos.
function excel(datos, web) {
  const n = ++nExcel, j = path.join(tmp, `web${n}.json`), d = path.join(tmp, `datos${n}.json`), f = path.join(tmp, `rk${n}.xlsx`);
  fs.writeFileSync(j, JSON.stringify(web || M.calcular(datos).doc)); fs.writeFileSync(d, JSON.stringify(datos));
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), j, f, '--datos', d]);
  return f;
}

(async () => {
  const b = await chromium.launch();
  let hechos = 0; const bien = (t) => { hechos++; console.log('  ok  ' + t); };
  const quieto = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });
  // datos: el archivo de datos que ya hay en programas-domino (null: ninguno). previa: la misma GitHub simulada (otro dispositivo).
  async function escenario({ datos = null, ancho = 1000, api: previa, abrir = true } = {}) {
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, timezoneId: 'Europe/Madrid', locale: 'es-ES', acceptDownloads: true });
    const api = await instalar(ctx, { plegado: true });
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    if (previa) for (const clave of ['web', 'borr', 'prog']) api.repos[clave] = previa.repos[clave];
    else {
      api.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-11-01T00:00:00Z', torneos: [] }));
      api.poner('prog', 'entregables/DESCARGAS.md', Buffer.from('# Descargas\n'));
      if (datos) api.poner('prog', DATOS, Buffer.from(JSON.stringify(datos, null, 1) + '\n'));
    }
    await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    const pg = await ctx.newPage(), errores = [], consola = [];
    pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => { consola.push(m.text()); if (/Content Security Policy|Refused to/i.test(m.text())) errores.push(m.text()); });
    await pg.goto(base + '/publicar.html');
    await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await quieto(pg);
    const x = { ctx, pg, api, errores, consola };
    if (abrir) { await pg.click('#plegar-ranking > summary'); await pg.waitForSelector('#rk8-cab > *'); await quieto(pg); }
    return x;
  }
  const textoDe = (api, ruta) => api.repos.prog.get(ruta).texto.toString('utf8');
  const datosDe = (api) => JSON.parse(textoDe(api, DATOS));
  const puts = (x, desde = 0) => x.api.reqs.slice(desde).filter((r) => r.metodo === 'PUT' || r.metodo === 'DELETE');
  const sinCortes = async (pg) => assert.strictEqual(await pg.evaluate(() => {
    for (const d of document.querySelectorAll('#plegar-ranking details')) d.open = true;
    return document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('#plegar-ranking *')].every((e) => /^(SELECT|INPUT|TEXTAREA)$/.test(e.tagName) || e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline');
  }), true, 'se corta algo');
  // Nada de nombres ni licencias en la dirección, la consola, el almacenamiento del navegador ni los mensajes de los commits
  async function limpio(x) {
    assert.deepStrictEqual([x.api.violaciones, x.api.enClaro, x.errores], [[], [], []]);
    const fuera = [x.pg.url(), x.consola.join(' '), await x.pg.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])), ...[...x.api.puts, ...x.api.putsProg, ...x.api.dels].map((p) => p.mensaje)].join(' ');
    assert(!/\b9\d{3}\b|\bada\b|\barco\b|\bzoe\b|\bzarco\b/i.test(fuera.replace(/tumesa\.clave":"[^"]*"/, '')), 'se ha colado un nombre o una licencia: ' + fuera.slice(0, 300));
    await x.ctx.close();
  }
  // Un registro que ha terminado: bien o con «Reintentar»
  const terminado = async (pg) => { await pg.waitForFunction(() => /✔ (Ranking|Listo|Guardado|Publicado)/.test(document.querySelector('#rk8-registro').textContent) || !document.querySelector('#rk8-reintento').hidden, null, { timeout: 60000 }); await quieto(pg); };

  console.log('A. Pasar el ranking al panel');
  for (const ancho of [1000, 320]) {
    const x = await escenario({ ancho });
    assert((await x.pg.textContent('#rk8-cab')).includes('todavía se lleva con el Excel'));
    await x.pg.setInputFiles('#rk8-excel', excel(datosDePrueba()));
    await x.pg.waitForSelector('#rk8-pasar-boton'); await quieto(x.pg);
    assert((await x.pg.textContent('#rk8-pasar')).includes('coincide con el Excel'));
    await sinCortes(x.pg);
    await x.pg.click('#rk8-pasar-boton');
    assert.deepStrictEqual(puts(x), [], 'la primera confirmación no escribe nada');
    await x.pg.click('#rk8-si'); await terminado(x.pg);
    const d = datosDe(x.api);
    assert.deepStrictEqual([d.temporada, d.jugadores.length, d.licencias.length, d.torneos.length, d.historial.map((h) => h.que)], [T, N, N, 2, ['Ranking pasado al panel']]);
    assert(x.api.repos.prog.has(EXCEL));
    assert(/datos_ranking_2026-27\.json/.test(textoDe(x.api, 'entregables/DESCARGAS.md')) && /Ranking_FVD_2026-27\.xlsx/.test(textoDe(x.api, 'entregables/DESCARGAS.md')));
    assert.deepStrictEqual(puts(x).filter((r) => !/programas-domino/.test(r.ruta)), [], 'la web no se toca');
    await x.pg.waitForFunction(() => /44 jugadores/.test(document.querySelector('#rk8-cab').textContent));
    await sinCortes(x.pg);
    bien(`${ancho} px: coincide, doble confirmación, datos y Excel en el repositorio privado; la web no cambia`);
    await limpio(x);
  }
  {
    const x = await escenario();
    const datos = datosDePrueba(), web = M.calcular(datos).doc; web.ranking[0].total += 10;
    await x.pg.setInputFiles('#rk8-excel', excel(datos, web));
    await x.pg.waitForSelector('#rk8-no-coincide'); await quieto(x.pg);
    assert.strictEqual(await x.pg.locator('#rk8-pasar-boton').count(), 0);
    assert((await x.pg.textContent('#rk8-dif')).includes('total:'));
    assert.deepStrictEqual(puts(x), []);
    bien('si el cálculo no coincide con el Excel, dice en qué y no deja seguir');
    await limpio(x);
  }
  {
    const x = await escenario();
    const datos = datosDePrueba(); datos.torneos[0].resultados[0].retirada = 9;      // fuera de las 7 partidas: ✖
    x.api.poner('prog', EXCEL, Buffer.from('otro Excel'));
    await x.pg.setInputFiles('#rk8-excel', excel(datos));
    await x.pg.waitForSelector('#rk8-pasar-boton'); await quieto(x.pg);
    const t = await x.pg.textContent('#rk8-pasar');
    assert(/Retirada: escribe la partida/.test(t) && /La web no cambiará hasta corregirlos/.test(t), t);
    assert(await x.pg.isVisible('#rk8-excel-distinto'), 'avisa de que se sustituye el Excel que ya había');
    // A la vez, otra mesa ha pasado ya la temporada: no se pisa
    x.api.poner('prog', DATOS, Buffer.from(JSON.stringify(datosDePrueba())));
    await x.pg.click('#rk8-pasar-boton'); await x.pg.click('#rk8-si'); await terminado(x.pg);
    assert(/Ya hay datos del ranking/.test(await x.pg.textContent('#rk8-registro')));
    assert.deepStrictEqual(datosDe(x.api), datosDePrueba());
    assert.strictEqual(textoDe(x.api, EXCEL), 'otro Excel');
    bien('con ✖ los enseña y deja pasar; avisa del Excel que ya había; si otra mesa pasó antes, no pisa nada');
    await limpio(x);
  }

  console.log(`\n${hechos} comprobaciones bien`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
