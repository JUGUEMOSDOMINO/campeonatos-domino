// Prueba, en un navegador (Playwright) y con una API de GitHub simulada, del código de persona: la revisión de los campeonatos ya publicados (apartado 6 de publicar.html), el archivo
// privado de nombres, datos/personas.json (cifrado) y el buscador de la web, que une por código.
// TODO inventado (Matilde Ruiz Soler / «Maty Ruiz», Pepe Gil, Rosa Gil…); las licencias son de mentira y solo viven en el Excel simulado de programas-domino.
// Uso: node pruebas/probar_personas.cjs [url-base, por defecto http://localhost:8765]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const XLSX = require('../assets/xlsx.mini.min.js');
const NM = require('../assets/nombres.js');
const P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const RUTA = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
const JUG = [['J0001', 'Matilde', 'Ruiz', 'Soler', '921'], ['J0002', 'Pau', 'Vidal', 'Soler', '922'], ['J0003', 'Lola', 'Mora', 'Pons', '923'], ['J0004', 'Eloy', 'Sanz', 'Roca', '924']];
const LIC = [[921, 'J0001'], [922, 'J0002'], [923, 'J0003'], [924, 'J0004']];
const excelLista = () => XLSX.write({ SheetNames: ['Jugadores', 'Licencias'], Sheets: {
  Jugadores: XLSX.utils.aoa_to_sheet([[], ['Código', 'Nombre', '1er apellido', '2º apellido', 'Licencia vigente'], ...JUG]),
  Licencias: XLSX.utils.aoa_to_sheet([[], ['Licencia', 'Código de jugador', 'Asociación', 'Año desde', 'Año hasta'], ...LIC.map((l) => [l[0], l[1], 'Asociación de ejemplo', 2020, null])]) } }, { type: 'buffer', bookType: 'xlsx' });
const DESCARGAS = '# Descargas\n\n## Ranking FVD\n\n| Archivo | Qué es | Fecha |\n|---|---|---|\n| `del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx` | Excel del ranking. | 2026-11-28 |\n';

// Un campeonato de parejas inventado: parejas[i] = [nombre completo del jugador 1, del jugador 2]. Los apellidos van en sus campos, como en el contrato.
const trocear = (t) => { const w = t.split(' '); return { nombre: w[0], ap1: w[1] || null, ap2: w.slice(2).join(' ') || null }; };
function campeonato(id, nombre, fecha, parejas) {
  const doc = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'parejas-ejemplo-2026-11-14', 'actual.json'), 'utf8'));
  doc.torneo = { ...doc.torneo, id, nombre, fecha, n_participantes: parejas.length, estado: 'en_juego' };
  doc.participantes = parejas.map((p, i) => {
    const a = trocear(p[0]), b = trocear(p[1]);
    return { id: i + 1, j1_nombre: a.nombre, j1_apellido1: a.ap1, ...(a.ap2 ? { j1_apellido2: a.ap2 } : {}), j2_nombre: b.nombre, j2_apellido1: b.ap1, ...(b.ap2 ? { j2_apellido2: b.ap2 } : {}),
      corto: `${a.ap1}-${b.ap1}`, zona: 'Norte', grupo: 'A', ret: false, ret_desde: null };
  });
  doc.jornadas = []; doc.clasificacion = []; doc.emparejamientos = []; doc.sustituciones = [];
  return doc;
}
const entradaIndice = (d) => ({ id: d.torneo.id, nombre: d.torneo.nombre, tipo: 'parejas', temporada: null, fecha: d.torneo.fecha, estado: 'en_juego', jornada_actual: 1, n_jornadas: 7, n_participantes: d.torneo.n_participantes, ganador: null });
const A = campeonato('torneo-a-2026-10-10', 'Torneo A de Ejemplo', '2026-10-10', [['Matilde Ruiz Soler', 'Pepe Gil'], ['Lola Mora Pons', 'Rosa Gil']]);
const B = campeonato('torneo-b-2026-11-21', 'Torneo B de Ejemplo', '2026-11-21', [['Maty Ruiz', 'Pepe Gil'], ['Eloy Sanz Roca', 'Rosa Gil']]);
const C = campeonato('torneo-c-2026-12-05', 'Torneo C de Ejemplo', '2026-12-05', [['Maty Ruiz', 'Tomás Gil'], ['Pepe Gil', 'Lola Mora Pons']]);
// El ranking publicado antes: contrato 1.4, sin apellido2 ni código. «Matilde Ruiz» (nombre y primer apellido), no «Matilde Ruiz Soler».
function rankingViejo() {
  const r = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-ejemplo', 'actual.json'), 'utf8'));
  [['Matilde', 'Ruiz', 921], ['Pau', 'Vidal', 922], ['Lola', 'Mora', 923], ['Eloy', 'Sanz', 924]].forEach(([n, a, l], i) => Object.assign(r.ranking[i], { nombre: n, apellido1: a, licencia: `46/ 0${l}`, licencia_ant: null }));
  r.publicado = '2026-11-25T10:00:00Z';
  return r;
}
const RK = rankingViejo();
const indiceCon = (...docs) => ({ version: '1.0', publicado: '2026-11-25T10:00:00Z', torneos: [{ id: RK.torneo.id, nombre: RK.torneo.nombre, tipo: 'ranking', temporada: RK.torneo.temporada, fecha: RK.torneo.fecha, estado: 'en_juego', jornada_actual: 4, n_jornadas: 5, n_participantes: 14, ganador: null }, ...docs.map(entradaIndice)] });
const poner = (api, docs) => {
  api.ponerCifrado('datos/indice.json', JSON.stringify(indiceCon(...docs)) + '\n');
  api.ponerCifrado(`datos/${RK.torneo.id}/actual.json`, JSON.stringify(RK) + '\n');
  for (const d of docs) api.ponerCifrado(`datos/${d.torneo.id}/actual.json`, JSON.stringify(d) + '\n');
};

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  const sinEspera = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });
  async function escenario(docs) {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 1100 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    const api = await instalar(ctx, {});
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    api.poner('prog', 'entregables/DESCARGAS.md', DESCARGAS);
    api.poner('prog', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx', excelLista());
    poner(api, docs);
    await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    // Las páginas públicas leen lo que hay en la web simulada: se les sirve, descifrado y vuelto a cifrar con la contraseña de las pruebas.
    await ctx.route('**/datos/_prueba/**', (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^.*\/datos\/_prueba\//, '');
      const json = rel === 'clave.json' ? null : api.json('web', 'datos/' + rel);
      if (json) route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(json))) }); else route.continue();      // clave.json y lo que no existe: como en el servidor de pruebas
    });
    const pg = await ctx.newPage();
    const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => m.type() === 'error' && !/(personas\.json|clave\.json|normativa|api\.github\.com)/.test(m.location().url) && errores.push(m.text()));
    return { ctx, pg, api, errores };
  }
  const abrir = async (pg) => { await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await sinEspera(pg); };
  const revisar = async (pg) => { await pg.click('#revisar-publicados'); await pg.waitForSelector('#rev-resumen, #rev-aviso', { timeout: 60000 }); await sinEspera(pg); };
  const portada = async (ctx, texto) => {
    const pg = await ctx.newPage();
    await pg.goto(`${base}/index.html?d=datos/_prueba`); await pg.waitForSelector('.tarjeta');
    await pg.fill('#buscar', texto); await pg.waitForTimeout(500); await pg.waitForSelector('.persona h3, .aviso', { timeout: 5000 });
    const hs = (await pg.locator('#resultados .persona h3').allInnerTexts()).map((x) => x.trim());
    const cards = await pg.locator('#resultados .persona').allInnerTexts();
    await pg.close();
    return { hs, cards };
  };
  // Ni un código de persona ni la palabra «código» en la revisión de nombres.
  const sinCodigos = async (pg, cuando) => {
    const t = await pg.textContent('#paso-nombres');
    assert(!/c[óo]digo/i.test(t), `${cuando}: sale «código»: ${t.match(/.{0,80}c[óo]digo.{0,80}/i)}`);
    assert(!/[0-9A-Z]{3}-[0-9A-Z]{3}-[0-9A-Z]{3}/.test(t), `${cuando}: sale algo con forma de código`);
  };
  const nombresDe = (api) => NM.leer(api.repos.prog.get(RUTA).texto.toString()).datos;
  const personasDe = (api) => P.leer(api.json('web', 'datos/personas.json')).datos;

  /* ============ 1. Una persona con dos grafías: antes dos tarjetas, después una ============ */
  console.log('La revisión de lo ya publicado');
  const { ctx, pg, api, errores } = await escenario([A, B]);
  const antes = await portada(ctx, 'ruiz');
  assert(antes.hs.length >= 2 && antes.hs.includes('Matilde Ruiz') && antes.hs.includes('Maty Ruiz'), 'antes: el ranking, «Matilde Ruiz Soler» y «Maty Ruiz» salen cada uno por su lado: ' + JSON.stringify(antes.hs));
  const nAntes = antes.hs.length;
  bien(`antes de revisar, Matilde sale en ${nAntes} tarjetas distintas (${antes.hs.join(' · ')})`);
  await abrir(pg);
  assert.strictEqual(await pg.locator('#paso-nombres h2').textContent(), '6. Nombres y jugadores');
  assert.deepStrictEqual(await pg.$$eval('section.paso:not([hidden]) h2', (l) => l.map((x) => x.textContent).slice(0, 6)), ['1. Conexión', '2. Contraseña de la web', '3. Campeonatos', '4. Subir archivo', '5. Archivos para descargar', '6. Nombres y jugadores']);
  await revisar(pg);
  let t = await pg.textContent('#revision-nombres');
  assert(/He mirado 2 campeonatos y el ranking de la web: 8 jugadores/.test(t), t.slice(0, 400));
  const pend = await pg.locator('#revision-nombres .pend').count();
  assert.strictEqual(pend, 5, 'preguntas: ' + pend + ' ' + t.slice(0, 500));                         // Maty Ruiz, Pepe Gil ×2 y Rosa Gil ×2: lo que el panel no sabe de seguro
  assert(await pg.locator('#revision-nombres .pend').evaluateAll((l) => l.every((x) => x.querySelector('.recordada'))), 'todas las preguntas traen su respuesta propuesta');
  assert(/En «Torneo B de Ejemplo» \(21\/11\/2026\): pareja 1, jugador 1: «Maty Ruiz»/.test(await pg.locator('.pend[data-clave="torneo-b-2026-11-21|1|1"]').textContent()), 'dice en qué campeonato se vio');
  assert(/parece una persona sin licencia/.test(await pg.locator('.pend[data-clave="torneo-a-2026-10-10|1|2"] .recordada').textContent()));
  assert.strictEqual(await pg.locator('.pend[data-clave="torneo-a-2026-10-10|1|1"], .pend[data-clave="torneo-a-2026-10-10|2|1"], .pend[data-clave="torneo-b-2026-11-21|2|1"]').count(), 0, 'lo seguro (el nombre entero de la lista) no se pregunta');
  assert.deepStrictEqual([api.putsProg.length, api.puts.length], [0, 0], 'mirar no escribe nada');
  bien('la revisión pregunta solo lo no seguro («Maty Ruiz», «Pepe Gil», «Rosa Gil»), cada pregunta con su respuesta propuesta y el campeonato donde se vio; lo seguro no se pregunta; mirar no escribe nada');
  for (const w of [320, 390]) {
    await pg.setViewportSize({ width: w, height: 900 });
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `la revisión desborda a ${w} px`);
    assert.strictEqual(await pg.evaluate(() => [...document.querySelectorAll('#paso-nombres *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)), true, `algo de la revisión se sale a ${w} px`);
  }
  await pg.setViewportSize({ width: 1000, height: 1100 });
  bien('a 320 y 390 px la revisión no desborda ni corta nada');
  await pg.selectOption('.pend[data-clave="torneo-b-2026-11-21|1|1"] select', 'J0001');             // «Maty» no se parece a «Matilde» para el programa: lo dice el árbitro
  assert.strictEqual(await pg.locator('#revision-nombres .pend').count(), 4, 'la elegida ya no está pendiente');
  await pg.click('#revision-nombres button:has-text("Confirmar las")');
  assert.strictEqual(await pg.locator('#revision-nombres .pend').count(), 0);
  // «Pepe Gil» y «Rosa Gil» salen sin licencia en dos campeonatos: el programa no los une solo, pregunta, dice dónde se vio cada uno y propone «la misma persona»
  assert.deepStrictEqual(await pg.locator('#revision-nombres .dudas-nf').evaluateAll((l) => l.map((x) => x.dataset.nombre)), ['pepe gil', 'rosa gil']);
  const dp = await pg.locator('.dudas-nf[data-nombre="pepe gil"]').textContent();
  assert(/«Pepe Gil» sin licencia, en «Torneo A de Ejemplo» \(10\/10\/2026\) y en «Torneo B de Ejemplo» \(21\/11\/2026\)/.test(dp) && /Propuesta: es la misma persona/.test(dp), dp);
  for (const w of [320, 390]) {
    await pg.setViewportSize({ width: w, height: 900 });
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#revision-nombres .dudas-nf *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)), true, `las preguntas de nombres repetidos se salen a ${w} px`);
  }
  await pg.setViewportSize({ width: 1000, height: 1100 });
  await pg.click('#revision-nombres button:text-is("Confirmar las 2 propuestas: la misma persona")');
  assert(/Contestado: es la misma persona/.test(await pg.locator('.dudas-nf[data-nombre="rosa gil"]').textContent()));
  assert(/Se guardan?|Se crea/.test(await pg.textContent('#rev-plan')), await pg.textContent('#rev-plan'));
  await sinCodigos(pg, 'revisar');
  await pg.click('#rev-aplicar');
  await pg.waitForSelector('#nombres-registro:has-text("Nombres guardados. La web")', { timeout: 60000 }); await sinEspera(pg);
  await sinCodigos(pg, 'revisión guardada');
  const d1 = nombresDe(api), pj = personasDe(api);
  const cM = NM.codigoDeJ(d1, 'J0001');
  assert(P.esCodigo(cM));
  const tA = pj.torneos['torneo-a-2026-10-10'], tB = pj.torneos['torneo-b-2026-11-21'];
  assert.strictEqual(tA['1'][0], cM, 'Matilde Ruiz Soler en el torneo A');
  assert.strictEqual(tB['1'][0], cM, '«Maty Ruiz» en el torneo B es la misma persona: el mismo código');
  assert.strictEqual(tA['1'][1], tB['1'][1], '«Pepe Gil» (no federado) sale en dos campeonatos con un solo código');
  assert.strictEqual(tA['2'][1], tB['2'][1], 'y «Rosa Gil» también');
  assert(new Set([cM, tA['1'][1], tA['2'][1], tA['2'][0], tB['2'][0]]).size === 5, 'cinco personas, cinco códigos distintos');
  assert.strictEqual(NM.codigoDeJ(d1, 'J0003'), tA['2'][0]); assert.strictEqual(NM.codigoDeJ(d1, 'J0004'), tB['2'][0]);
  const rk1 = api.json('web', `datos/${RK.torneo.id}/actual.json`);
  assert.strictEqual(rk1.version, '1.6'); assert.strictEqual(rk1.publicado, RK.publicado, 'la fecha de publicación del ranking no cambia');
  assert.deepStrictEqual(rk1.ranking.slice(0, 4).map((f) => [f.nombre, f.apellido1, f.apellido2, f.licencia]), [['Matilde', 'Ruiz', 'Soler', '46/ 0921'], ['Pau', 'Vidal', 'Soler', '46/ 0922'], ['Lola', 'Mora', 'Pons', '46/ 0923'], ['Eloy', 'Sanz', 'Roca', '46/ 0924']]);
  assert.strictEqual(rk1.ranking[0].codigo, cM, 'el ranking lleva el mismo código que los campeonatos');
  assert(rk1.ranking.slice(4).every((f) => !f.codigo), 'quien no está en la lista no lleva código');
  assert.deepStrictEqual(api.enClaro, [], 'nada sube sin cifrar');
  // Los nombres no se buscan en el texto cifrado (cambia cada vez y «Gil» sale por azar): se exige el sobre y se buscan en lo descifrado.
  const pjWeb = api.repos.web.get('datos/personas.json').texto;
  assert(K.esSobre(pjWeb) && api.descifrar(pjWeb), 'personas.json va cifrado');
  assert(!/Matilde|Pepe|Rosa|Ruiz|Gil|46\//.test(JSON.stringify(api.json('web', 'datos/personas.json'))), 'y descifrado solo lleva números y códigos: ni nombres ni licencias');
  assert(api.repos.web.get('datos/personas.json') && ![...api.repos.borr.keys()].some((k) => /personas|nombres/.test(k)), 'personas.json solo en la web');
  assert(![...api.repos.web.values()].some((f) => /46\/ 09/.test(String(api.plano('web', f)).replace(/"licencia"/g, '')) && f !== api.repos.web.get(`datos/${RK.torneo.id}/actual.json`)), 'las licencias solo están en el JSON cifrado del ranking');
  bien('al aplicar: un código por persona, el mismo en el torneo A, en el B («Maty Ruiz») y en el ranking; los no federados también reciben código y se unen entre campeonatos; personas.json va cifrado y sin nombres ni licencias; el ranking sale en 1.6 con apellido2 y código, sin cambiar su fecha');
  const despues = await portada(ctx, 'ruiz');
  assert.deepStrictEqual(despues.hs, ['Matilde Ruiz Soler'], 'después: una sola tarjeta: ' + JSON.stringify(despues.hs));
  assert(/TORNEO A DE EJEMPLO/i.test(despues.cards[0]) && /TORNEO B DE EJEMPLO/i.test(despues.cards[0]) && /inscrito como «Maty Ruiz»/.test(despues.cards[0]) && /Puesto/.test(despues.cards[0]), despues.cards[0]);
  bien(`después, Matilde sale en una sola tarjeta: sus dos campeonatos, la línea del ranking y «inscrito como Maty Ruiz» (antes eran ${nAntes})`);
  assert.deepStrictEqual((await portada(ctx, 'gil')).hs.filter((x) => /Pepe/.test(x)), ['Pepe Gil'], 'Pepe Gil (no federado) también en una sola tarjeta');

  /* ============ 2. Lo ya identificado no se vuelve a preguntar ============ */
  console.log('Una forma ya identificada');
  const putsAntes = api.putsProg.length, webAntes = api.puts.length;
  await revisar(pg);
  t = await pg.textContent('#revision-nombres');
  assert.strictEqual(await pg.locator('#revision-nombres .pend').count(), 0, t);
  assert(/Todos los jugadores están identificados/.test(t), t);
  assert(/No hay (nombres|formas) nuev[oa]s/.test(await pg.textContent('#rev-plan')), await pg.textContent('#rev-plan'));
  await pg.click('#rev-aplicar');
  await pg.waitForSelector('#nombres-registro:has-text("Nombres guardados. La web")', { timeout: 60000 }); await sinEspera(pg);
  assert.deepStrictEqual([api.putsProg.length, api.puts.length], [putsAntes, webAntes], 'repetir la revisión no escribe nada: ni archivo de nombres, ni personas.json, ni ranking');
  assert.deepStrictEqual(nombresDe(api), d1); assert.deepStrictEqual(personasDe(api), pj);
  bien('repetir la revisión no pregunta nada ni escribe nada: los códigos son los mismos');
  // un campeonato nuevo con «Maty Ruiz», «Pepe Gil» y «Lola Mora Pons»: solo se pregunta «Tomás Gil», que no se había visto
  poner(api, [A, B, C]);
  await pg.reload(); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await sinEspera(pg);
  await revisar(pg);
  const claves = await pg.locator('#revision-nombres .pend').evaluateAll((l) => l.map((x) => x.dataset.clave));
  assert.deepStrictEqual(claves, ['torneo-c-2026-12-05|1|2'], 'solo «Tomás Gil»: ' + JSON.stringify(claves));
  await pg.click('#revision-nombres button:text-is("Confirmar la propuesta")');
  assert.deepStrictEqual(await pg.locator('#revision-nombres .dudas-nf').evaluateAll((l) => l.map((x) => x.dataset.nombre)), ['pepe gil'], 'el «Pepe Gil» del campeonato nuevo: ¿es el de antes? Se pregunta (y «Rosa Gil», ya contestada, no)');
  await pg.click('#revision-nombres button:text-is("Confirmar la propuesta: la misma persona")');
  await pg.click('#rev-aplicar');
  await pg.waitForSelector('#nombres-registro:has-text("Nombres guardados. La web")', { timeout: 60000 }); await sinEspera(pg);
  const d2 = nombresDe(api), pj2 = personasDe(api), tC = pj2.torneos['torneo-c-2026-12-05'];
  assert.deepStrictEqual([tC['1'][0], tC['2'][0], tC['2'][1]], [cM, pj.torneos['torneo-a-2026-10-10']['1'][1], NM.codigoDeJ(d2, 'J0003')]);
  assert(P.esCodigo(tC['1'][1]) && ![cM, tC['2'][0], tC['2'][1]].includes(tC['1'][1]), 'Tomás recibe un código nuevo');
  assert.deepStrictEqual(pj2.torneos['torneo-a-2026-10-10'], pj.torneos['torneo-a-2026-10-10'], 'los códigos de antes no cambian');
  bien('un campeonato nuevo con formas ya identificadas («Maty Ruiz», «Pepe Gil») solo pregunta por quien no se había visto; esas personas conservan su código en los tres campeonatos');
  await ctx.close();

  /* ============ 3. Migración interrumpida y reintentada ============ */
  console.log('Migración interrumpida');
  const e3 = await escenario([A, B]);
  await abrir(e3.pg); await revisar(e3.pg);
  await e3.pg.click('#revision-nombres button:has-text("Confirmar las")');
  e3.api.fallar = (m, clave, ruta) => (m === 'PUT' && clave === 'web' && ruta === 'datos/personas.json' ? 500 : null);
  await e3.pg.click('#rev-aplicar');
  await e3.pg.waitForSelector('#nombres-reintento button:text-is("Reintentar")', { timeout: 60000 }); await sinEspera(e3.pg);
  const reg = await e3.pg.textContent('#nombres-registro');
  assert(/✖/.test(reg) && /Quedó hecho: Guardar los nombres en programas-domino/.test(reg) && /Falta: Poner al día las personas de la web \(personas\.json\); Poner al día el ranking/.test(reg), reg);
  const dMedio = nombresDe(e3.api);
  assert(!e3.api.repos.web.has('datos/personas.json'), 'personas.json aún no existe');
  assert.strictEqual(e3.api.json('web', `datos/${RK.torneo.id}/actual.json`).version, '1.4', 'el ranking tampoco ha cambiado');
  e3.api.fallar = null;
  await e3.pg.click('#nombres-reintento button:text-is("Reintentar")');
  await e3.pg.waitForSelector('#nombres-registro:has-text("Nombres guardados. La web")', { timeout: 60000 }); await sinEspera(e3.pg);
  assert.deepStrictEqual(nombresDe(e3.api), dMedio, 'reintentar no cambia el archivo de nombres: ningún código se repite ni se renueva');
  const pjR = personasDe(e3.api), cod = (j) => NM.codigoDeJ(dMedio, j);
  assert.strictEqual(pjR.torneos['torneo-a-2026-10-10']['1'][0], cod('J0001'));
  assert.strictEqual(e3.api.json('web', `datos/${RK.torneo.id}/actual.json`).ranking[0].codigo, cod('J0001'));
  const todos = Object.values(dMedio.personas || {}).length ? Object.keys(dMedio.personas) : [];
  assert.strictEqual(new Set(todos).size, todos.length); assert(todos.length >= 5, 'cinco personas con código');
  assert.deepStrictEqual(e3.errores, []);
  bien('si se corta al escribir personas.json, el archivo de nombres ya está guardado; «Reintentar» termina (personas.json y ranking) sin repartir otros códigos ni duplicar ninguno');
  await e3.ctx.close();

  /* ============ 3b. «Son personas distintas»: queda anotado y no se vuelve a preguntar ============ */
  console.log('Dos personas con el mismo nombre');
  const e5 = await escenario([A, B]);
  await abrir(e5.pg); await revisar(e5.pg);
  await e5.pg.click('#revision-nombres button:has-text("Confirmar las")');
  await e5.pg.click('.dudas-nf[data-nombre="pepe gil"] button:text-is("Son personas distintas")');
  await e5.pg.click('.dudas-nf[data-nombre="rosa gil"] button:text-is("Es la misma persona")');
  assert(/Contestado: son personas distintas/.test(await e5.pg.locator('.dudas-nf[data-nombre="pepe gil"]').textContent()));
  await e5.pg.click('#rev-aplicar');
  await e5.pg.waitForSelector('#nombres-registro:has-text("Nombres guardados. La web")', { timeout: 60000 }); await sinEspera(e5.pg);
  const pj5 = personasDe(e5.api), tA5 = pj5.torneos['torneo-a-2026-10-10'], tB5 = pj5.torneos['torneo-b-2026-11-21'];
  assert.notStrictEqual(tA5['1'][1], tB5['1'][1], 'los dos «Pepe Gil» siguen siendo dos personas, cada una con su código');
  assert.strictEqual(tA5['2'][1], tB5['2'][1], 'y «Rosa Gil» es una sola');
  assert(!/Pepe|Rosa|Gil/.test(JSON.stringify(pj5)), 'personas.json sigue sin nombres');
  const d5 = nombresDe(e5.api);
  assert.deepStrictEqual(NM.dudasNoFederados(d5), []);
  const puts5 = [e5.api.putsProg.length, e5.api.puts.length];
  await revisar(e5.pg);
  assert.strictEqual(await e5.pg.locator('#revision-nombres .pend, #revision-nombres .dudas-nf').count(), 0, 'lo contestado no se vuelve a preguntar');
  await e5.pg.click('#rev-aplicar');
  await e5.pg.waitForSelector('#nombres-registro:has-text("Nombres guardados. La web")', { timeout: 60000 }); await sinEspera(e5.pg);
  assert.deepStrictEqual([e5.api.putsProg.length, e5.api.puts.length], puts5, 'repetir no escribe nada');
  assert.deepStrictEqual(e5.errores, []);
  bien('«Son personas distintas»: cada «Pepe Gil» conserva su código, «Rosa Gil» se une, y al volver a revisar no se pregunta nada');
  await e5.ctx.close();

  /* ============ 3c. Otra mesa cambia el ranking mientras se revisa ============ */
  console.log('El ranking cambia en medio');
  const e6 = await escenario([A, B]);
  await abrir(e6.pg); await revisar(e6.pg);
  await e6.pg.click('#revision-nombres button:has-text("Confirmar las")');
  await e6.pg.click('#revision-nombres button:text-is("Confirmar las 2 propuestas: la misma persona")');
  const rutaRk = `datos/${RK.torneo.id}/actual.json`; let cambiado = 0;
  e6.api.fallar = (m, clave, ruta) => {                                                          // justo antes de que el panel escriba el ranking, otra mesa lo cambia
    if (m === 'PUT' && clave === 'web' && ruta === rutaRk && !cambiado) { cambiado++; const j = e6.api.json('web', rutaRk); j.torneo = { ...j.torneo, nombre: 'Ranking cambiado por otra mesa' }; e6.api.ponerCifrado(rutaRk, JSON.stringify(j) + '\n'); }
    return null;
  };
  await e6.pg.click('#rev-aplicar');
  await e6.pg.waitForSelector('#nombres-registro:has-text("Nombres guardados. La web")', { timeout: 60000 }); await sinEspera(e6.pg);
  const rk6 = e6.api.json('web', rutaRk);
  assert.strictEqual(cambiado, 1, 'la prueba cambió el ranking en medio');
  assert.strictEqual(rk6.torneo.nombre, 'Ranking cambiado por otra mesa', 'lo que escribió la otra mesa sigue ahí: el panel releyó y volvió a calcular, no escribió lo viejo');
  assert.deepStrictEqual([rk6.version, !!rk6.ranking[0].codigo, rk6.publicado], ['1.6', true, RK.publicado]);
  assert.deepStrictEqual(e6.errores, []);
  bien('si otra mesa cambia el ranking entre la lectura y la escritura, la revisión lo relee y no pisa su cambio');
  await e6.ctx.close();

  /* ============ 4. Sin lista del ranking, sin token con permisos o sin contraseña: se dice y no se toca nada ============ */
  console.log('Lo que falta');
  const e4 = await escenario([A, B]);
  e4.api.repos.prog.delete('entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx');
  await abrir(e4.pg); await revisar(e4.pg);
  assert(/Hace falta el Excel del ranking/.test(await e4.pg.textContent('#rev-aviso')), await e4.pg.textContent('#rev-aviso'));
  assert.strictEqual(await e4.pg.locator('#rev-ranking-excel').count(), 1, 'deja elegirlo');
  assert.deepStrictEqual([e4.api.putsProg.length, e4.api.puts.length], [0, 0]);
  bien('sin el Excel del ranking, la revisión lo dice, deja elegirlo y no escribe nada');
  await e4.ctx.close();
  console.log(`\n${ok} bloques bien.`);
  await b.close();
})().catch((e) => { console.error('FALLA:', e); process.exit(1); });
