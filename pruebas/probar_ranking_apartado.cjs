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
  const sinCortes = async (pg) => assert.deepStrictEqual(await pg.evaluate(() => {
    for (const d of document.querySelectorAll('#plegar-ranking details')) d.open = true;
    const cortados = [...document.querySelectorAll('#plegar-ranking *')].filter((e) => !/^(SELECT|INPUT|TEXTAREA|OPTION)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline');
    return [...(document.documentElement.scrollWidth > window.innerWidth ? ['la página es más ancha que la pantalla'] : []), ...cortados.map((e) => `${e.tagName}#${e.id}.${e.className} ${e.scrollWidth}>${e.clientWidth}`)];
  }), [], 'se corta algo');
  // Nada de nombres ni licencias en la dirección, la consola, el almacenamiento del navegador ni los mensajes de los commits
  async function limpio(x) {
    assert.deepStrictEqual([x.api.violaciones, x.api.enClaro, x.errores], [[], [], []]);
    const fuera = [x.pg.url(), x.consola.join(' '), await x.pg.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])), ...[...x.api.puts, ...x.api.putsProg, ...x.api.dels].map((p) => p.mensaje)].join(' ');
    assert(!/\b9\d{3}\b|\bada\b|\barco\b|\bzoe\b|\bzarco\b/i.test(fuera.replace(/tumesa\.clave":"[^"]*"/, '')), 'se ha colado un nombre o una licencia: ' + fuera.slice(0, 300));
    await x.ctx.close();
  }
  // Sube un Excel por el único campo de la página («4. Subir archivo») y lo coge en «8. Ranking» para pasarlo al panel
  const paraPasar = async (x, f) => {
    await x.pg.setInputFiles('#archivo', f);
    await x.pg.waitForSelector('#rk8-subido'); await quieto(x.pg);
    await x.pg.click('#rk8-subido');
  };
  // Un registro que ha terminado: bien o con «Reintentar»
  const terminado = async (pg) => { await pg.waitForFunction(() => /✔ (Ranking|Listo|Guardado|Publicado)/.test(document.querySelector('#rk8-registro').textContent) || !document.querySelector('#rk8-reintento').hidden, null, { timeout: 60000 }); await quieto(pg); };

  console.log('A. Pasar el ranking al panel');
  for (const ancho of [1000, 320]) {
    const x = await escenario({ ancho });
    assert((await x.pg.textContent('#rk8-cab')).includes('todavía se lleva con el Excel'));
    await paraPasar(x, excel(datosDePrueba()));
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
    await paraPasar(x, excel(datos, web));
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
    await paraPasar(x, excel(datos));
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

  console.log('B y D. Jugadores, licencias y lista de enero');
  const vista = async (pg, id) => { await pg.click(`#rk8-menu button[data-vista=${id}]`); };
  const guardar = async (x) => { await x.pg.click('#rk8-guardar'); await terminado(x.pg); };
  const webDe = (x) => x.api.json('web', WEB);
  for (const ancho of [1000, 320]) {
    const x = await escenario({ datos: datosDePrueba(), ancho });
    assert(await x.pg.isVisible('#rk8-publicar'), 'datos sin publicar: sale «Publicar»');
    await x.pg.click('#rk8-publicar'); await terminado(x.pg);
    await x.pg.waitForSelector('#rk8-al-dia');
    assert.strictEqual(webDe(x).ranking.length, 40);
    await vista(x.pg, 'jugadores');
    await x.pg.fill('#rk8-buscar', 'ada arco');
    await x.pg.click('#rk8-hallados button');
    await x.pg.click('#rk8-b-licencia');
    await x.pg.fill('#rk8-l-lic', '9801');
    await x.pg.fill('#rk8-l-anio', '2027');
    const antes = x.api.reqs.length;
    await x.pg.click('#rk8-licencia button[type=submit]');
    await x.pg.waitForSelector('#rk8-como-queda');
    assert(/9001 → .*9801/.test(await x.pg.textContent('#rk8-cambios')), await x.pg.textContent('#rk8-como-queda'));
    assert.deepStrictEqual(puts(x, antes), [], 'la vista no escribe nada');
    await sinCortes(x.pg);
    await guardar(x);
    let d = datosDe(x.api);
    assert.deepStrictEqual(d.licencias.filter((l) => l.codigo === cod(0)).map((l) => [l.licencia, l.desde, l.hasta]), [[9001, 2026, 2026], [9801, 2027, null]]);
    assert.strictEqual(d.historial[0].que, 'Apuntada una licencia');
    assert(d.historial[0].cambios.some((c) => c[0] === cod(0)));
    assert(webDe(x).ranking.some((f) => f.licencia === '46/ 9801'));
    const escritos = puts(x, antes).map((r) => (/programas-domino/.test(r.ruta) ? 'prog' : 'web'));
    assert(escritos[0] === 'prog' && escritos.lastIndexOf('prog') < escritos.indexOf('web'), 'primero lo privado: ' + escritos);
    // añadir un jugador con un nombre repetido pide confirmarlo
    await x.pg.click('#rk8-nuevo');
    await x.pg.fill('#rk8-n-nombre', persona(1).nombre); await x.pg.fill('#rk8-n-ape1', persona(1).apellido1);
    await x.pg.click('#rk8-anadir button[type=submit]');
    assert(/Ya hay 1 jugador/.test(await x.pg.textContent('#rk8-n-repetido')));
    await x.pg.check('#rk8-n-otra'); await x.pg.click('#rk8-anadir button[type=submit]');
    await guardar(x);
    d = datosDe(x.api);
    assert.deepStrictEqual([d.jugadores.length, d.jugadores[N].codigo], [N + 1, cod(N)]);
    // una licencia de más de 4 cifras se dice claro y no se guarda
    await vista(x.pg, 'jugadores');
    await x.pg.fill('#rk8-buscar', '9802'); assert(/No hay nadie/.test(await x.pg.textContent('#rk8-hallados')));
    await x.pg.fill('#rk8-buscar', 'bda brco'); await x.pg.click('#rk8-hallados button'); await x.pg.click('#rk8-b-licencia');
    await x.pg.fill('#rk8-l-lic', '10001'); await x.pg.click('#rk8-licencia button[type=submit]');
    assert(/hasta 4 cifras/.test(await x.pg.textContent('#rk8-licencia-prev')));
    await sinCortes(x.pg);
    bien(`${ancho} px: publicar, licencia nueva con su vista previa, jugador nuevo con aviso de repetido y licencia demasiado larga`);
    await limpio(x);
  }
  {
    const x = await escenario({ datos: datosDePrueba() });
    const lista = ['Licencia anterior\tLicencia nueva\tNombre', `9001\t9701\t${completo(0)}`, `9002\t9702\t${completo(1)}`, `9002\t9702\t${completo(1)}`, `9003\t9703\t${completo(2)}`, `9003\t9704\t${completo(2)}`,
      '9999\t9705\tZoe Zarco', `9005\t9706\t${completo(9)}`, 'sin números'].join('\n');
    await vista(x.pg, 'enero');
    await x.pg.fill('#rk8-lista', lista); await x.pg.fill('#rk8-desde', '2027'); await x.pg.click('#rk8-ver-lista');
    const t = await x.pg.textContent('#rk8-plan');
    assert(/Se cambia: 2/.test(t) && /No se encuentra: 1/.test(t) && /Repetido o dudoso: 5/.test(t) && /Ya estaba: 0/.test(t), t);
    await sinCortes(x.pg);
    await x.pg.click('#rk8-e-ver'); await guardar(x);
    assert.deepStrictEqual(datosDe(x.api).licencias.filter((l) => l.desde === 2027).map((l) => l.licencia), [9701, 9702]);
    // pegar otra vez la misma lista no cambia nada
    await vista(x.pg, 'enero');
    await x.pg.fill('#rk8-lista', lista); await x.pg.fill('#rk8-desde', '2027'); await x.pg.click('#rk8-ver-lista');
    assert(/Se cambia: 0/.test(await x.pg.textContent('#rk8-plan')) && /Ya estaba: 2/.test(await x.pg.textContent('#rk8-plan')));
    assert.strictEqual(await x.pg.locator('#rk8-e-ver').count(), 0);
    bien('lista de enero: se cambia, no se encuentra y repetido antes de guardar; pegarla otra vez no cambia nada');
    await limpio(x);
  }
  {
    // Dos dispositivos: el segundo no pisa lo que guardó el primero
    const a = await escenario({ datos: datosDePrueba() }), b2 = await escenario({ api: a.api });
    const prepara = async (x, i, lic) => {
      await vista(x.pg, 'jugadores'); await x.pg.fill('#rk8-buscar', completo(i)); await x.pg.click('#rk8-hallados button'); await x.pg.click('#rk8-b-licencia');
      await x.pg.fill('#rk8-l-lic', String(lic)); await x.pg.fill('#rk8-l-anio', '2027'); await x.pg.click('#rk8-licencia button[type=submit]'); await x.pg.waitForSelector('#rk8-guardar');
    };
    await prepara(a, 0, 9601); await prepara(b2, 1, 9602);
    await guardar(a); await guardar(b2);
    assert(/han cambiado desde que los viste/.test(await b2.pg.textContent('#rk8-registro')));
    assert.deepStrictEqual(datosDe(a.api).licencias.filter((l) => l.desde === 2027).map((l) => l.licencia), [9601]);
    await prepara(b2, 1, 9602); await guardar(b2);
    assert.deepStrictEqual(datosDe(a.api).licencias.filter((l) => l.desde === 2027).map((l) => l.licencia), [9601, 9602]);
    bien('dos dispositivos a la vez: el segundo no pisa nada y, al volver a mirar, guarda lo suyo');
    await limpio(a); await limpio(b2);
  }
  {
    // Si la web falla, queda dicho y el botón «Publicar»
    const x = await escenario({ datos: datosDePrueba() });
    x.api.fallar = (metodo, clave) => (clave === 'web' && metodo !== 'GET' ? 500 : null);
    await x.pg.click('#rk8-publicar'); await terminado(x.pg);
    assert(await x.pg.isVisible('#rk8-atrasada') && await x.pg.isVisible('#rk8-reintento button'), await x.pg.textContent('#rk8-registro'));
    assert.strictEqual(webDe(x), null);
    x.api.fallar = null;
    await x.pg.click('#rk8-reintento button'); await x.pg.waitForSelector('#rk8-al-dia'); await quieto(x.pg);
    assert.strictEqual(webDe(x).ranking.length, 40);
    bien('si la web falla, dice que no tiene los últimos cambios y se puede reintentar');
    await limpio(x);
  }

  console.log('C. Corregir un torneo');
  for (const ancho of [1000, 320]) {
    const datos = datosDePrueba();
    datos.torneos[0].resultados[2].retirada = 9;                       // dos ✖ en filas distintas
    datos.torneos[0].resultados[3].retirada = 12;
    const x = await escenario({ datos, ancho });
    assert((await x.pg.textContent('#rk8-bloqueos')).includes('grupo A, puesto 3: Retirada'), await x.pg.textContent('#rk8-cab'));
    assert.strictEqual(await x.pg.locator('#rk8-publicar').count(), 0);
    await vista(x.pg, 'torneos');
    assert((await x.pg.textContent('#rk8-torneos')).includes('2 ✖'));
    await x.pg.locator('#rk8-torneos button').first().click();
    await sinCortes(x.pg);
    const arreglar = async (fila) => {
      await x.pg.click(`#rk8-filas [data-fila="${fila}"] button:text-is("Corregir")`);
      await x.pg.fill('#rk8-f-ret', ''); await x.pg.click('#rk8-f button[type=submit]'); await x.pg.waitForSelector('#rk8-guardar');
      await sinCortes(x.pg);
      await guardar(x);
    };
    await arreglar(3);
    assert.strictEqual(datosDe(x.api).torneos[0].resultados[2].retirada, null);
    assert.strictEqual(webDe(x), null, 'con un ✖ pendiente la web no cambia');
    assert(/puesto 4/.test(await x.pg.textContent('#rk8-bloqueos')));
    await arreglar(4);
    await x.pg.waitForSelector('#rk8-al-dia');
    assert.strictEqual(webDe(x).ranking.length, 40);
    // cambiar quién es un jugador: el que no jugó el torneo 1 entra en la fila 1
    await x.pg.click('#rk8-filas [data-fila="1"] button:text-is("Corregir")');
    await x.pg.fill('#rk8-f-1-buscar', 'odao orcoo');
    await x.pg.click('#rk8-f fieldset:first-of-type .vals button');
    assert.deepStrictEqual([await x.pg.inputValue('#rk8-f-1-lic'), await x.pg.inputValue('#rk8-f-1-nombre')], ['9041', completo(40)]);
    await x.pg.click('#rk8-f button[type=submit]'); await guardar(x);
    assert.deepStrictEqual([datosDe(x.api).torneos[0].resultados[0].lic1, datosDe(x.api).torneos[0].resultados[0].nombre1], [9041, completo(40)]);
    // un error nuevo no se deja guardar
    await x.pg.click('#rk8-filas [data-fila="2"] button:text-is("Corregir")');
    await x.pg.fill('#rk8-f-1-lic', '9041'); await x.pg.click('#rk8-f button[type=submit]');
    assert(/No se puede guardar/.test(await x.pg.textContent('#rk8-f-prev')));
    assert.strictEqual(await x.pg.locator('#rk8-guardar').count(), 0);
    // no puntúa y vuelve
    await x.pg.click('#rk8-t-apartar');
    assert(/deja de puntuar/.test(await x.pg.textContent('#rk8-cambia')) && !(await x.pg.locator('#rk8-pierde').count()));
    await guardar(x);
    assert.deepStrictEqual([datosDe(x.api).torneos.map((t) => t.nombre), datosDe(x.api).apartados.length, webDe(x).torneos.length], [['2º Open de prueba'], 1, 1]);
    await x.pg.click('#rk8-menu button[data-vista=torneos]');
    await x.pg.click('#rk8-apartados button'); await guardar(x);
    assert.deepStrictEqual([datosDe(x.api).torneos.map((t) => t.nombre), webDe(x).torneos.length], [['1º Torneo de prueba', '2º Open de prueba'], 2]);
    // quitar: dice que se pierde
    await x.pg.click('#rk8-menu button[data-vista=torneos]');
    await x.pg.locator('#rk8-torneos button').last().click();
    await x.pg.click('#rk8-t-quitar');
    assert(/2º Open/.test(await x.pg.textContent('#rk8-pierde')));
    await guardar(x);
    assert.strictEqual(datosDe(x.api).torneos.length, 1);
    await sinCortes(x.pg);
    bien(`${ancho} px: los ✖ con su puesto, se corrigen, cambiar un jugador, no puntúa y vuelve, quitar`);
    await limpio(x);
  }

  console.log('E. El Excel, segunda vía');
  const subir = async (x, f) => { await x.pg.setInputFiles('#archivo', f); await x.pg.waitForSelector('#ranking-en-panel'); await quieto(x.pg); };
  for (const ancho of [1000, 320]) {
    // El panel va por delante: un jugador y una licencia más, y un torneo más que el Excel antiguo
    const panel = datosDePrueba();
    panel.jugadores.push({ fila: 3 + N, codigo: cod(N), ...persona(N), renuncia_ce: false, plaza_suelta: null, notas: null });
    panel.licencias.push({ fila: 3 + N, licencia: 9801, codigo: cod(N), asociacion: 'Asociación de ejemplo', desde: 2026, hasta: null, alta: null });
    panel.historial = [{ fecha: new Date(Date.now() + 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z'), que: 'Añadido un jugador', cambios: [] }];   // después de que se guardara el Excel
    const viejo = datosDePrueba(); viejo.torneos = [viejo.torneos[0]];
    const x = await escenario({ datos: panel, ancho, abrir: false });
    await subir(x, excel(viejo));
    await x.pg.waitForSelector('#rk8-traer');
    assert((await x.pg.textContent('#ranking-en-panel')).includes('no se publica solo'));
    const pierde = await x.pg.textContent('#rk8-pierde');
    assert(/2º Open/.test(pierde) && /9801/.test(pierde) && pierde.includes(cod(N)), pierde);
    assert(await x.pg.isVisible('#rk8-excel-viejo'), 'avisa de que es más antiguo');
    assert.strictEqual(await x.pg.evaluate(() => { const a = document.querySelector('#rk8-pierde'), b = document.querySelector('#rk8-excel-viejo'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }), true, 'lo que se pierde, lo primero');
    await sinCortes(x.pg);
    await x.pg.click('#rk8-traer');
    assert.deepStrictEqual(puts(x), [], 'nada sin la segunda confirmación');
    await x.pg.click('#rk8-si'); await terminado(x.pg);
    const d = datosDe(x.api);
    assert.deepStrictEqual([d.torneos.length, d.jugadores.length, d.historial[0].que, d.historial.length], [1, N, 'Traído un Excel del ranking', 2]);
    assert(x.api.repos.prog.has(EXCEL) && webDe(x).torneos.length === 1);
    bien(`${ancho} px: un Excel antiguo dice primero lo que SE PIERDE y que es viejo; con doble confirmación sustituye`);
    await limpio(x);
  }
  {
    const x = await escenario({ datos: datosDePrueba(), abrir: false });
    await subir(x, excel(datosDePrueba()));
    await x.pg.waitForSelector('#rk8-excel-igual');
    assert.deepStrictEqual(puts(x), []);
    const otra = datosDePrueba(); otra.temporada = '2025-26';
    await x.pg.setInputFiles('#archivo', excel(otra));
    await x.pg.waitForFunction(() => /pisaría/.test((document.querySelector('#ranking-en-panel') || {}).textContent || ''));
    assert.deepStrictEqual(puts(x), []);
    // Descargar: el Excel de la Mesa con los datos de ahora; al subirlo, dice lo mismo
    x.api.poner('prog', EXCEL, fs.readFileSync(excel(datosDePrueba())));
    await quieto(x.pg);
    await x.pg.evaluate(() => { document.querySelector('#plegar-ranking').open = true; });
    await x.pg.click('#rk8-menu button[data-vista=excel]');
    const [bajada] = await Promise.all([x.pg.waitForEvent('download'), x.pg.click('#rk8-descargar')]);
    assert.strictEqual(bajada.suggestedFilename(), `Ranking_FVD_${T}.xlsx`);
    const guardado = path.join(tmp, 'bajado.xlsx'); await bajada.saveAs(guardado);
    await subir(x, guardado);
    await x.pg.waitForSelector('#rk8-excel-igual');
    await sinCortes(x.pg);
    bien('el mismo Excel no cambia nada, el de otra temporada anterior no se publica y el descargado vuelve igual');
    await limpio(x);
  }

  {
    const x = await escenario({ datos: datosDePrueba(), abrir: false });
    const NM = require('../assets/nombres.js');
    x.api.poner('prog', 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json', Buffer.from(JSON.stringify(NM.aplicar(NM.vacio(), [{ op: 'persona', j: cod(0) }]))));
    await x.pg.click('#plegar-nombres > summary');
    await x.pg.fill('#persona-buscar', '9001'); await x.pg.click('#persona-buscar-boton');
    await x.pg.waitForSelector('#persona-en-panel'); await quieto(x.pg);
    assert.strictEqual(await x.pg.locator('#persona-lics, #persona-rk, #persona-sin-ranking').count(), 0);
    assert.strictEqual(x.api.reqs.some((r) => /git\/blobs/.test(r.ruta)), false, 'no lee ningún Excel del ranking');
    bien('«Nombres y jugadores» busca en los datos y manda a «8. Ranking» para la licencia');
    await limpio(x);
  }

  console.log('F. Volver atrás');
  for (const ancho of [1000, 320]) {
    const x = await escenario({ datos: datosDePrueba(), ancho });
    await vista(x.pg, 'torneos');
    await x.pg.locator('#rk8-torneos button').last().click(); await x.pg.click('#rk8-t-quitar'); await guardar(x);
    await x.pg.click('#rk8-menu button[data-vista=versiones]');
    await x.pg.waitForSelector('#rk8-versiones button'); await quieto(x.pg);
    assert.strictEqual(await x.pg.locator('#rk8-versiones button').count(), 1);
    assert((await x.pg.textContent('#rk8-historial')).includes('Quitado un torneo'));
    await x.pg.click('#rk8-versiones button');
    await x.pg.waitForSelector('#rk8-recuperar');
    assert(/2º Open/.test(await x.pg.textContent('#rk8-anade')));
    await sinCortes(x.pg);
    const antes = x.api.reqs.length;
    await x.pg.click('#rk8-recuperar'); assert.deepStrictEqual(puts(x, antes), []);
    await x.pg.click('#rk8-si'); await terminado(x.pg);
    const d = datosDe(x.api);
    assert.deepStrictEqual([d.torneos.length, d.historial.map((h) => h.que)], [2, ['Recuperada una versión anterior', 'Quitado un torneo']]);
    assert.strictEqual(webDe(x).torneos.length, 2);
    bien(`${ancho} px: ver las versiones guardadas, qué cambia al recuperar una y recuperarla con dos confirmaciones`);
    await limpio(x);
  }

  console.log('Avisos de la revisión anterior');
  {
    const x = await escenario({ datos: datosDePrueba() });
    const dos = await x.pg.evaluate(() => {
      const paso = [{ txt: 'uno', fn: () => new Promise((ok) => setTimeout(ok, 50)) }];
      return Promise.all([window.Mesa.ejecutar(paso), window.Mesa.ejecutar(paso)]).then((r) => r.map((y) => (y.error ? y.error.message : 'bien')));
    });
    assert.strictEqual(dos[0], 'bien'); assert(/otra publicación en marcha/.test(dos[1]), dos[1]);
    await x.pg.route('https://api.github.com/repos/JUGUEMOSDOMINO/campeonatos-domino/contents/datos/limite/**', (r) => r.fulfill({ status: 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"API rate limit exceeded"}' }));
    const limite = await x.pg.evaluate(() => window.Mesa.leer('web', 'datos/limite/actual.json').then(() => 'bien', (e) => [e.estado, e.message]));
    assert(limite[0] === 429 && /Espera unos minutos/.test(limite[1]), String(limite));
    x.api.repos.web.delete('datos/indice.json');
    await x.pg.click('#rk8-publicar'); await terminado(x.pg);
    assert(/datos\/indice\.json/.test(await x.pg.textContent('#rk8-registro')));
    assert.strictEqual(webDe(x), null);
    bien('dos publicaciones a la vez no se mezclan, el límite de GitHub se dice aparte y sin índice no se publica el ranking');
    await x.ctx.close();
  }
  {
    // Un jugador sin puntos cuyo apellido está en el identificador: tampoco se publica
    const datos = datosDePrueba();
    datos.jugadores.push({ fila: 3 + N, codigo: cod(N), nombre: 'Pep', apellido1: 'Prueba', apellido2: null, renuncia_ce: false, plaza_suelta: null, notas: null });
    const x = await escenario({ datos });
    assert(/lleva «prueba»/.test(await x.pg.textContent('#rk8-bloqueos')), await x.pg.textContent('#rk8-cab'));
    bien('el identificador se compara con todos los jugadores de los datos, no solo con los del ranking');
    await limpio(x);
  }

  console.log('Con el ranking en el panel, el Excel no se publica por el camino de antes');
  const subirSolo = async (x, f) => { await x.pg.setInputFiles('#archivo', f); await x.pg.waitForSelector('#ranking-en-panel, #paso-publicar:not([hidden])'); await quieto(x.pg); };
  const noSePublica = async (x, re, que) => {
    assert(await x.pg.locator('#ranking-en-panel').count() && re.test(await x.pg.textContent('#ranking-en-panel')), que + ': ' + await x.pg.textContent('#lectura'));
    assert(await x.pg.isHidden('#paso-publicar'), que + ': no hay botón de publicar');
    assert.deepStrictEqual(puts(x), [], que);
  };
  {
    const PROG_URL = 'https://api.github.com/repos/JUGUEMOSDOMINO/programas-domino';
    const responde = (status, body) => (r) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
    for (const [que, romper] of [
      ['sin acceso a programas-domino', (x) => { x.api.acceso.prog = false; }],
      ['corte', (x) => x.pg.route(PROG_URL, (r) => r.abort())],
      ['límite de GitHub', (x) => x.pg.route(PROG_URL, responde(403, '{"message":"API rate limit exceeded"}'))],
      ['404 pasajero de la carpeta del ranking', (x) => { x.api.fallar = (m, c, ruta) => (m === 'GET' && ruta === 'entregables/del_arbitro/ranking-fvd' ? 404 : null); }],
    ]) {
      const x = await escenario({ datos: datosDePrueba(), abrir: false });
      await romper(x);
      await subirSolo(x, excel(datosDePrueba()));
      await noSePublica(x, /No puedo comprobar si el ranking ya está en el panel.*No he subido nada/, que);
      await x.ctx.close();
    }
    bien('si no se puede saber si hay datos en el panel (sin acceso, corte, límite o un 404), se para y se dice');
    const x = await escenario({ datos: datosDePrueba(), abrir: false });
    const sinId = datosDePrueba(); sinId.ajustes.web_id = 'sin identificador';
    await subirSolo(x, excel(sinId, M.calcular(datosDePrueba()).doc));
    await noSePublica(x, /este Excel no se entiende.*identificador.*No he publicado ni guardado nada/, 'Excel sin identificador');
    const vieja = datosDePrueba(); vieja.temporada = '2025-26'; vieja.ajustes.web_id = 'ranking-viejo';
    await subirSolo(x, excel(vieja));
    await noSePublica(x, /2025-26.*No lo publico/, 'temporada anterior con otro identificador');
    const nueva = datosDePrueba(); nueva.temporada = '2027-28'; nueva.ajustes.web_id = 'ranking-nuevo';
    await subirSolo(x, excel(nueva));
    await x.pg.waitForSelector('#rk8-pasar-boton'); await quieto(x.pg);
    await noSePublica(x, /8\. Ranking/, 'temporada nueva con otro identificador');
    bien('un Excel que no se entiende o de otra temporada no se publica: la nueva se ofrece para pasarla al panel');
    await limpio(x);
  }
  {
    // Otra mesa pasa el ranking al panel mientras aquí se revisa el Excel
    const x = await escenario({ abrir: false });
    await subirSolo(x, excel(datosDePrueba()));
    await x.pg.click('input[name=destino][value=web]'); await quieto(x.pg);
    x.api.poner('prog', DATOS, Buffer.from(JSON.stringify(datosDePrueba())));
    await x.pg.click('#publicar'); await x.pg.waitForSelector('#resultado:not([hidden]), #reintento:not([hidden])'); await quieto(x.pg);
    assert(/se lleva desde el panel.*No he publicado nada/.test(await x.pg.textContent('#registro')), await x.pg.textContent('#registro'));
    assert.deepStrictEqual(puts(x), []);
    bien('se vuelve a mirar al publicar: si entretanto se pasó al panel, no se publica');
    await x.ctx.close();
  }
  {
    // Archivo a archivo, un 404 pasajero del índice no deja un índice solo con el ranking
    const x = await escenario({ datos: datosDePrueba() });
    x.api.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-11-01T00:00:00Z', torneos: [{ id: 'otro', nombre: 'Otro', tipo: 'sp', estado: 'terminado', fecha: '2026-10-01' }] }));
    let escrito = false, fallado = false;
    x.api.fallar = (m, c, ruta) => { if (m === 'PUT' && ruta === WEB) escrito = true; if (m === 'GET' && c === 'web' && ruta === 'datos/indice.json' && escrito && !fallado) { fallado = true; return 404; } return null; };
    await x.pg.click('#rk8-publicar'); await terminado(x.pg);
    const ids = () => x.api.json('web', 'datos/indice.json').torneos.map((t) => t.id).sort();
    assert(fallado, 'no se ha llegado a publicar archivo a archivo');
    assert.deepStrictEqual(ids(), ['otro']);
    assert(/No puedo leer datos\/indice\.json/.test(await x.pg.textContent('#rk8-registro')), await x.pg.textContent('#rk8-registro'));
    await x.pg.click('#rk8-reintento button'); await x.pg.waitForFunction(() => document.querySelector('#rk8-reintento').hidden); await quieto(x.pg);
    assert.deepStrictEqual(ids(), ['otro', 'ranking-de-prueba']);
    bien('si el índice no se puede leer al apuntar el ranking, no se escribe un índice a medias');
    await x.ctx.close();
  }
  {
    // «Versiones anteriores» solo abre el historial del archivo de datos: ni otra ruta, ni otro repositorio, ni otro método
    const x = await escenario({ datos: datosDePrueba() });
    const r = await x.pg.evaluate(async (ruta) => {
      const dice = (p) => p.then(() => 'sí', (e) => (/Ruta no permitida|Operación no permitida/.test(e.message) ? 'no' : e.message));
      const q = (r) => `/commits?path=${r}&sha=main&per_page=10`, M = window.Mesa;
      return Promise.all([M.llamar('prog', q(ruta)), M.llamar('prog', q('entregables/DESCARGAS.md')), M.llamar('prog', q(ruta.replace('datos_ranking_2026-27', 'nombres_jugadores'))),
        M.llamar('prog', q(ruta) + '&page=2'), M.llamar('web', q(ruta)), M.llamar('borr', q(ruta)), M.llamar('prog', q(ruta), { method: 'POST', body: '{}' }), M.llamar('prog', q(ruta), { method: 'DELETE' })].map(dice));
    }, DATOS);
    assert.deepStrictEqual(r, ['sí', 'no', 'no', 'no', 'no', 'no', 'no', 'no']);
    bien('el historial solo se pide del archivo de datos del ranking, de programas-domino y leyendo');
    await x.ctx.close();
  }

  console.log(`\n${hechos} comprobaciones bien`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
