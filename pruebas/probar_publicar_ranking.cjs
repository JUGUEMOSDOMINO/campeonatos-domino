// Apartado «Ranking» del panel (publicar.html): publicar un campeonato terminado lo suma también al ranking. API de GitHub simulada; datos INVENTADOS
// (licencias y nombres inventados; nombre y apellidos con la misma inicial).
// El ranking que se publica tiene que pasar la comprobación de assets/ranking.js, que pide licencias «46/ 0000»: aquí van de 9001 en adelante.
// Uso: node pruebas/probar_publicar_ranking.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const base = process.argv[2] || 'http://localhost:8765';

const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const persona = (i) => { const c = L[i % 26], s = i >= 26 ? 'o' : ''; return { nombre: `${c}da${s}`, apellido1: `${c}rco${s}`, apellido2: `${c}lto${s}` }; };
const cod = (i) => 'J' + String(i + 1).padStart(4, '0');
const DATOS = 'entregables/del_arbitro/ranking-fvd/datos_ranking_2026-27.json';
const datosRanking = () => ({ formato: 'ranking-fvd-datos', version: 1, temporada: '2026-27', cerrada: false, plazas_manual: { sp: [], open: [] },
  ajustes: { antes_alta: true, n_mejores: 7, plazas_ce: 6, web_id: 'ranking-de-prueba', normativa_url: null, contacto: 'Mesa inventada' },
  jugadores: Array.from({ length: 44 }, (_, i) => ({ codigo: cod(i), ...persona(i), renuncia_ce: false, plaza_suelta: null, notas: null })),
  licencias: Array.from({ length: 44 }, (_, i) => ({ licencia: 9001 + i, codigo: cod(i), asociacion: 'Asociación de ejemplo', desde: 2026, hasta: null, alta: null })), torneos: [] });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-'));
// Un campeonato terminado de 20 parejas (jugadores 0-1, 2-3…), clasificadas en ese orden. `tipo` y `ret` ({ pareja: desde }) para los casos.
function excel(nombre, { tipo = 'parejas', ret = {} } = {}) {
  const P = 20, id = nombre.toLowerCase().replace(/ /g, '-') + '-2026-11-14', solo = tipo === 'individual';
  const plantilla = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos/sp-ejemplo/actual.json'), 'utf8'));
  const participantes = Array.from({ length: P }, (_, k) => {
    const js = solo ? [k] : [2 * k, 2 * k + 1], p = { id: k + 1, zona: null, grupo: 'A', ret: ret[k + 1] != null, ret_desde: ret[k + 1] != null ? ret[k + 1] : null };
    for (const q of [1, 2]) { const x = js[q - 1] === undefined ? null : persona(js[q - 1]); p[`j${q}_nombre`] = x && x.nombre; p[`j${q}_apellido1`] = x && x.apellido1; }
    p.corto = js.map((i) => persona(i).nombre + ' ' + persona(i).apellido1).join(' - ');
    return p;
  });
  const j = { version: '1.0', torneo: { ...plantilla.torneo, id, nombre, tipo, temporada: '2026-2027', fecha: '2026-11-14', estado: 'terminado', n_jornadas: 7, n_participantes: P, hay_b: false, jornada_b: null, n_b: null },
    jornada: { ...plantilla.jornada, numero: 7, completa: true, mesas_pendientes: 0 }, participantes, sustituciones: [],
    clasificacion: participantes.map((p) => ({ grupo: 'A', puesto: p.id, id: p.id, jug: 7, gan: p.id <= 10 ? 5 : 2, pg: null, pp: null, dp: null, tf: 2000 - p.id, tc: 1500, dt: 500 - p.id, pendiente: false, desempate: null })),
    emparejamientos: Array.from({ length: solo ? P / 4 : P / 2 }, (_, m) => ({ grupo: 'A', mesa: m + 1, mesa_grupo: m + 1, izq: solo ? [m + 1, m + 6] : [m + 1], dcha: solo ? [m + 11, m + 16] : [m + 11], estado: 'jugada', ausentes: [], p_izq: tipo === 'sp' ? 2 : 1, p_dcha: 0, t_izq: 300, t_dcha: 200 })) };
  const fj = path.join(tmp, id + '.json'), f = path.join(tmp, id + '.xlsx');
  fs.writeFileSync(fj, JSON.stringify(j));
  const lics = participantes.map((p) => `ws['BF${3 + p.id}']=${9001 + (solo ? p.id - 1 : 2 * p.id - 2)}\\n` + (solo ? '' : `ws['BG${3 + p.id}']=${9001 + 2 * p.id - 1}\\n`)).join('');
  execFileSync('python3', ['-c', `
import sys
sys.argv=['x',r'${fj}',r'${f}']
src=open(r'${path.join(__dirname, 'hacer_xlsx.py')}',encoding='utf-8').read().replace("wb.save(sys.argv[2])","ws['A1']='1.2'\\nws['BF3']='j1_licencia'\\nws['BG3']='j2_licencia'\\n${lics}wb.save(sys.argv[2])")
exec(src)`]);
  return { f, id, nombre };
}

// La Hoja de resumen de un organizador con 20 parejas, sin licencias (a cada uno se le busca por su nombre), una retirada y una sustitución con su caso escrito.
function hoja() {
  const f = path.join(tmp, 'hoja.xlsx'), quien = (i) => `${persona(i).nombre} ${persona(i).apellido1}`;
  const grupo = Array.from({ length: 20 }, (_, k) => [k + 1, k + 1, `${quien(2 * k)} - ${quien(2 * k + 1)}`, 'AAA', k < 10 ? 5 : 2, 2000 - k, 1500, 500 - k, 'NO', 'NO', ...(k === 19 ? [4, 10] : [])]);
  execFileSync('python3', ['-c', `
import json, sys
sys.path.insert(0, r'${__dirname}')
sys.dont_write_bytecode = True
import hacer_xlsx_organizador as h
h.GRUPO_A = json.loads(r'''${JSON.stringify(grupo)}''')
h.SUSTITUCIONES = [['A', 2, '${quien(42)}', 'NO', 1, 3, 10]]
h.construir(r'${f}', sin_b=True)`]);
  return f;
}
const vacio = () => JSON.stringify({ version: '1.0', publicado: '2026-11-01T00:00:00Z', torneos: [] });

(async () => {
  const b = await chromium.launch();
  let hechos = 0; const bien = (t) => { hechos++; console.log('  ok  ' + t); };
  async function escenario({ datos = datosRanking(), ancho = 1000, api: previa } = {}) {
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    const api = await instalar(ctx, {});
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    if (previa) for (const clave of ['web', 'borr', 'prog']) api.repos[clave] = previa.repos[clave];
    else {
      api.ponerCifrado('datos/indice.json', vacio());
      if (datos) api.poner('prog', DATOS, typeof datos === 'string' ? datos : JSON.stringify(datos));
    }
    await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    const pg = await ctx.newPage(); const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push(m.text()));
    await pg.goto(base + '/publicar.html');
    await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' });
    await quieto(pg);
    return { ctx, pg, api, errores };
  }
  const quieto = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });
  async function elegir(pg, excelDe) {
    await pg.setInputFiles('#archivo', excelDe.f);
    await pg.waitForSelector('.tabla-caja'); await quieto(pg);
    await pg.click('input[name=destino][value=web]');
    await pg.waitForFunction(() => /en la web/.test(document.querySelector('#publicar').textContent)); await quieto(pg);
  }
  const publicar = async (pg) => { await pg.click('#publicar'); await pg.waitForSelector('#resultado:not([hidden]), #reintento:not([hidden])', { timeout: 60000 }); await quieto(pg); };
  const datosDe = (api) => JSON.parse(api.repos.prog.get(DATOS).texto.toString('utf8'));
  const rankingWeb = (api) => api.json('web', 'datos/ranking-de-prueba/actual.json');
  const enIndice = (api) => api.json('web', 'datos/indice.json').torneos.map((t) => t.id).sort();
  const sinCortes = async (pg, sel) => assert.strictEqual(await pg.evaluate((s) => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll(s + ', ' + s + ' *')].every((e) => e.tagName === 'SELECT' || e.tagName === 'INPUT' || e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline'), sel), true, 'se corta algo');
  const limpio = (x) => assert.deepStrictEqual([x.api.violaciones, x.api.enClaro, x.errores], [[], [], []]);

  const T = excel('Torneo de prueba');

  console.log('Sin archivo de datos');
  {
    const x = await escenario({ datos: null });
    await elegir(x.pg, T);
    assert.strictEqual(await x.pg.locator('#apartado-ranking').count(), 0);
    await publicar(x.pg);
    assert.strictEqual(rankingWeb(x.api), null); assert(!x.api.repos.prog.has(DATOS));
    assert.strictEqual(await x.pg.locator('#lista-web button:text("Añadir al ranking")').count(), 0);
    limpio(x); bien('no sale nada del ranking y no se escribe nada de él');
    await x.ctx.close();
  }

  console.log('Publicar y sumar al ranking');
  let publicada;
  for (const ancho of [1000, 320]) {
    const x = await escenario({ ancho });
    await elegir(x.pg, T);
    assert.strictEqual(await x.pg.isChecked('#rk-sumar-si'), true, 'en parejas puntúa de entrada');
    assert((await x.pg.textContent('#rk-como-queda')).includes('Categoría 400'));
    await x.pg.evaluate(() => document.querySelectorAll('#rk-puntos, #rk-puestos').forEach((d) => { d.open = true; }));
    await sinCortes(x.pg, '#apartado-ranking');
    const antes = x.api.reqs.length;
    await publicar(x.pg);
    assert((await x.pg.textContent('#registro')).includes('Sumado al ranking.'), await x.pg.textContent('#registro'));
    const escritos = x.api.reqs.slice(antes).filter((r) => r.metodo === 'PUT').map((r) => (/programas-domino/.test(r.ruta) ? 'prog' : 'web'));
    assert(escritos.indexOf('web') > escritos.indexOf('prog') && escritos.indexOf('prog') === 0, 'primero lo privado: ' + escritos.join());
    const d = datosDe(x.api);
    assert.deepStrictEqual(d.torneos.map((t) => [t.col, t.web_id, t.resultados.length]), [[1, T.id, 20]]);
    const r = rankingWeb(x.api);
    assert.deepStrictEqual(r.torneos.map((t) => t.col), [1]); assert(r.ranking.length === 40 && r.ranking[0].total > 0);
    assert.deepStrictEqual(enIndice(x.api), ['ranking-de-prueba', T.id].sort());
    assert(x.api.repos.prog.get('entregables/DESCARGAS.md').texto.toString('utf8').includes('datos_ranking_2026-27.json'));
    assert.strictEqual(await x.pg.locator('#lista-web button:text("Añadir al ranking")').count(), 0, 'ya está sumado');
    limpio(x); bien(`${ancho} px: «Cómo queda», primero lo privado, datos, ranking publicado e índice`);
    publicada = x.api;
    await x.ctx.close();
  }

  console.log('Sustituir');
  {
    const x = await escenario({ api: publicada });
    await elegir(x.pg, T);
    assert((await x.pg.textContent('#rk-sustituye')).includes('se sustituye'));
    await publicar(x.pg);
    assert.deepStrictEqual(datosDe(x.api).torneos.map((t) => t.col), [1]);
    limpio(x); bien('publicar otra vez el mismo torneo lo dice y no lo duplica');
    await x.ctx.close();
  }

  console.log('Corte en cada paso');
  {
    // Se cuentan las escrituras de una publicación entera y se hace fallar cada una, una vez.
    let total;
    {
      const x = await escenario(); await elegir(x.pg, T);
      let n = 0; x.api.fallar = (m) => { if (m === 'PUT') n++; return null; };
      await publicar(x.pg); total = n; await x.ctx.close();
    }
    for (let k = 1; k <= total; k++) {
      const x = await escenario(); await elegir(x.pg, T);
      let n = 0; x.api.fallar = (m) => (m === 'PUT' && ++n === k ? 500 : null);
      await publicar(x.pg);
      for (let v = 0; v < 2 && await x.pg.locator('#reintento button').count(); v++) {
        assert((await x.pg.textContent('#registro')).includes('Falta: '));
        await x.pg.click('#reintento button');
        await x.pg.waitForFunction(() => document.querySelector('#reintento').hidden, null, { timeout: 60000 }); await quieto(x.pg);
      }
      assert.deepStrictEqual(datosDe(x.api).torneos.map((t) => [t.col, t.web_id]), [[1, T.id]], 'paso ' + k);
      assert.deepStrictEqual(rankingWeb(x.api).torneos.map((t) => t.col), [1], 'paso ' + k);
      assert.deepStrictEqual(enIndice(x.api), ['ranking-de-prueba', T.id].sort(), 'paso ' + k);
      limpio(x);
      await x.ctx.close();
    }
    bien(`corte en cada una de las ${total} escrituras: «Reintentar» termina sin duplicar`);
  }

  console.log('Dos mesas a la vez');
  {
    const x = await escenario(); await elegir(x.pg, T);
    // Otra mesa suma su torneo después de la revisión y antes de pulsar «Publicar».
    const otro = datosRanking();
    otro.torneos = [{ col: 1, web_id: 'otro-torneo-2026-10-10', nombre: 'Otro torneo', fecha: '2026-10-10', fecha_licencias: '2026-10-10', tipo: 'asociacion', categoria_forzada: null, partidas: 7,
      resultados: Array.from({ length: 20 }, (_, k) => ({ grupo: 'A', puesto: k + 1, lic1: 9001 + 2 * k, lic2: 9002 + 2 * k })) }];
    const R = require('../assets/ranking-panel.js');
    const filas = Array.from({ length: 20 }, (_, k) => ['A', k + 1, 9001 + 2 * k, 'x', 9002 + 2 * k, 'y', null, null, null, null, null, null]);
    const conOtro = R.meter(datosRanking(), { web_id: 'otro-torneo-2026-10-10', nombre: 'Otro torneo', fecha: '2026-10-10', tipo: 'asociacion', categoria_forzada: null, partidas: 7, filas }).datos;
    x.api.poner('prog', DATOS, JSON.stringify(conOtro));
    await publicar(x.pg);
    assert.deepStrictEqual(datosDe(x.api).torneos.map((t) => t.web_id), ['otro-torneo-2026-10-10', T.id]);
    assert.deepStrictEqual(rankingWeb(x.api).torneos.map((t) => t.col), [1, 2]);
    limpio(x); bien('lo que sumó la otra mesa no se pierde, ni en los datos ni en el ranking publicado');
    await x.ctx.close();
  }

  {
    // Otra mesa cambia los datos después de la revisión y el torneo pasa a tener algo en rojo: no se guarda
    const x = await escenario(); await elegir(x.pg, T);
    const otros = datosRanking(); otros.licencias[0].hasta = 2025;
    x.api.poner('prog', DATOS, JSON.stringify(otros));
    await publicar(x.pg);
    assert(/No lo guardo en el ranking/.test(await x.pg.textContent('#registro')), await x.pg.textContent('#registro'));
    assert.deepStrictEqual(datosDe(x.api).torneos, []);
    assert.strictEqual(rankingWeb(x.api), null);
    limpio(x); bien('si al guardar el torneo tiene algo en rojo por lo que cambió otra mesa, no se guarda');
    await x.ctx.close();
  }

  {
    // El torneo está apartado («No puntúa»): publicar otra vez el campeonato no lo vuelve a sumar si no se pide
    const x = await escenario(); await elegir(x.pg, T); await publicar(x.pg);
    const C = require('../assets/ranking-cambios.js');
    x.api.poner('prog', DATOS, JSON.stringify(C.apartar(datosDe(x.api), 1, '2027-01-01')));
    await x.pg.reload(); await x.pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await quieto(x.pg);
    await elegir(x.pg, T);
    assert.strictEqual(await x.pg.isChecked('#rk-sumar-no'), true);
    assert(/está apartado/.test(await x.pg.textContent('#apartado-ranking')), await x.pg.textContent('#apartado-ranking'));
    await publicar(x.pg);
    assert.deepStrictEqual([datosDe(x.api).torneos.length, datosDe(x.api).apartados.length], [0, 1]);
    limpio(x); bien('un torneo apartado no se vuelve a sumar solo al publicar otra vez, y se dice');
    await x.ctx.close();
  }

  {
    // Otra mesa marca «No puntúa» entre la revisión y el guardado: no se vuelve a sumar sin decirlo
    const x = await escenario(); await elegir(x.pg, T); await publicar(x.pg);
    await x.pg.reload(); await x.pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await quieto(x.pg);
    await elegir(x.pg, T);
    assert.strictEqual(await x.pg.isChecked('#rk-sumar-si'), true);
    const C = require('../assets/ranking-cambios.js');
    x.api.poner('prog', DATOS, JSON.stringify(C.apartar(datosDe(x.api), 1, '2027-01-01')));
    await publicar(x.pg);
    assert(/No puntúa.*No lo guardo en el ranking/.test(await x.pg.textContent('#registro')), await x.pg.textContent('#registro'));
    assert.deepStrictEqual([datosDe(x.api).torneos.length, datosDe(x.api).apartados.length], [0, 1]);
    limpio(x); bien('si otra mesa aparta el torneo a la vez, no se vuelve a sumar sin decirlo');
    await x.ctx.close();
  }

  console.log('Ahora no, y añadirlo después');
  {
    const x = await escenario({ ancho: 320 }); await elegir(x.pg, T);
    await x.pg.check('#rk-sumar-no'); await quieto(x.pg);
    assert.strictEqual(await x.pg.locator('#rk-como-queda').count(), 0);
    const antes = x.api.repos.prog.get(DATOS).texto.toString('utf8');
    await publicar(x.pg);
    assert.strictEqual(x.api.repos.prog.get(DATOS).texto.toString('utf8'), antes); assert.strictEqual(rankingWeb(x.api), null);
    assert.deepStrictEqual(enIndice(x.api), [T.id]);
    const li = `#lista-web li.torneo[data-id="${T.id}"]`;
    await x.pg.evaluate(() => { document.querySelector('#plegable-web').open = true; });
    await x.pg.click(`${li} button:text("Añadir al ranking")`);
    await x.pg.waitForSelector(`${li} #rk-como-queda`); await quieto(x.pg);
    await sinCortes(x.pg, '#lista-web .aviso-accion');
    await x.pg.click(`${li} button:text("Sumar al ranking")`);
    await x.pg.waitForSelector('#registro-mesa:has-text("Sumado al ranking")', { timeout: 60000 }); await quieto(x.pg);
    assert.deepStrictEqual(datosDe(x.api).torneos.map((t) => t.web_id), [T.id]);
    assert.deepStrictEqual(rankingWeb(x.api).torneos.map((t) => t.col), [1]);
    await x.pg.waitForSelector(`${li} button:text("Volver a pasar al ranking")`, { state: 'attached' });
    limpio(x); bien('«Ahora no» no toca el ranking; «Añadir al ranking» lo suma después desde la lista');
    await x.ctx.close();
  }

  console.log('Datos dañados');
  {
    const x = await escenario({ datos: '{"formato":"ranking-fvd-datos","version":1' }); await elegir(x.pg, T);
    assert((await x.pg.textContent('#apartado-ranking')).includes('el ranking no se toca'));
    await publicar(x.pg);
    assert.strictEqual(x.api.repos.prog.get(DATOS).texto.toString('utf8'), '{"formato":"ranking-fvd-datos","version":1');
    assert.strictEqual(rankingWeb(x.api), null); assert.deepStrictEqual(enIndice(x.api), [T.id]);
    limpio(x); bien('archivo de datos dañado: se avisa, se publica el campeonato y no se escribe nada del ranking');
    await x.ctx.close();
  }

  console.log('Hoja de resumen de un organizador');
  {
    const x = await escenario({ ancho: 320 });
    await x.pg.setInputFiles('#archivo', hoja());
    await x.pg.waitForSelector('input[name=destino][value=web]'); await quieto(x.pg);
    await x.pg.click('input[name=destino][value=web]');
    await x.pg.waitForFunction(() => /en la web/.test(document.querySelector('#publicar').textContent)); await quieto(x.pg);
    assert((await x.pg.textContent('#pub-nota')).includes('quién es cada jugador'));
    await x.pg.click('#apartado-ranking button:text("Confirmar las 40 propuestas")');
    await x.pg.waitForSelector('#rk-como-queda');
    assert.strictEqual(await x.pg.locator('#bloque-excel, #copiar-bloque, #bloque-ranking').count(), 0, 'con el ranking en el panel no hay nada que copiar al Excel');
    await sinCortes(x.pg, '#apartado-ranking');
    assert.strictEqual(await x.pg.isDisabled('#publicar'), false, await x.pg.textContent('#pub-nota'));
    await publicar(x.pg);
    assert((await x.pg.textContent('#registro')).includes('Sumado al ranking.'), await x.pg.textContent('#registro'));
    const t = datosDe(x.api).torneos[0];
    assert.strictEqual(t.resultados.length, 20);
    assert.deepStrictEqual([t.resultados[0].lic1, t.resultados[0].lic2], [9001, 9002]);
    assert.deepStrictEqual(t.resultados.filter((r) => r.caso != null).map((r) => [r.puesto, String(r.caso)]), [[2, '10'], [20, '10']]);
    assert.deepStrictEqual(rankingWeb(x.api).torneos.map((y) => y.col), [1]);
    limpio(x); bien('Hoja de resumen: se suma con las mismas preguntas, sin bloque para copiar');
    await x.ctx.close();
  }

  console.log('Lo que hay que contestar');
  {
    const x = await escenario(); await elegir(x.pg, excel('Individual de prueba', { tipo: 'individual' }));
    assert.strictEqual(await x.pg.locator('#apartado-ranking').count(), 0);
    assert.strictEqual(await x.pg.isDisabled('#publicar'), false);
    await publicar(x.pg);
    assert.deepStrictEqual(datosDe(x.api).torneos, []);
    assert.strictEqual(await x.pg.locator('#lista-web button:text("Añadir al ranking")').count(), 0);
    limpio(x); bien('individual: no puntúa y el panel ya no lo pregunta ni ofrece sumarlo');
    await x.ctx.close();
  }
  {
    const x = await escenario({ ancho: 320 }); await elegir(x.pg, excel('Torneo con retirada', { ret: { 2: 4 } }));
    assert.strictEqual(await x.pg.isDisabled('#publicar'), true);
    assert((await x.pg.textContent('#pub-nota')).includes('retiradas'));
    await sinCortes(x.pg, '#apartado-ranking');
    await x.pg.selectOption('#rk-caso-1', '9'); await quieto(x.pg);
    assert.strictEqual(await x.pg.isDisabled('#publicar'), false);
    await publicar(x.pg);
    assert.deepStrictEqual(datosDe(x.api).torneos[0].resultados.filter((r) => r.caso != null).map((r) => [r.puesto, String(r.caso), r.retirada]), [[2, '9', 4]]);
    limpio(x); bien('retirada: se pregunta el caso y se guarda el elegido');
    await x.ctx.close();
  }

  // Lo que impediría publicar el ranking se dice antes de guardar nada en programas-domino.
  for (const [caso, frase, preparar] of [
    ['el identificador del ranking lleva el nombre de un jugador', /lleva «arco», que es el nombre o el apellido de un jugador/, (d) => { d.ajustes.web_id = 'ranking-arco'; }],
    ['el identificador del ranking es el del campeonato', /ya lo usa un campeonato/, (d) => { d.ajustes.web_id = T.id; }],
    ['los datos ya traían un error', /error(es)? \(✖\)/, (d) => { d.torneos.push({ col: 1, web_id: 'anterior-2026-10-10', nombre: 'Anterior', fecha: '2026-10-10', tipo: 'asociacion', categoria_forzada: null, partidas: 7, filas: 0,
      resultados: [0, 1, 2].map((k) => ({ fila: k + 1, grupo: 'A', puesto: k + 1, lic1: 9001 + 2 * k, ap1: null, lic2: 9002 + 2 * k, ap2: null, retirada: null, sustituye_a: null, caso: null, lic_sust: null, partidas_sust: null })) }); }],
  ]) {
    const datos = datosRanking(); preparar(datos);
    const x = await escenario({ datos, ancho: 320 });
    await elegir(x.pg, T);
    const texto = await x.pg.textContent('#apartado-ranking');
    assert(frase.test(texto), caso + ': ' + texto);
    assert.strictEqual(await x.pg.isDisabled('#publicar'), true, caso);
    await sinCortes(x.pg, '#apartado-ranking');
    const antes = JSON.stringify(datos);
    await x.pg.check('#rk-sumar-no'); await quieto(x.pg);
    await publicar(x.pg);
    assert.deepStrictEqual(datosDe(x.api), JSON.parse(antes), caso);
    assert.deepStrictEqual(enIndice(x.api), [T.id], caso);
    limpio(x); bien(caso + ': se dice antes, no se guarda nada y el campeonato se puede publicar sin ranking');
    await x.ctx.close();
  }

  await b.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${hechos} comprobaciones bien`);
})().catch((e) => { console.error(e); process.exit(1); });
