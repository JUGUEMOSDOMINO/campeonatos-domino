// Prueba, en un navegador (Playwright) y con una API de GitHub simulada, de los nombres de los jugadores en la mesa de control (publicar.html): el panel recuerda lo que identifica el árbitro,
// lo propone ya marcado en la subida siguiente, deja elegir entre las formas de un nombre, deja el nombre del ranking como está en el Excel y lleva las otras formas a la ficha y pregunta al llegar una forma nueva.
// Datos inventados («Matilde Ruiz Soler» que luego se registra como «Maty Ruiz»). Con una carpeta como tercer argumento, guarda capturas a 320 px y de escritorio (no se suben al repositorio).
// Uso: node pruebas/probar_nombres_panel.cjs [url-base, por defecto http://localhost:8765] [carpeta-de-capturas]
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const XLSX = require('../assets/xlsx.mini.min.js');
const Persona = require('../assets/persona.js');
const NM = require('../assets/nombres.js');
const base = process.argv[2] || 'http://localhost:8765';
const capturas = process.argv[3] || null;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tumesa-nom-'));
if (capturas) fs.mkdirSync(capturas, { recursive: true });
const RUTA = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
const vacio = () => JSON.stringify({ version: '1.0', publicado: '2026-01-01T00:00:00Z', torneos: [] }, null, 1) + '\n';

// El Excel del ranking inventado: hojas Jugadores y Licencias (y, si se quiere, un torneo ya cargado en Torneos y Resultados).
const JUG = [['J0001', 'Matilde', 'Ruiz', 'Soler', '921'], ['J0002', 'Pau', 'Vidal', 'Soler', '922'], ['J0003', 'Lola', 'Mora', 'Pons', '923'], ['J0004', 'Eloy', 'Sanz', 'Roca', '924']];
const LIC = [[921, 'J0001', 2020, null], [922, 'J0002', 2020, null], [923, 'J0003', 2020, null], [924, 'J0004', 2020, null]];
const hojasIx = () => ({ Jugadores: XLSX.utils.aoa_to_sheet([[], ['Código', 'Nombre', '1er apellido', '2º apellido', 'Licencia vigente'], ...JUG]),
  Licencias: XLSX.utils.aoa_to_sheet([[], ['Licencia', 'Código de jugador', 'Asociación', 'Año desde', 'Año hasta'], ...LIC.map((l) => [l[0], l[1], 'Asociación de ejemplo', l[2], l[3]])]) });
const rankingConTorneo = () => XLSX.write({ SheetNames: ['Jugadores', 'Licencias', 'Torneos', 'Resultados'], Sheets: { ...hojasIx(),
  Torneos: XLSX.utils.aoa_to_sheet([[], [], [1, '1º Torneo de ejemplo', '10/10/2026']]),
  Resultados: XLSX.utils.aoa_to_sheet([[], [], [], [], [], ['A', 1, 921, 'Matilde Ruiz', 922, 'Pau Vidal']]) } }, { type: 'buffer', bookType: 'xlsx' });
const rankingSoloLista = () => XLSX.write({ SheetNames: ['Jugadores', 'Licencias'], Sheets: hojasIx() }, { type: 'buffer', bookType: 'xlsx' });
// Un Excel de ranking con hoja WEB (la de ranking-ejemplo, con las primeras filas cambiadas a jugadores de la lista) más las hojas Jugadores y Licencias.
const hojasTorneos = (ts) => {                                   // ts: [{ nombre, fecha, filas: [[grupo, puesto, lic1, jug1, lic2, jug2]] }]; el bloque del torneo k empieza en la fila 6 + 203·(k − 1)
  const T = [[], []], R = [[], [], [], [], []];
  ts.forEach((t, k) => { T.push([k + 1, t.nombre, t.fecha]); while (R.length < 5 + 203 * k) R.push([]); R.push(...t.filas); });
  return { Torneos: XLSX.utils.aoa_to_sheet(T), Resultados: XLSX.utils.aoa_to_sheet(R) };
};
function excelRanking(filas, torneos) {
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-ejemplo', 'actual.json'), 'utf8'));
  filas.forEach(([nombre, ap, lic], i) => Object.assign(j.ranking[i], { nombre, apellido1: ap, licencia: lic, licencia_ant: null }));
  const js = path.join(tmp, 'rk.json'), x0 = path.join(tmp, 'rk0.xlsx'), x1 = path.join(tmp, 'ranking-nombres.xlsx');
  fs.writeFileSync(js, JSON.stringify(j));
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), js, x0]);
  const wb = XLSX.read(fs.readFileSync(x0), { type: 'buffer' });
  Object.assign(wb.Sheets, hojasIx(), torneos ? hojasTorneos(torneos) : {});
  fs.writeFileSync(x1, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return x1;
}
const pdf = (titulo, fecha, filasA, nombre) => {
  const e = { titulo, fecha, partidas: 7, filas_por_pagina: 6, grupos: { A: filasA } }, jf = path.join(tmp, nombre + '.json'), f = path.join(tmp, nombre + '.pdf');
  fs.writeFileSync(jf, JSON.stringify(e)); execFileSync('python3', ['-I', path.join(__dirname, 'hacer_pdf.py'), jf, f]); return f;
};
const filasPdf = (a, b, c) => [[1, 5, a, 6, 1, 1500, 2100, 600], [2, 3, b, 5, 2, -2100, 1994, 4094], [3, 7, c, 4, 3, 12, 1200, 1188], [4, 9, 'XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100]];
// Excel del árbitro con una jugadora más (Nuria Pons Gil) que la copia antigua de entregables/ranking/
const rankingConNuria = () => { const hs = hojasIx(); const J = [[], ['Código', 'Nombre', '1er apellido', '2º apellido', 'Licencia vigente'], ...JUG, ['J0005', 'Nuria', 'Pons', 'Gil', '925']];
  const L = [[], ['Licencia', 'Código de jugador', 'Asociación', 'Año desde', 'Año hasta'], ...LIC.map((l) => [l[0], l[1], 'Asociación de ejemplo', l[2], l[3]]), [925, 'J0005', 'Asociación de ejemplo', 2020, null]];
  return XLSX.write({ SheetNames: ['Jugadores', 'Licencias'], Sheets: { Jugadores: XLSX.utils.aoa_to_sheet(J), Licencias: XLSX.utils.aoa_to_sheet(L) } }, { type: 'buffer', bookType: 'xlsx' }); };
const web2 = (api) => api.puts.filter((x) => x.clave === 'web' || x.clave === 'borr');
const DESCARGAS = '# Descargas\n\n## Ranking FVD\n\n| Archivo | Qué es | Fecha |\n|---|---|---|\n| `del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx` | Excel del ranking. | 2026-11-28 |\n';

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  const contextos = [];
  async function escenario({ semilla }) {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    const api = await instalar(ctx, {});
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    api.ponerCifrado('datos/indice.json', vacio());
    semilla(api);
    await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    const pg = await ctx.newPage();
    const errores = []; pg.on('pageerror', (e) => { errores.push(e.message); if (process.env.DEP) console.log('PAGEERROR', e.message); });
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push('consola: ' + m.text()));
    await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    contextos.push(ctx);
    return { ctx, pg, api, errores };
  }
  const sinEspera = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });
  const abrir = async (pg) => { await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await sinEspera(pg); };
  const subir = async (pg, f) => { await pg.setInputFiles('#archivo', f); await pg.waitForSelector('#formato-seguir:not([disabled])', { timeout: 60000 }); await pg.click('#formato-seguir'); await pg.waitForSelector('#revision .resumen', { timeout: 60000 }); await sinEspera(pg); };
  const publicar = async (pg) => { await pg.click('#publicar'); try { await pg.waitForSelector('#registro:has-text("Guardado como borrador"), #registro:has-text("Publicado")', { timeout: 20000 }); } catch (e) { console.log('REGISTRO:', await pg.textContent('#registro'), '| NOTA:', await pg.textContent('#pub-nota'), '| DISABLED:', await pg.isDisabled('#publicar'), '| BOTON:', await pg.textContent('#publicar'), '| VALS:', await pg.$$eval('#revision .vals li', (l) => l.map((x) => x.textContent))); throw e; } await sinEspera(pg); };
  const plan = (pg) => pg.textContent('#nombres-plan-texto');
  const archivoNombres = (api) => NM.leer(api.repos.prog.get(RUTA).texto.toString()).datos;
  const captura = async (pg, nombre, selector) => {
    if (!capturas) return;
    for (const [tam, w] of [['320', 320], ['escritorio', 1100]]) {
      await pg.setViewportSize({ width: w, height: 900 });
      const el = await pg.$(selector); if (!el) continue;
      await el.scrollIntoViewIfNeeded();
      await el.screenshot({ path: path.join(capturas, `${nombre}-${tam}.png`) });
    }
    await pg.setViewportSize({ width: 1000, height: 900 });
  };
  const decidirPend = async (pg, clave, cod) => { await pg.selectOption(`.pend[data-clave="${clave}"] select`, cod); };

  const { pg, api, errores } = await escenario({ semilla: (a) => {
    a.poner('prog', 'entregables/DESCARGAS.md', DESCARGAS);
    a.poner('prog', 'entregables/ranking/Ranking_FVD_2026-27.xlsx', rankingSoloLista());                       // la lista que usa el panel para buscar a la gente
    a.poner('prog', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx', rankingConTorneo());          // el del árbitro: un torneo ya cargado, para el primer relleno
  } });
  await abrir(pg);
  const web = () => api.puts.filter((x) => x.clave === 'web' || x.clave === 'borr');

  /* ---- Subida 1: el archivo de nombres no existe ---- */
  console.log('Primera subida: el archivo no existe');
  await subir(pg, pdf('Torneo B de Ejemplo', '28/11/2026', filasPdf('Maty Ruiz - Pau Vidal Soler', 'Lola Mora Pons - Pepe Gil', 'Eloy Sanz - Rosa Gil'), 'b'));
  let t = await pg.textContent('#revision');
  assert(/Faltan por identificar 3 jugadores/.test(t), t.slice(0, 600));
  assert.strictEqual(await pg.locator('.pend .recordada').count(), 0, 'sin nada recordado, nada que proponer');
  assert(/Se crea el archivo de nombres con 2 jugadores y 2 nombres, leídos de los torneos que ya estaban en el Excel del ranking/.test(await plan(pg)), await plan(pg));
  bien('si el archivo no existe, el plan dice que se crea a partir de los torneos ya cargados en el Excel del ranking del árbitro (2 jugadores, 2 nombres), y no propone nada');
  await decidirPend(pg, 'A:5:1', 'J0001');
  await pg.click('.pend[data-clave="A:3:2"] button:has-text("No federado")');
  await pg.click('.pend[data-clave="A:7:2"] button:has-text("No federado")');
  assert.strictEqual(await pg.locator('.pend').count(), 0);
  assert(/Se guardan 6 nombres nuevos/.test(await plan(pg)), await plan(pg));
  assert.deepStrictEqual(await pg.$$eval('.nom-tarjeta', (l) => l.map((x) => x.dataset.cod)), ['J0001', 'J0002', 'J0004'], 'Matilde (otro nombre), Pau (sin segundo apellido en un torneo) y Eloy (con segundo apellido en el ranking); Lola sale igual en todas partes');
  const tj = pg.locator('.nom-tarjeta[data-cod="J0001"]');
  assert((await tj.textContent()).includes('Maty Ruiz · este torneo') && (await tj.textContent()).includes('Matilde Ruiz · «1º Torneo de ejemplo» (10/10/2026)'), await tj.textContent());
  assert.strictEqual(await tj.locator('input[name="nom-pag-A:5:1"]:checked').getAttribute('value'), '', 'por defecto, la forma del archivo');
  assert.strictEqual(await pg.locator('input[name^="nom-rk"], .nom-pregunta').count(), 0, 'ya no se elige el nombre del ranking');
  assert(!/último registro|En el ranking/.test(await tj.textContent()), await tj.textContent());
  bien('el plan cuenta «Se guardan 6 nombres nuevos»; la tarjeta de Matilde enseña sus dos nombres con el campeonato de cada uno y la página lleva el del archivo; no hay nada que elegir para el ranking');
  assert.deepStrictEqual([api.putsProg.length, web().length], [0, 0]);
  await publicar(pg);
  assert(/Nombres de los jugadores guardados en programas-domino/.test(await pg.textContent('#registro')));
  let d = archivoNombres(api);
  assert.deepStrictEqual(d.jugadores.J0001.formas.map((x) => [x.t, x.n, x.a, x.c, x.f, x.e || 0]), [['Matilde Ruiz', 'Matilde', 'Ruiz', '1º Torneo de ejemplo', '2026-10-10', 0], ['Maty Ruiz', 'Maty', 'Ruiz', 'Torneo B de Ejemplo', '2026-11-28', 1]]);
  assert.deepStrictEqual(d.no_federados.map((x) => [x.t, x.e]), [['Pepe Gil', 1], ['Rosa Gil', 1]]);
  assert.deepStrictEqual(api.putsProg.map((x) => x.ruta).filter((r) => /nombres|DESCARGAS/.test(r)), [RUTA, 'entregables/DESCARGAS.md', 'entregables/DESCARGAS.md']);
  const desc = api.repos.prog.get('entregables/DESCARGAS.md').texto.toString();
  assert(/## Ranking FVD\n\n\| Archivo \| Qué es \| Fecha \|\n\|---\|---\|---\|\n\| `del_arbitro\/ranking-fvd\/nombres_jugadores\.json`/.test(desc), desc);
  assert.strictEqual(api.putsProg.find((x) => x.ruta === RUTA).rama, 'main');
  assert(web().every((x) => !/nombres/i.test(x.ruta)), 'el archivo de nombres no va a la web ni a borradores');
  assert(![...api.repos.web.values(), ...api.repos.borr.values()].some((f) => /no_federados|"formas"/.test(String(f.plano || f.texto))), 'ni dentro de un JSON');
  const bor = api.json('borr', 'datos/torneo-b-de-ejemplo-2026-11-28/jornada_07.json');
  assert.strictEqual(bor.participantes.find((x) => x.id === 5).j1_nombre, 'Maty');
  bien('al confirmar se crea el archivo en programas-domino (solo allí, en main), con su línea en «Ranking FVD», y a la web llega el campeonato con la forma del archivo («Maty»)');

  /* ---- Subida 2: se propone lo recordado ---- */
  console.log('Segunda subida: lo recordado se propone');
  await subir(pg, pdf('Torneo C de Ejemplo', '05/12/2026', filasPdf('Maty Ruiz - Pau Vidal Soler', 'Lola Mora Pons - Pepe Gil', 'Eloy Sanz - Rosa Gil'), 'c'));
  const rec = pg.locator('.pend[data-clave="A:5:1"] .recordada');
  assert(/Así lo elegiste en «Torneo B de Ejemplo»: Ruiz Soler, Matilde/.test(await rec.textContent()), await rec.textContent());
  assert.strictEqual(await pg.locator('.pend[data-clave="A:5:1"] select').inputValue(), 'J0001');
  assert(/Así lo elegiste en «Torneo B de Ejemplo»: no federado/.test(await pg.locator('.pend[data-clave="A:3:2"] .recordada').textContent()));
  assert.strictEqual(await pg.locator('#copiar-bloque').count(), 0, 'la propuesta marcada no vale hasta que el árbitro la confirma');
  assert(/Faltan por identificar 3 jugadores/.test(await pg.textContent('#revision')));
  bien('la propuesta sale ya marcada y dice dónde se eligió («Así lo elegiste en «Torneo B de Ejemplo»…»), también la de no federado; sin confirmar, el jugador sigue pendiente');
  await captura(pg, '1-propuesta-recordada', '#revision .pend[data-clave="A:5:1"]');
  await pg.click('button:has-text("Confirmar las 3 propuestas recordadas")');
  assert.strictEqual(await pg.locator('.pend').count(), 0);
  assert.strictEqual(await pg.locator('#copiar-bloque').count(), 1);
  assert(/Se anota el campeonato de 6 nombres que ya estaban/.test(await plan(pg)) && /Se da código a 2 personas/.test(await plan(pg)), await plan(pg));        // «Pepe Gil» y «Rosa Gil» sin licencia en otro campeonato: personas nuevas hasta que el árbitro conteste en la revisión
  // regla 2: elegir otra forma para la página de este campeonato
  const tj2 = pg.locator('.nom-tarjeta[data-cod="J0001"]');
  await captura(pg, '2-elegir-entre-formas', '.nom-tarjeta[data-cod="J0001"]');
  await tj2.locator('input[name="nom-pag-A:5:1"][value="f:Matilde Ruiz"]').check();
  await pg.waitForSelector('.nom-tarjeta[data-cod="J0001"] input[name="nom-pag-A:5:1"][value="f:Matilde Ruiz"]:checked');
  // el apartado 6 («Nombres y jugadores») con esta subida a medias: buscar a alguien no deshace lo que se ha elegido en la subida
  const planAntes = await plan(pg);
  assert(/cómo sale cada persona que has cambiado/.test(planAntes), planAntes);
  await pg.fill('#persona-buscar', 'lola'); await pg.click('#persona-buscar-boton');
  await pg.waitForSelector('#persona-aviso, #persona-cabecera', { timeout: 60000 }); await sinEspera(pg);
  assert.strictEqual(await pg.locator('#persona-aviso').filter({ hasText: /Abre antes la contraseña|Pega primero/ }).count(), 0, 'la prueba tiene que llegar a leer el archivo de nombres: ' + await pg.locator('#persona-aviso').allTextContents());
  assert.strictEqual(await pg.locator('#persona-lista li, #persona-cabecera').count() > 0, true, 'encuentra a Lola');
  await pg.click('#persona-lista li button, #persona-lista li a', { timeout: 3000 }).catch(() => {});
  assert(await pg.locator('.nom-tarjeta[data-cod="J0001"] input[name="nom-pag-A:5:1"][value="f:Matilde Ruiz"]').isChecked(), 'lo elegido en la subida sigue elegido');
  assert.strictEqual(await plan(pg), planAntes, 'y el plan de la subida es el mismo');
  bien('buscar a una persona en el apartado 6 con una subida a medias no pierde lo elegido en la subida (estado propio, no el de la subida)');
  // dos subidas casi a la vez: otra mesa guarda en medio, sin perder nada de lo suyo ni de lo nuestro
  let hecho = false;
  api.fallar = (m, clave, ruta) => { if (!hecho && m === 'PUT' && clave === 'prog' && ruta === RUTA) { hecho = true; api.poner('prog', RUTA, NM.aTexto(NM.aplicar(archivoNombres(api), [{ op: 'forma', cod: 'J0003', t: 'Lolita Mora', n: 'Lolita', a: 'Mora', c: 'Otra mesa', f: '2026-12-01' }]))); } return null; };
  await publicar(pg);
  assert(hecho, 'la otra mesa llegó a guardar en medio');
  d = archivoNombres(api);
  assert(d.jugadores.J0003.formas.some((x) => x.t === 'Lolita Mora') && d.jugadores.J0003.formas.some((x) => x.t === 'Lola Mora Pons'), 'no se pierde el nombre de la otra mesa ni el nuestro');
  assert.strictEqual(d.jugadores.J0001.fijado, undefined, 'ya no se fija ningún nombre');
  assert.strictEqual(d.jugadores.J0001.formas.filter((x) => x.t === 'Maty Ruiz').length, 2, 'Maty Ruiz, en dos campeonatos');
  const c2 = web().find((x) => /jornada_01/.test(x.ruta) && /torneo-c/.test(x.ruta));
  assert.strictEqual(api.json('borr', 'datos/torneo-c-de-ejemplo-2026-12-05/jornada_07.json').participantes.find((x) => x.id === 5).j1_nombre, 'Matilde', 'la página lleva la forma que se eligió');
  assert(/Alguien ha cambiado|✖/.test(await pg.textContent('#registro')) === false, await pg.textContent('#registro'));
  bien('dos subidas casi a la vez: con el sha cambiado en medio se relee, se mezcla y se reintenta; no se pierde ningún nombre; la página lleva «Matilde» (elegido)');

  /* ---- Subida 3: un archivo de nombres de antes, con nombre fijado, y una forma nueva ---- */
  console.log('Tercera subida: archivo con nombre fijado (de antes) y una forma nueva');
  { const a = archivoNombres(api); a.jugadores.J0001.fijado = { n: 'Matilde', a: 'Ruiz' }; api.poner('prog', RUTA, NM.aTexto(a)); }
  await subir(pg, pdf('Torneo D de Ejemplo', '20/12/2026', filasPdf('Mati Ruiz - Pau Vidal Soler', 'Lola Mora Pons - Pepe Gil', 'Eloy Sanz - Rosa Gil'), 'd'));
  assert(!/Así lo elegiste/.test(await pg.locator('.pend[data-clave="A:5:1"]').textContent()), 'una forma nueva no se propone');
  await decidirPend(pg, 'A:5:1', 'J0001');
  await pg.click('button:has-text("Confirmar las 2 propuestas recordadas")');
  assert.strictEqual(await pg.locator('.nom-pregunta, input[name^="nom-rk"]').count(), 0, 'ya no sale ninguna pregunta de nombre fijado');
  assert.strictEqual(await pg.locator('#nombres-aviso, #nombres-nota').filter({ hasText: /raro|no es un JSON|no tiene la forma/ }).count(), 0, 'el archivo con nombre fijado se lee sin error');
  bien('con un archivo de nombres que trae un nombre fijado, se lee sin error y no sale ninguna pregunta del ranking');
  await publicar(pg);
  d = archivoNombres(api);
  assert.deepStrictEqual(d.jugadores.J0001.fijado, { n: 'Matilde', a: 'Ruiz' }, 'el campo viejo se conserva sin tocarlo');
  assert(d.jugadores.J0001.formas.some((x) => x.t === 'Mati Ruiz' && x.c === 'Torneo D de Ejemplo'));
  bien('la forma nueva queda anotada con su campeonato y el campo viejo se conserva');

  /* ---- Ranking: el nombre es el del Excel; la ficha lleva las otras formas ---- */
  console.log('Ranking');
  const rk = excelRanking([['Maty', 'Ruiz', '46/ 0921'], ['Paulino', 'Vidal', '46/ 0922'], ['Lola', 'Mora', '46/ 0923'], ['Eloy', 'Sanz', '46/ 0924']]);
  await pg.setInputFiles('#archivo', rk);
  await pg.waitForSelector('#nombres-ranking', { timeout: 60000 }); await sinEspera(pg);
  assert(/no cambia ninguno\. 3 jugadores llevan en su ficha otras formas de su nombre/.test(await pg.textContent('#nombres-ranking')), await pg.textContent('#nombres-ranking'));
  assert.strictEqual(await pg.locator('#nombres-cambian, .nom-pregunta, input[name^="nom-rk"]').count(), 0, 'ya no hay tabla de nombres que cambian ni preguntas');
  assert(/El archivo de nombres no cambia/.test(await plan(pg)), await plan(pg));        // los cuatro ya tienen código desde las subidas de antes
  const antes = api.putsProg.length;
  await publicar(pg);
  const rkj = (api.json('borr', 'datos/ranking-ejemplo/actual.json') || api.json('web', 'datos/ranking-ejemplo/actual.json'));
  assert.deepStrictEqual(rkj.ranking.slice(0, 4).map((f) => [f.nombre, f.apellido1, f.licencia]), [['Maty', 'Ruiz', '46/ 0921'], ['Paulino', 'Vidal', '46/ 0922'], ['Lola', 'Mora', '46/ 0923'], ['Eloy', 'Sanz', '46/ 0924']], 'publicar no cambia ningún nombre: salen como en el Excel');
  assert.strictEqual(rkj.version, '1.6', 'con códigos de persona y otras formas del nombre el ranking sale en 1.6');
  assert(rkj.ranking.slice(0, 4).every((f) => Persona.esCodigo(f.codigo)), 'cada jugador del ranking lleva su código de persona');
  console.log('DBG', JSON.stringify(rkj.ranking.slice(0, 4).map((f) => f.otros_nombres || null)));
  assert.deepStrictEqual(rkj.ranking.slice(0, 4).map((f) => f.otros_nombres || null), [[{ nombre: 'Mati Ruiz', campeonatos: ['Torneo D de Ejemplo'] }, { nombre: 'Matilde Ruiz', campeonatos: ['1º Torneo de ejemplo'] }],
    [{ nombre: 'Pau Vidal', campeonatos: ['1º Torneo de ejemplo'] }], [{ nombre: 'Lolita Mora', campeonatos: ['Otra mesa'] }], null]);   // sin «Maty Ruiz» (el del ranking) ni el nombre de la Federación («Matilde Ruiz Soler», «Pau Vidal Soler», «Lola Mora Pons»)
  assert(api.putsProg.slice(antes).every((x) => !/nombres_jugadores/.test(x.ruta)), 'sin cambios, no se toca el archivo de nombres');
  bien('el ranking sale con los nombres del Excel (publicar no cambia ninguno), unido por licencia, con las otras formas de cada jugador (contrato 1.5); el archivo de nombres no se toca si no cambia');

  assert.deepStrictEqual(await pg.evaluate(() => window.__csp), []);
  assert.deepStrictEqual(errores, []);
  assert(!api.enClaro.length, 'nada sin cifrar en la web');

  /* ---- Lista para buscar jugadores: el Excel del árbitro, y la copia antigua solo si no hay otro ---- */
  console.log('Excel del ranking que se usa para buscar jugadores');
  const filasNuria = [[1, 5, 'Nuria Pons Gil - Pau Vidal Soler', 6, 1, 1500, 2100, 600], [2, 3, 'Lola Mora Pons - Eloy Sanz', 5, 2, -2100, 1994, 4094], [3, 9, 'XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100]];
  {
    const e = await escenario({ semilla: (a) => { a.poner('prog', 'entregables/DESCARGAS.md', DESCARGAS); a.poner('prog', 'entregables/ranking/Ranking_FVD_2026-27.xlsx', rankingSoloLista());
      a.poner('prog', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx', rankingConNuria()); } });
    await abrir(e.pg);
    await subir(e.pg, pdf('Torneo E de Ejemplo', '10/01/2027', filasNuria, 'e'));
    assert.strictEqual(await e.pg.locator('.pend').count(), 0, 'Nuria solo está en el Excel del árbitro y el panel la encuentra');
    assert.strictEqual(await e.pg.locator('#copiar-bloque').count(), 1);
    assert(/del árbitro/.test(await e.pg.textContent('#fuente-ranking')), await e.pg.textContent('#fuente-ranking'));
    assert.strictEqual(await e.pg.locator('#ranking-copia-antigua').count(), 0);
    bien('con un Excel del árbitro que tiene a un jugador que no está en el de entregables/ranking/, el panel lo encuentra y no avisa de copia antigua');
    assert.deepStrictEqual(await e.pg.evaluate(() => window.__csp), []); assert.deepStrictEqual(e.errores, []);
  }
  {
    const e = await escenario({ semilla: (a) => { a.poner('prog', 'entregables/DESCARGAS.md', DESCARGAS); a.poner('prog', 'entregables/ranking/Ranking_FVD_2026-27.xlsx', rankingSoloLista()); } });
    await abrir(e.pg);
    await subir(e.pg, pdf('Torneo E de Ejemplo', '10/01/2027', filasNuria, 'e2'));
    assert(/Falta identificar a 1 jugador/.test(await e.pg.textContent('#revision')), 'sin el del árbitro, Nuria no está en la lista');
    const av = await e.pg.textContent('#ranking-copia-antigua');
    assert(/copia/.test(av) && /al día/.test(av), av);
    assert(/el que hay en entregables\//.test(await e.pg.textContent('#fuente-ranking')));
    bien('sin el Excel del árbitro, usa el de entregables/ranking/ y avisa en pantalla de que es una copia que puede no estar al día');
    assert.deepStrictEqual(e.errores, []);
  }

  /* ---- Ranking: las formas de todos los torneos del Excel (también los de sus programas) salen en la ficha, el nombre del ranking no cambia ---- */
  console.log('Ranking: formas de todos los torneos');
  const torneosRk = [{ nombre: 'Access de ejemplo', fecha: '01/10/2026', filas: [['A', 1, 921, 'Matilde Ruiz Soler', 922, 'Pau Vidal']] },
    { nombre: 'Propio de ejemplo', fecha: '01/11/2026', filas: [['A', 1, 921, 'Maty Ruiz', 922, 'Pau Vidal']] }];
  const semillaNombres = (fijado) => (a) => { a.poner('prog', 'entregables/DESCARGAS.md', DESCARGAS);
    const d = NM.aplicar(NM.vacio(), [{ op: 'forma', cod: 'J0003', t: 'Lola Mora', n: 'Lola', a: 'Mora', c: 'Otro torneo', f: '2026-09-01' }]);
    if (fijado) d.jugadores.J0001 = { formas: [], fijado: { n: 'Matilde', a: 'Ruiz' } };                    // un archivo de antes, con nombre fijado
    a.poner('prog', RUTA, NM.aTexto(d)); };
  for (const fijado of [false, true]) {
    const e = await escenario({ semilla: semillaNombres(fijado) });
    await abrir(e.pg);
    await e.pg.setInputFiles('#archivo', excelRanking([['Matilde', 'Ruiz', '46/ 0921'], ['Pau', 'Vidal', '46/ 0922'], ['Lola', 'Mora', '46/ 0923'], ['Eloy', 'Sanz', '46/ 0924']], torneosRk));
    await e.pg.waitForSelector('#nombres-ranking', { timeout: 60000 }); await sinEspera(e.pg);
    assert(/Se guardan 3 formas nuevas/.test(await e.pg.textContent('#nombres-plan-texto')), await e.pg.textContent('#nombres-plan-texto'));
    assert.strictEqual(await e.pg.locator('#nombres-cambian, .nom-pregunta').count(), 0);
    await e.pg.click('#publicar'); await e.pg.waitForSelector('#registro:has-text("Ranking guardado"), #registro:has-text("Ranking publicado")', { timeout: 60000 }); await sinEspera(e.pg);
    const rk = e.api.json('borr', 'datos/ranking-ejemplo/actual.json') || e.api.json('web', 'datos/ranking-ejemplo/actual.json');
    assert.deepStrictEqual([rk.ranking[0].nombre, rk.ranking[0].apellido1, rk.ranking[0].licencia], ['Matilde', 'Ruiz', '46/ 0921'], 'el ranking sale con el nombre del Excel, con o sin nombre fijado de antes');
    const d2 = NM.leer(e.api.repos.prog.get(RUTA).texto.toString()).datos;
    assert.deepStrictEqual(d2.jugadores.J0001.formas.map((x) => [x.t, x.n, x.a, x.c, x.f]), [['Matilde Ruiz Soler', 'Matilde', 'Ruiz', 'Access de ejemplo', '2026-10-01'], ['Maty Ruiz', 'Maty', 'Ruiz', 'Propio de ejemplo', '2026-11-01']]);
    assert.deepStrictEqual(d2.jugadores.J0001.fijado, fijado ? { n: 'Matilde', a: 'Ruiz' } : undefined);
    assert(d2.jugadores.J0003.formas.some((x) => x.t === 'Lola Mora' && x.c === 'Otro torneo'), 'lo que ya había se queda');
    assert(web2(e.api).every((x) => !/nombres/i.test(x.ruta)), 'el archivo de nombres no va a la web');
    assert.strictEqual(rk.version, '1.6', 'con códigos y otras formas el ranking sale en 1.6');
    assert.deepStrictEqual(rk.ranking[0].otros_nombres, [{ nombre: 'Maty Ruiz', campeonatos: ['Propio de ejemplo'] }]);          // «Matilde Ruiz Soler» es el nombre de la licencia: no es otra forma
    assert(rk.ranking.slice(1).every((f) => !('otros_nombres' in f)), 'solo lleva el campo quien tiene otras formas ');
    const ot = JSON.stringify(rk.ranking.map((f) => f.otros_nombres || null)); assert(!ot.includes('Pepe'), 'ningún «no federado» en las otras formas');
    const claro = JSON.stringify([...e.api.repos.web.values()].map((x) => x.texto.toString())); assert(!/Maty Ruiz/.test(claro), 'en la web, el JSON va cifrado');
    bien(fijado ? 'con un nombre fijado de antes en el archivo, se lee sin error, el ranking sale igual («Matilde Ruiz») y el archivo lo conserva; las formas de los dos torneos se guardan con su campeonato y fecha'
      : 'torneo de Access del 1/10 («Matilde Ruiz Soler») y torneo de sus programas del 1/11 («Maty Ruiz»): el ranking sale «Matilde Ruiz» como en el Excel, la ficha lleva «Maty Ruiz» con su campeonato y el archivo guarda las dos formas; el plan dice «Se guardan 3 formas nuevas»');
    assert.deepStrictEqual(e.errores, []);
  }
  /* ---- Todas las formas de cada persona y los botones para todos a la vez ---- */
  console.log('Todas las formas y botones para todos');
  {
    const JUG5 = [...JUG, ['J0005', 'Rosa', 'Gil', 'Mas', '925']];
    const lista5 = () => XLSX.write({ SheetNames: ['Jugadores', 'Licencias'], Sheets: {
      Jugadores: XLSX.utils.aoa_to_sheet([[], ['Código', 'Nombre', '1er apellido', '2º apellido', 'Licencia vigente'], ...JUG5]),
      Licencias: XLSX.utils.aoa_to_sheet([[], ['Licencia', 'Código de jugador', 'Asociación', 'Año desde', 'Año hasta'], ...[...LIC, [925, 'J0005', 2020, null]].map((l) => [l[0], l[1], 'Asociación de ejemplo', l[2], l[3]])]) } }, { type: 'buffer', bookType: 'xlsx' });
    const forma = (cod, t, n, a, c, f, w, u, q) => ({ op: 'forma', cod, t, n, a, c, f, w, u, q });
    const LIGA = 'liga-de-ejemplo-2026-09-10', ABIERTO = 'abierto-de-ejemplo-2026-10-20', COPA = 'copa-de-ejemplo-2026-11-01';
    const semillaD = NM.aplicar(NM.vacio(), [
      forma('J0001', 'Maty Ruiz', 'Maty', 'Ruiz', 'Liga de ejemplo', '2026-09-10', LIGA, 1, 1),
      forma('J0001', 'Maty Ruiz Soler', 'Maty', 'Ruiz', 'Abierto de ejemplo', '2026-10-20', ABIERTO, 1, 1),
      forma('J0001', 'Matilde Ruiz Soler', 'Matilde', 'Ruiz', 'Copa de ejemplo', '2026-11-01', COPA, 1, 1),
      forma('J0002', 'Pau Vidal', 'Pau', 'Vidal', 'Liga de ejemplo', '2026-09-10', LIGA, 1, 2),
      forma('J0004', 'Elóy Sanz Roca', 'Elóy', 'Sanz', 'Liga de ejemplo', '2026-09-10', LIGA, 2, 1)]);
    const entrada = (id, nombre, fecha) => ({ id, nombre, tipo: 'parejas', fecha, estado: 'terminado' });
    const e = await escenario({ semilla: (a) => {
      a.poner('prog', 'entregables/DESCARGAS.md', DESCARGAS);
      a.poner('prog', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx', lista5());
      a.poner('prog', RUTA, NM.aTexto(semillaD));
      a.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-11-01T00:00:00Z', torneos: [entrada(LIGA, 'Liga de ejemplo', '2026-09-10'), entrada('otro-de-ejemplo-2026-08-01', 'Otro de ejemplo', '2026-08-01')] }));
    } });
    await abrir(e.pg);
    await subir(e.pg, pdf('Torneo F de Ejemplo', '22/11/2026', filasPdf('Matilde Ruiz - Pau Vidal Soler', 'Lola Mora - Pepe Gil', 'Eloy Sanz Roca - Rosa Gil'), 'f'));
    await e.pg.click('.pend[data-clave="A:3:2"] button:has-text("No federado")');
    assert.strictEqual(await e.pg.locator('.pend').count(), 0, await e.pg.textContent('#revision'));
    const opciones = (cod) => e.pg.locator(`.nom-tarjeta[data-cod="${cod}"] .nom-op label`).allTextContents();
    assert.deepStrictEqual(await opciones('J0001'), ['Matilde Ruiz · este torneo', 'Matilde Ruiz Soler · Ranking, «Copa de ejemplo» (01/11/2026)',
      'Maty Ruiz Soler · «Abierto de ejemplo» (20/10/2026)', 'Maty Ruiz · «Liga de ejemplo» (10/09/2026)', 'Escribir otro']);
    assert.deepStrictEqual(await opciones('J0002'), ['Pau Vidal Soler · este torneo, Ranking', 'Pau Vidal · «Liga de ejemplo» (10/09/2026)', 'Escribir otro']);
    assert.deepStrictEqual(await opciones('J0003'), ['Lola Mora · este torneo', 'Lola Mora Pons · Ranking', 'Escribir otro']);
    assert.deepStrictEqual(await opciones('J0004'), ['Eloy Sanz Roca · este torneo, Ranking', 'Elóy Sanz Roca · «Liga de ejemplo» (10/09/2026)', 'Escribir otro']);
    assert.strictEqual(await e.pg.textContent('#nombres-sin-anotar'), 'Hay 1 torneo publicado con los nombres sin anotar: aquí puede faltar algún nombre. Se anotan en el apartado 6, con «Revisar nombres de los campeonatos publicados».');
    bien('cada persona lleva todas sus formas, una por nombre distinto, con «Ranking» y los torneos de cada una (también la que solo difiere en el ranking o en una tilde), y se avisa de los torneos publicados sin anotar');

    // lo que queda marcado en cada tarjeta, por persona
    const marcados = () => e.pg.$$eval('.nom-tarjeta', (cs) => cs.map((c) => c.querySelector('input:checked').closest('.nom-op').querySelector('label').textContent.split(' · ')[0]));
    const elegir = (cod, nombre) => e.pg.locator(`.nom-tarjeta[data-cod="${cod}"] .nom-op`).filter({ has: e.pg.locator('label', { hasText: new RegExp('^' + nombre + ' ·') }) }).locator('input').check();
    const aviso = () => e.pg.textContent('#nom-masivo-aviso');
    const DEL_TORNEO = ['Matilde Ruiz', 'Pau Vidal Soler', 'Lola Mora', 'Eloy Sanz Roca', 'Rosa Gil'];
    assert.deepStrictEqual(await marcados(), DEL_TORNEO);
    assert.strictEqual(await e.pg.locator('#nom-deshacer').count(), 0, 'sin pulsar nada no hay nada que deshacer');
    await e.pg.click('#nom-todos-torneo');
    assert.strictEqual(await aviso(), 'No había nada que cambiar.');
    await elegir('J0003', 'Lola Mora Pons');
    await e.pg.click('#nom-todos-torneo');
    assert.strictEqual(await aviso(), 'Cambiada 1 persona.');
    await e.pg.click('#nom-todos-ranking');
    assert.strictEqual(await aviso(), 'Cambiadas 3 personas. 1 no tiene nombre en el ranking: se queda como estaba.');
    const DEL_RANKING = ['Matilde Ruiz Soler', 'Pau Vidal Soler', 'Lola Mora Pons', 'Eloy Sanz Roca', 'Rosa Gil Mas'];
    assert.deepStrictEqual(await marcados(), DEL_RANKING);
    await captura(e.pg, '4-botones', '#nom-masivo');
    bien('«Todos como en el ranking» pone a cada uno como consta en el ranking y dice cuántos no tienen nombre en él');
    await elegir('J0001', 'Maty Ruiz');
    const mezcla = ['Maty Ruiz', ...DEL_RANKING.slice(1)];
    assert.deepStrictEqual(await marcados(), mezcla);
    await e.pg.click('#nom-todos-torneo');
    assert.deepStrictEqual(await marcados(), DEL_TORNEO);
    assert.strictEqual(await aviso(), 'Cambiadas 3 personas.');
    await e.pg.click('#nom-deshacer');
    assert.deepStrictEqual(await marcados(), mezcla, '«Deshacer» vuelve a lo de antes de pulsar');
    assert.strictEqual(await e.pg.locator('#nom-deshacer, #nom-masivo-aviso').count(), 0);
    await elegir('J0004', 'Elóy Sanz Roca');
    bien('después de un botón se cambia a quien se quiera, una a una; «Todos como en este torneo» y «Deshacer»');
    await e.pg.setViewportSize({ width: 320, height: 800 });
    await e.pg.click('#nom-todos-torneo'); await e.pg.click('#nom-deshacer'); await e.pg.click('#nom-todos-ranking'); await e.pg.click('#nom-deshacer');
    const anchos = await e.pg.$$eval('#nom-masivo, .nom-tarjeta, .nom-tarjeta *, #nom-masivo *, #nombres-sin-anotar', (l) => l.filter((x) => x.getBoundingClientRect().right > 320.5).map((x) => x.textContent));
    assert.deepStrictEqual(anchos, [], 'a 320 px nada se sale');
    await captura(e.pg, '3-todas-las-formas', '.nom-tarjeta[data-cod="J0001"]');
    await e.pg.setViewportSize({ width: 320, height: 800 });
    await publicar(e.pg);
    const d = archivoNombres(e.api), W = 'torneo-f-de-ejemplo-2026-11-22';
    const guardado = (j) => { const p = d.personas[NM.codigoDeJ(d, j)]; return p.nom && p.nom.t && p.nom.t[W] ? NM.nombreCompleto(p.nom.t[W].a) : null; };
    assert.deepStrictEqual(['J0001', 'J0002', 'J0003', 'J0004', 'J0005'].map(guardado), ['Maty Ruiz', null, 'Lola Mora Pons', 'Elóy Sanz Roca', 'Rosa Gil Mas'], 'se guarda lo elegido, también el cambio de una sola tilde');
    assert.strictEqual(d.version, semillaD.version);
    const par = e.api.json('borr', `datos/${W}/jornada_07.json`).participantes;
    assert.deepStrictEqual(par.flatMap((x) => [1, 2].map((q) => [x['j' + q + '_nombre'], x['j' + q + '_apellido1'], x['j' + q + '_apellido2']].filter(Boolean).join(' '))).filter((t) => /Mat|Lola|Sanz|Rosa/.test(t)).sort(),
      ['Elóy Sanz Roca', 'Lola Mora Pons', 'Maty Ruiz', 'Rosa Gil Mas']);
    bien('a 320 px nada se sale; al confirmar se publica y se guarda lo elegido, también el cambio de una sola tilde, sin cambiar la versión del archivo de nombres');
    assert.deepStrictEqual(e.errores, []);
  }
  for (const c of contextos) await c.close();
  await b.close();
  console.log(`\n${ok} bloques bien.`);
})().catch((e) => { console.error(e); process.exit(1); });
