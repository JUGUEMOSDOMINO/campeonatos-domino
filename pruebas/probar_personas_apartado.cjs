// Prueba, en un navegador (Playwright) y con una API de GitHub simulada, del apartado «6. Nombres y jugadores» de publicar.html: buscar a una persona (por nombre, licencia o código, sin que el código se vea en ningún sitio),
// cambiar cómo sale su nombre en UN campeonato sin tocar el ranking ni los otros campeonatos, cambiar el del ranking, corregir una licencia, unir y separar personas (con el código viejo
// resolviendo por alias) y lo que pasa cuando un archivo nuevo no coincide con lo que el árbitro dejó guardado.
// TODO inventado (Matilde Ruiz Soler / «Maty Ruiz», Pepe Gil, Tomás Gil…); las licencias son de mentira.
// Uso: node pruebas/probar_personas_apartado.cjs [url-base, por defecto http://localhost:8765]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const XLSX = require('../assets/xlsx.mini.min.js');
const NM = require('../assets/nombres.js');
const P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tumesa-per-'));
const RUTA = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
const JUG = [['J0001', 'Matilde', 'Ruiz', 'Soler', '921'], ['J0002', 'Pau', 'Vidal', 'Soler', '922'], ['J0003', 'Lola', 'Mora', 'Pons', '923'], ['J0004', 'Eloy', 'Sanz', 'Roca', '924']];
const LIC = [[921, 'J0001'], [922, 'J0002'], [923, 'J0003'], [924, 'J0004']];
const excelLista = () => XLSX.write({ SheetNames: ['Jugadores', 'Licencias'], Sheets: {
  Jugadores: XLSX.utils.aoa_to_sheet([[], ['Código', 'Nombre', '1er apellido', '2º apellido', 'Licencia vigente'], ...JUG]),
  Licencias: XLSX.utils.aoa_to_sheet([[], ['Licencia', 'Código de jugador', 'Asociación', 'Año desde', 'Año hasta'], ...LIC.map((l) => [l[0], l[1], 'Asociación de ejemplo', 2020, null])]) } }, { type: 'buffer', bookType: 'xlsx' });
const hojasIx = () => ({ Jugadores: XLSX.utils.aoa_to_sheet([[], ['Código', 'Nombre', '1er apellido', '2º apellido', 'Licencia vigente'], ...JUG]),
  Licencias: XLSX.utils.aoa_to_sheet([[], ['Licencia', 'Código de jugador', 'Asociación', 'Año desde', 'Año hasta'], ...LIC.map((l) => [l[0], l[1], 'Asociación de ejemplo', 2020, null])]) });
// Un Excel del ranking con su hoja WEB (la de ranking-ejemplo con las primeras filas cambiadas) más las hojas Jugadores y Licencias.
function excelRanking(filas, nombre) {
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-ejemplo', 'actual.json'), 'utf8'));
  filas.forEach(([n, ap, lic], i) => Object.assign(j.ranking[i], { nombre: n, apellido1: ap, licencia: lic, licencia_ant: null }));
  const js = path.join(tmp, nombre + '.json'), x0 = path.join(tmp, nombre + '0.xlsx'), x1 = path.join(tmp, nombre + '.xlsx');
  fs.writeFileSync(js, JSON.stringify(j));
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), js, x0]);
  const wb = XLSX.read(fs.readFileSync(x0), { type: 'buffer' });
  Object.assign(wb.Sheets, hojasIx());
  fs.writeFileSync(x1, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return x1;
}
const DESCARGAS = '# Descargas\n\n## Ranking FVD\n\n| Archivo | Qué es | Fecha |\n|---|---|---|\n| `del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx` | Excel del ranking. | 2026-11-28 |\n';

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
const A = campeonato('torneo-a-2026-10-10', 'Torneo A de Ejemplo', '2026-10-10', [['Matilde Ruiz Soler', 'Pepe Gil'], ['Lola Mora Pons', 'Rosa Gil']]);
const B = campeonato('torneo-b-2026-11-21', 'Torneo B de Ejemplo', '2026-11-21', [['Maty Ruiz', 'Pepe Gil'], ['Eloy Sanz Roca', 'Rosa Gil']]);
const C = campeonato('torneo-c-2026-12-05', 'Torneo C de Ejemplo', '2026-12-05', [['Maty Ruiz', 'Tomás Gil'], ['Pepe Gil', 'Lola Mora Pons']]);
const nombreJ = (p, q) => [p[`j${q}_nombre`], p[`j${q}_apellido1`], p[`j${q}_apellido2`]].filter(Boolean).join(' ');
const J_DE = { 'Matilde Ruiz Soler': 'J0001', 'Maty Ruiz': 'J0001', 'Lola Mora Pons': 'J0003', 'Eloy Sanz Roca': 'J0004' };
const fechaDe = { [A.torneo.id]: '2026-10-10', [B.torneo.id]: '2026-11-21', [C.torneo.id]: '2026-12-05' };
// El archivo de nombres y personas.json como los dejaría la revisión de los campeonatos publicados.
function semilla(docs, extra) {
  const ops = [];
  for (const d of docs) {
    ops.push({ op: 'torneo', w: d.torneo.id });
    for (const p of d.participantes) for (const q of [1, 2]) {
      const t = nombreJ(p, q), c = d.torneo.nombre, f = fechaDe[d.torneo.id], sitio = { w: d.torneo.id, u: p.id, q };
      const j = J_DE[t], x = trocear(t);
      ops.push(j ? { op: 'forma', cod: j, t, n: x.nombre, a: x.ap1 || '', c, f, ...sitio } : { op: 'nofed', t, c, f, ...sitio });
    }
  }
  const d0 = NM.aplicar(NM.vacio(), ops);
  const contestadas = NM.dudasNoFederados(d0).map((q) => ({ op: 'mismo', t: q.k, si: true }));                // el árbitro ya contestó en la revisión que «Pepe Gil» y «Rosa Gil» sin licencia son los mismos
  const datos = NM.aplicar(d0, [...contestadas, ...(extra || [])]);
  let pj = P.vacio();
  for (const d of docs) pj = P.conTorneo(pj, d.torneo.id, NM.asignaciones(datos, d.torneo.id, d.participantes.map((p) => ({ id: p.id, nombres: [nombreJ(p, 1), nombreJ(p, 2)] }))).mapa);
  return { datos, pj };
}
const rankingCon = (cods) => {
  const r = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-ejemplo', 'actual.json'), 'utf8'));
  [['Matilde', 'Ruiz', 'Soler', 921], ['Pau', 'Vidal', 'Soler', 922], ['Lola', 'Mora', 'Pons', 923], ['Eloy', 'Sanz', 'Roca', 924]].forEach(([n, a, a2, l], i) => Object.assign(r.ranking[i], { nombre: n, apellido1: a, apellido2: a2, licencia: `46/ 0${l}`, licencia_ant: null }));
  cods.forEach((c, i) => { if (c) r.ranking[i].codigo = c; });                       // la revisión de lo publicado ya dio código a los de la lista
  r.version = '1.6'; r.publicado = '2026-11-25T10:00:00Z';
  return r;
};
const pdf = (titulo, fecha, filasA, nombre) => {
  const e = { titulo, fecha, partidas: 7, filas_por_pagina: 6, grupos: { A: filasA } }, jf = path.join(tmp, nombre + '.json'), f = path.join(tmp, nombre + '.pdf');
  fs.writeFileSync(jf, JSON.stringify(e)); execFileSync('python3', ['-I', path.join(__dirname, 'hacer_pdf.py'), jf, f]); return f;
};
const filasPdf = (a, b, c) => [[1, 5, a, 6, 1, 1500, 2100, 600], [2, 3, b, 5, 2, -2100, 1994, 4094], [3, 7, c, 4, 3, 12, 1200, 1188], [4, 9, 'XXX XXX - ZZZ ZZZ', 0, 7, -2100, 0, 2100]];

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  const sinEspera = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 60000 });
  async function escenario(docs, { extra, ranking = true } = {}) {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 1100 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    const api = await instalar(ctx, {});
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    const { datos, pj } = semilla(docs, extra), cM = NM.codigoDeJ(datos, 'J0001');
    api.poner('prog', 'entregables/DESCARGAS.md', DESCARGAS);
    api.poner('prog', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx', excelLista());
    api.poner('prog', RUTA, NM.aTexto(datos));
    const RK = rankingCon(['J0001', 'J0002', 'J0003', 'J0004'].map((j) => NM.codigoDeJ(datos, j)));
    api.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: '2026-11-25T10:00:00Z', torneos: [
      ...(ranking ? [{ id: RK.torneo.id, nombre: RK.torneo.nombre, tipo: 'ranking', temporada: RK.torneo.temporada, fecha: RK.torneo.fecha, estado: 'en_juego' }] : []),
      ...docs.map((d) => ({ id: d.torneo.id, nombre: d.torneo.nombre, tipo: 'parejas', temporada: null, fecha: d.torneo.fecha, estado: 'en_juego', jornada_actual: 1, n_jornadas: 7, n_participantes: d.torneo.n_participantes }))] }) + '\n');
    if (ranking) api.ponerCifrado(`datos/${RK.torneo.id}/actual.json`, JSON.stringify(RK) + '\n');
    for (const d of docs) { api.ponerCifrado(`datos/${d.torneo.id}/actual.json`, JSON.stringify(d) + '\n'); api.ponerCifrado(`datos/${d.torneo.id}/jornada_01.json`, JSON.stringify(d) + '\n'); }
    api.ponerCifrado('datos/personas.json', P.aTexto(pj));
    await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    await ctx.route('**/datos/_prueba/**', (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^.*\/datos\/_prueba\//, '');
      const json = rel === 'clave.json' ? null : api.json('web', 'datos/' + rel);
      if (json) route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(json))) }); else route.continue();
    });
    const pg = await ctx.newPage();
    const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => m.type() === 'error' && !/(personas\.json|clave\.json|normativa|api\.github\.com)/.test(m.location().url) && errores.push(m.text()));
    await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    return { ctx, pg, api, errores, RK, cM, datos, pj };
  }
  const abrir = async (pg) => { await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await sinEspera(pg); };
  const buscar = async (pg, q) => { await pg.fill('#persona-buscar', q); await pg.click('#persona-buscar-boton'); await pg.waitForSelector('#persona-aviso, #persona-cabecera', { timeout: 60000 }); await sinEspera(pg); };
  // Ni un código de persona ni la palabra «código» en «Nombres y jugadores»: ni en el texto, ni en los rótulos de los campos, ni en el registro.
  const sinCodigos = async (pg, api, cuando) => {
    const texto = await pg.evaluate(() => { const s = document.querySelector('#paso-nombres'); return [s.textContent, ...[...s.querySelectorAll('*')].flatMap((e) => ['placeholder', 'aria-label', 'title', 'value'].map((a) => e.getAttribute(a) || ''))].join(' \n '); });
    assert(!/c[óo]digo/i.test(texto), `${cuando}: sale la palabra «código»: ${texto.match(/.{0,80}c[óo]digo.{0,80}/i)}`);
    const d = nombresDe(api), codigos = Object.entries(d.personas).flatMap(([c, p]) => [c, ...(p.alias || [])]);
    for (const c of codigos) assert(!texto.includes(c) && !texto.includes(P.mostrar(c)), `${cuando}: sale un código de persona`);
  };
  const ficha = (pg) => pg.getAttribute('#persona-cabecera', 'data-cod');
  const nombresDe = (api) => NM.leer(api.repos.prog.get(RUTA).texto.toString()).datos;
  const personasDe = (api) => P.leer(api.json('web', 'datos/personas.json')).datos;
  const hecho = async (pg, texto) => { await pg.waitForSelector(`#persona-hecho:has-text("${texto}")`, { timeout: 60000 }); await sinEspera(pg); };
  const fila = (w) => `#persona-t-${w}`;
  const rutasPuestas = (api, desde) => api.puts.slice(desde).map((x) => x.ruta);

  /* ============ 1. Buscar, ver el código y cambiar el nombre en UN campeonato ============ */
  console.log('Buscar a una persona y cambiar su nombre en un campeonato');
  const e1 = await escenario([A, B, C]);
  const { pg, api, RK, cM } = e1;
  await abrir(pg);
  assert.strictEqual(await pg.locator('#paso-nombres h2').textContent(), '6. Nombres y jugadores');
  assert.strictEqual(await pg.locator('#persona-buscar').count(), 1);
  await buscar(pg, 'zzz');
  assert(/No encuentro a nadie/.test(await pg.textContent('#persona-aviso')));
  await buscar(pg, 'ruiz');
  assert.strictEqual(await pg.locator('#persona-cabecera').count(), 1, 'una sola persona: se abre sola');
  const mostrado = P.mostrar(cM);
  assert.strictEqual(await ficha(pg), cM);
  await sinCodigos(pg, api, 'ficha');
  // por código se sigue encontrando, aunque no se anuncie
  for (const q of ['0921', '46/ 0921', '921', cM, mostrado, mostrado.toLowerCase().replace(/-/g, ' '), 'maty', 'soler matilde']) {
    await buscar(pg, q);
    assert.strictEqual(await ficha(pg), cM, 'búsqueda «' + q + '»');
    await sinCodigos(pg, api, 'búsqueda');
  }
  bien('se busca por nombre (incluso «Maty», la grafía de un campeonato), por licencia y por código, sale la misma persona y el código no se ve');
  const filas = await pg.locator('#persona-ficha .persona-fila h4').allInnerTexts();
  assert.deepStrictEqual(filas.map((x) => x.replace(/\s+/g, ' ')), ['«Torneo C de Ejemplo» (05/12/2026)', '«Torneo B de Ejemplo» (21/11/2026)', '«Torneo A de Ejemplo» (10/10/2026)', 'En el ranking']);
  assert(/Ahora sale como: Maty Ruiz\./.test(await pg.textContent(fila(B.torneo.id))));
  assert(/Ahora sale como: Matilde Ruiz Soler\./.test(await pg.textContent('#persona-rk')));
  assert.deepStrictEqual([api.putsProg.length, api.puts.length], [0, 0], 'buscar y mirar no escribe nada');
  // a 320 px nada se corta
  for (const w of [320, 390]) {
    await pg.setViewportSize({ width: w, height: 900 });
    assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `el apartado desborda a ${w} px`);
    assert.strictEqual(await pg.evaluate(() => [...document.querySelectorAll('#paso-nombres *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)), true, `algo del apartado se sale a ${w} px`);
  }
  await pg.setViewportSize({ width: 1000, height: 1100 });
  bien('la ficha lista un campeonato tras otro y el ranking, cada uno con cómo sale ahora; mirar no escribe nada; a 320 y 390 px no desborda ni corta nada');

  // En el torneo B sale «Maty Ruiz»: se pide «como lo manda la Federación». El ranking y los otros campeonatos no se tocan.
  const antesB = api.json('web', `datos/${B.torneo.id}/actual.json`), antesA = api.json('web', `datos/${A.torneo.id}/actual.json`), antesRk = api.json('web', `datos/${RK.torneo.id}/actual.json`), antesIx = api.json('web', 'datos/indice.json');
  const opciones = await pg.locator(`${fila(B.torneo.id)}-sel option`).allInnerTexts();
  assert.deepStrictEqual(opciones, ['Como se apuntó: Maty Ruiz', 'Como lo manda la Federación: Matilde Ruiz Soler', 'Escribir otro']);
  await pg.selectOption(`${fila(B.torneo.id)}-sel`, 'fed');
  let n0 = api.puts.length;
  await pg.click(`${fila(B.torneo.id)} button:has-text("Guardar")`);
  await hecho(pg, 'en «Torneo B de Ejemplo» sale como Matilde Ruiz Soler');
  const rutas = rutasPuestas(api, n0);
  assert.deepStrictEqual(rutas.sort(), [`datos/${B.torneo.id}/actual.json`, `datos/${B.torneo.id}/jornada_01.json`], 'solo se reescriben los archivos de ESE campeonato: ' + JSON.stringify(rutas));
  for (const f of ['actual', 'jornada_01']) {
    const j = api.json('web', `datos/${B.torneo.id}/${f}.json`), p = j.participantes[0];
    assert.deepStrictEqual([p.j1_nombre, p.j1_apellido1, p.j1_apellido2], ['Matilde', 'Ruiz', 'Soler'], f);
    const { participantes: _a, ...resto } = j, { participantes: _b, ...restoAntes } = antesB;
    assert.deepStrictEqual(resto, restoAntes, `${f}: resultados, jornadas y fechas «publicado» como estaban`);
    assert.deepStrictEqual(j.participantes.slice(1), antesB.participantes.slice(1), 'las otras parejas no cambian');
    assert.strictEqual(p.j2_nombre, 'Pepe');
  }
  assert.deepStrictEqual(api.json('web', `datos/${A.torneo.id}/actual.json`), antesA, 'el campeonato A no se toca');
  assert.deepStrictEqual(api.json('web', `datos/${RK.torneo.id}/actual.json`), antesRk, 'el ranking no se toca');
  assert.deepStrictEqual(api.json('web', 'datos/indice.json'), antesIx, 'indice.json no se toca');
  let d = nombresDe(api), per = d.personas[cM];
  assert.deepStrictEqual(per.nom.t[B.torneo.id], { de: { n: 'Maty', a: 'Ruiz' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } });
  assert(!per.nom.rk, 'el nombre del ranking no se ha tocado');
  assert.deepStrictEqual(api.enClaro, [], 'nada sube sin cifrar');
  assert(/Matilde Ruiz Soler/.test(await pg.textContent(fila(B.torneo.id))) && await pg.locator(`${fila(B.torneo.id)}-sel`).inputValue() === 'fed');
  bien('en el campeonato B pasa de «Maty Ruiz» a «Matilde Ruiz Soler» (sus dos archivos, nada más: resultados, jornadas, fechas y las otras parejas igual); el campeonato A, el ranking y indice.json no se tocan; queda guardado qué traía y cómo sale');

  // El ranking, por separado
  await pg.selectOption('#persona-rk-sel', 'otro');
  await pg.fill('#persona-rk-otro-n', 'Matilde'); await pg.fill('#persona-rk-otro-a', 'Ruiz'); await pg.fill('#persona-rk-otro-a2', 'Solé');
  n0 = api.puts.length;
  await pg.click('#persona-rk button:has-text("Guardar")');
  await hecho(pg, 'en el ranking sale como Matilde Ruiz Solé');
  const rk = api.json('web', `datos/${RK.torneo.id}/actual.json`);
  assert.deepStrictEqual([rk.ranking[0].nombre, rk.ranking[0].apellido1, rk.ranking[0].apellido2, rk.ranking[0].codigo, rk.publicado, rk.version], ['Matilde', 'Ruiz', 'Solé', cM, RK.publicado, '1.6']);
  assert.deepStrictEqual(rk.ranking.slice(1), antesRk.ranking.slice(1), 'las otras filas igual');
  assert.deepStrictEqual(rutasPuestas(api, n0), [`datos/${RK.torneo.id}/actual.json`], 'solo se reescribe el ranking');
  const pB = api.json('web', `datos/${B.torneo.id}/actual.json`).participantes[0];
  assert.strictEqual(pB.j1_apellido2, 'Soler', 'el campeonato B sigue con «Soler»: cada sitio por separado');
  per = nombresDe(api).personas[cM];
  assert.deepStrictEqual(per.nom.rk, { de: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Solé' } });
  assert(per.nom.t[B.torneo.id], 'lo del campeonato B sigue guardado');
  bien('el nombre del ranking se cambia aparte («Solé» solo ahí; el campeonato B sigue con «Soler»); el ranking conserva su código, versión y fecha «publicado»');

  // Dejar el campeonato B como se apuntó otra vez: vuelve el nombre y se olvida la corrección
  await pg.selectOption(`${fila(B.torneo.id)}-sel`, 'orig');
  await pg.click(`${fila(B.torneo.id)} button:has-text("Guardar")`);
  await hecho(pg, 'en «Torneo B de Ejemplo» sale como Maty Ruiz');
  const p0 = api.json('web', `datos/${B.torneo.id}/actual.json`).participantes[0];
  assert.deepStrictEqual([p0.j1_nombre, p0.j1_apellido1, p0.j1_apellido2], ['Maty', 'Ruiz', undefined]);
  assert(!nombresDe(api).personas[cM].nom.t, 'ya no hay corrección para ese campeonato');
  bien('«Como se apuntó» devuelve «Maty Ruiz» y borra la corrección guardada');

  // Si se corta a medias, «Reintentar» termina sin repetir ni estropear nada
  await pg.selectOption(`${fila(B.torneo.id)}-sel`, 'otro');
  await pg.fill(`${fila(B.torneo.id)}-otro-n`, 'Matilde'); await pg.fill(`${fila(B.torneo.id)}-otro-a`, 'Ruiz S.'); await pg.fill(`${fila(B.torneo.id)}-otro-a2`, '');
  api.fallar = (m, clave, ruta) => (m === 'PUT' && clave === 'web' && ruta === `datos/${B.torneo.id}/actual.json` ? 500 : null);
  await pg.click(`${fila(B.torneo.id)} button:has-text("Guardar")`);
  await pg.waitForSelector('#nombres-reintento button:text-is("Reintentar")', { timeout: 60000 }); await sinEspera(pg);
  assert(/✖/.test(await pg.textContent('#nombres-registro')), await pg.textContent('#nombres-registro'));
  assert.strictEqual(api.json('web', `datos/${B.torneo.id}/jornada_01.json`).participantes[0].j1_apellido1, 'Ruiz S.', 'jornada_01.json ya cambió');
  assert.strictEqual(api.json('web', `datos/${B.torneo.id}/actual.json`).participantes[0].j1_apellido1, 'Ruiz', 'actual.json aún no');
  api.fallar = null;
  await pg.click('#nombres-reintento button:text-is("Reintentar")');
  await hecho(pg, 'sale como Matilde Ruiz S.');
  assert.strictEqual(api.json('web', `datos/${B.torneo.id}/actual.json`).participantes[0].j1_apellido1, 'Ruiz S.', 'el reintento terminó el archivo que faltaba');
  assert.deepStrictEqual(nombresDe(api).personas[cM].nom.t[B.torneo.id], { de: { n: 'Maty', a: 'Ruiz' }, a: { n: 'Matilde', a: 'Ruiz S.' } });
  assert.deepStrictEqual(e1.errores, []);
  assert.deepStrictEqual(await pg.evaluate(() => window.__csp), [], 'sin avisos de la política de seguridad');
  bien('si se corta al escribir el último archivo del campeonato, «Reintentar» termina solo lo que faltaba');
  // un nombre que no vale no se guarda
  await pg.selectOption(`${fila(B.torneo.id)}-sel`, 'otro');
  await pg.fill(`${fila(B.torneo.id)}-otro-n`, 'Mat1lde');
  n0 = api.puts.length;
  await pg.click(`${fila(B.torneo.id)} button:has-text("Guardar")`);
  assert(/Falta el nombre, o lleva cifras/.test(await pg.textContent('#persona-aviso')));
  assert.strictEqual(api.puts.length, n0);
  bien('un nombre con cifras no se guarda y lo dice');
  await e1.ctx.close();

  /* ============ 2. La licencia ============ */
  console.log('Licencia');
  const e2 = await escenario([A, B]);
  await abrir(e2.pg); await buscar(e2.pg, 'matilde');
  await e2.pg.fill('#persona-lic-actual', '925'); await e2.pg.fill('#persona-lic-anterior', '0900');
  await e2.pg.click('#persona-lics button:has-text("Guardar las licencias")');
  await hecho(e2.pg, 'Licencias guardadas');
  assert.deepStrictEqual(nombresDe(e2.api).personas[e2.cM].lic, { actual: 925, anterior: 900 });
  const r2 = e2.api.json('web', `datos/${e2.RK.torneo.id}/actual.json`);
  assert.deepStrictEqual([r2.ranking[0].licencia, r2.ranking[0].licencia_ant, r2.ranking[0].nombre, r2.ranking[0].codigo, r2.publicado], ['46/ 0925', '46/ 0900', 'Matilde', e2.cM, e2.RK.publicado]);
  assert.deepStrictEqual(e2.api.json('web', `datos/${A.torneo.id}/actual.json`), A, 'los campeonatos no llevan licencias: no se tocan');
  assert(!/46\/ 09(25|00)/.test(JSON.stringify(e2.api.json('web', 'datos/personas.json'))), 'personas.json no lleva licencias');
  await e2.pg.fill('#persona-lic-actual', '92x');
  const n2 = e2.api.puts.length;
  await e2.pg.click('#persona-lics button:has-text("Guardar las licencias")');
  assert(/solo cifras/.test(await e2.pg.textContent('#persona-aviso')));
  assert.strictEqual(e2.api.puts.length, n2);
  bien('la licencia corregida se guarda en el archivo privado y sale en la fila del ranking («46/ 0925»); no va a los campeonatos ni a personas.json; una licencia con letras no se guarda');
  await e2.ctx.close();

  /* ============ 3. Unir y separar; el código viejo sigue valiendo ============ */
  console.log('Unir y separar');
  const e3 = await escenario([A, B, C], { ranking: false });
  await abrir(e3.pg);
  const cod3 = (t) => { const x = NM.listaPersonas(nombresDe(e3.api), null).find((y) => y.nombre === t); return x && x.cod; };
  const pepe = cod3('Pepe Gil'), tomas = cod3('Tomás Gil');
  assert(P.esCodigo(pepe) && P.esCodigo(tomas) && pepe !== tomas);
  const pj0 = personasDe(e3.api);
  assert.strictEqual(pj0.torneos[C.torneo.id]['1'][1], tomas);
  await buscar(e3.pg, 'tomás');
  assert.strictEqual(await ficha(e3.pg), tomas);
  // dos personas de la lista no se unen nunca
  await buscar(e3.pg, 'matilde');
  await e3.pg.fill('#persona-unir-buscar', 'mora'); await e3.pg.click('#persona-unir button:has-text("Buscar")');
  await e3.pg.click('#persona-unir-lista button.boton');
  assert(/no se pueden unir/.test(await e3.pg.textContent('#persona-unir-no')));
  assert.strictEqual(await e3.pg.locator('#persona-unir-confirmar button:has-text("Unirlas")').count(), 0);
  bien('dos personas de la lista del ranking (Matilde y Lola) no se pueden unir: lo dice y no ofrece el botón');
  // Tomás y Pepe Gil sí
  await buscar(e3.pg, 'tomás');
  await e3.pg.fill('#persona-unir-buscar', 'pepe'); await e3.pg.click('#persona-unir button:has-text("Buscar")');
  await e3.pg.click('#persona-unir-lista button.boton');
  assert(/Esta ficha: Tomás Gil.*«Torneo C de Ejemplo».*La otra: Pepe Gil.*«Torneo B de Ejemplo»/.test(await e3.pg.textContent('#persona-unir-confirmar')), 'distingue a las dos por sus campeonatos: ' + await e3.pg.textContent('#persona-unir-confirmar'));
  await sinCodigos(e3.pg, e3.api, 'unir, antes de confirmar');
  let n3 = e3.api.puts.length;
  await e3.pg.click('#persona-unir-confirmar button:has-text("Unirlas")');
  await hecho(e3.pg, 'ahora es una sola persona');
  await sinCodigos(e3.pg, e3.api, 'unidas');
  let d3 = nombresDe(e3.api), pj3 = personasDe(e3.api);
  assert.strictEqual(NM.codigoVigente(d3, tomas), tomas, 'queda el código de quien se abrió');
  assert.strictEqual(NM.codigoVigente(d3, pepe), tomas, 'el otro pasa a alias');
  assert(!d3.personas[pepe] && d3.personas[tomas].alias.includes(pepe));
  assert.deepStrictEqual([pj3.torneos[A.torneo.id]['1'][1], pj3.torneos[B.torneo.id]['1'][1], pj3.torneos[C.torneo.id]['1'][1], pj3.torneos[C.torneo.id]['2'][0]], [tomas, tomas, tomas, tomas], 'los tres campeonatos con un solo código');
  assert.strictEqual(P.resolver(pj3, pepe), tomas, 'un «Soy yo» guardado con el código viejo resuelve por alias al vigente');
  assert.strictEqual(P.resolver(pj3, tomas), tomas);
  assert(!/Pepe|Tomás|Gil/.test(JSON.stringify(pj3)), 'personas.json sigue sin nombres');
  assert(!rutasPuestas(e3.api, n3).some((r) => /actual\.json|jornada/.test(r)), 'unir no toca los archivos de los campeonatos: ' + rutasPuestas(e3.api, n3));
  bien('Tomás Gil y Pepe Gil, unidos: un solo código en los tres campeonatos; el código viejo queda como alias y sigue resolviendo (lo que guardó alguien con «Soy yo» sigue valiendo); los campeonatos no se reescriben');
  // en la web, la persona unida sale en una sola tarjeta
  const pub = await e3.ctx.newPage();
  await pub.goto(`${base}/index.html?d=datos/_prueba`); await pub.waitForSelector('.tarjeta');
  await pub.fill('#buscar', 'gil'); await pub.waitForTimeout(500); await pub.waitForSelector('.persona h3', { timeout: 5000 });
  const hs = (await pub.locator('#resultados .persona h3').allInnerTexts()).map((x) => x.trim()).filter((x) => /Pepe|Tomás/.test(x));
  assert.strictEqual(hs.length, 1, 'Pepe y Tomás Gil, ya unidos, salen en una sola tarjeta: ' + JSON.stringify(hs));
  await pub.close();
  bien('en la web, la persona unida sale en una sola tarjeta');
  // separar a «Tomás Gil» de «Pepe Gil»
  await buscar(e3.pg, P.mostrar(tomas));
  assert.strictEqual(await e3.pg.locator('#persona-separar > .nom-op input[type=checkbox]').count(), 2, 'dos nombres: «Pepe Gil» y «Tomás Gil»');
  assert(!(await e3.pg.locator('#persona-separar-boton').isEnabled()));
  await e3.pg.check('#persona-sep-0'); await e3.pg.check('#persona-sep-1');
  assert(/al menos uno/.test(await e3.pg.textContent('#persona-sep-aviso')) && !(await e3.pg.locator('#persona-separar-boton').isEnabled()), 'no se pueden marcar todos');
  const etiquetas = await e3.pg.locator('#persona-separar > .nom-op label').allInnerTexts();
  const iTomas = etiquetas.findIndex((x) => /Tomás Gil/.test(x));
  await e3.pg.uncheck('#persona-sep-' + (1 - iTomas));
  assert.strictEqual(d3.personas[tomas].alias.slice(-1)[0], pepe);
  assert(/Soy yo/.test(await e3.pg.textContent('#persona-sep-soyyo')), 'se explica sin enseñar códigos');
  assert.strictEqual(await e3.pg.locator('#persona-separar input[type=checkbox]').count(), 2, 'solo las casillas de los nombres');
  await sinCodigos(e3.pg, e3.api, 'separar, antes');
  await e3.pg.click('#persona-separar-boton');
  await hecho(e3.pg, 'son ahora otra persona');
  d3 = nombresDe(e3.api); pj3 = personasDe(e3.api);
  const nuevo = pj3.torneos[C.torneo.id]['1'][1];
  assert(P.esCodigo(nuevo) && nuevo !== tomas && nuevo !== pepe, 'código nuevo para lo separado');
  assert.deepStrictEqual([pj3.torneos[A.torneo.id]['1'][1], pj3.torneos[B.torneo.id]['1'][1], pj3.torneos[C.torneo.id]['2'][0]], [tomas, tomas, tomas], 'lo que no se separó conserva su código');
  assert(NM.listaPersonas(d3, null).find((x) => x.cod === nuevo).nombres.includes('Tomás Gil'));
  assert.strictEqual(NM.codigoVigente(d3, pepe), nuevo, 'el código que se unió se fue con la persona nueva: un «Soy yo» antiguo marca a esa, no a la que conserva el código');
  assert.strictEqual(P.resolver(pj3, pepe), nuevo, 'y personas.json (que reescribe su mapa de alias entero) lo dice igual');
  assert.strictEqual(P.resolver(pj3, nuevo), nuevo);
  assert(!/Pepe|Tomás|Gil/.test(JSON.stringify(pj3)));
  assert.deepStrictEqual(e3.errores, []);
  await sinCodigos(e3.pg, e3.api, 'separadas');
  bien('separar «Tomás Gil»: pasa a una persona nueva con código nuevo en el campeonato C; lo demás conserva su código y el código que se unió se va con la persona nueva (sin preguntar); no se puede dejar la persona sin ningún nombre');
  await e3.ctx.close();

  /* ============ 4. Un archivo nuevo que no coincide con lo guardado ============ */
  console.log('Un archivo nuevo frente a lo guardado');
  const W = 'torneo-c-de-ejemplo-2026-12-05';
  const corr = [{ op: 'forma', cod: 'J0001', t: 'Maty Ruiz', n: 'Maty', a: 'Ruiz', c: 'Torneo C de Ejemplo', f: '2026-12-05', w: W, u: 5, q: 1 },
    { op: 'nombre', cod: null, en: W, de: { n: 'Maty', a: 'Ruiz' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }];
  const e4 = await escenario([A], { ranking: false });
  // el archivo de nombres con el campeonato C ya publicado como «Maty Ruiz» y corregido a «Matilde Ruiz Soler»
  { let d = nombresDe(e4.api); d = NM.aplicar(d, [corr[0]]); const cod = NM.codigoDeJ(d, 'J0001'); d = NM.aplicar(d, [{ ...corr[1], cod }]); e4.api.poner('prog', RUTA, NM.aTexto(d)); e4.cod = cod; }
  assert.deepStrictEqual(NM.correccionDe(nombresDe(e4.api), W, 5, 1), { cod: e4.cod, de: { n: 'Maty', a: 'Ruiz' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } });
  await abrir(e4.pg);
  const subir = async (pg, f) => { await pg.setInputFiles('#archivo', f); await pg.waitForSelector('#formato-seguir:not([disabled])', { timeout: 60000 }); await pg.click('#formato-seguir'); await pg.waitForSelector('#revision .resumen', { timeout: 60000 }); await sinEspera(pg); };
  // Matilde es J0001; los demás, no federados o ya conocidos: se confirma lo propuesto y se elige lo que falte
  const identificarTodos = async (pg) => {
    const masivo = pg.locator('button', { hasText: /^Confirmar (las \d+ propuestas recordadas|la propuesta recordada)$/ });
    if (await masivo.count()) await masivo.first().click();
    for (let k = 0; k < 6 && await pg.locator('.pend').count(); k++) {
      const p = pg.locator('.pend').first(), clave = await p.getAttribute('data-clave');
      if (clave === 'A:5:1') await p.locator('select').selectOption('J0001'); else await p.locator('button:has-text("No federado")').first().click();
    }
    assert.strictEqual(await pg.locator('.pend').count(), 0);
  };
  const marcar = async (pg) => { for (const c of await pg.locator('li.confirma input[type=checkbox]').all()) await c.check(); };      // la partida ya estaba publicada: se confirma la sustitución
  // (a) el archivo trae lo mismo que traía entonces: sale ya corregido, sin preguntar
  await subir(e4.pg, pdf('Torneo C de Ejemplo', '05/12/2026', filasPdf('Maty Ruiz - Pau Vidal Soler', 'Lola Mora Pons - Pepe Gil', 'Eloy Sanz - Rosa Gil'), 'c1'));
  await identificarTodos(e4.pg);
  await e4.pg.waitForSelector('.nom-tarjeta[data-cod="J0001"]');
  const tj = e4.pg.locator('.nom-tarjeta[data-cod="J0001"]');
  assert.strictEqual(await e4.pg.locator('[id="nom-conflicto-A:5:1"]').count(), 0, 'no hay aviso: el archivo trae lo mismo que entonces');
  assert(/Matilde Ruiz Soler/.test(await tj.textContent()) && !(await tj.locator('input[name="nom-pag-A:5:1"][value=""]').isChecked()), 'la corrección guardada sale marcada: ' + await tj.textContent());
  await e4.pg.click('#publicar');
  await e4.pg.waitForSelector('#registro:has-text("Guardado como borrador"), #registro:has-text("Publicado")', { timeout: 30000 });
  const sale = (api) => api.puts.filter((x) => x.clave === 'web' || x.clave === 'borr').map((x) => x.ruta).filter((r) => new RegExp(W).test(r));
  const jb = e4.api.json(e4.api.repos.borr.has(`datos/${W}/jornada_07.json`) ? 'borr' : 'web', `datos/${W}/jornada_07.json`);
  assert.deepStrictEqual([jb.participantes.find((x) => x.id === 5).j1_nombre, jb.participantes.find((x) => x.id === 5).j1_apellido2], ['Matilde', 'Soler'], 'a la web llega el nombre corregido: ' + sale(e4.api));
  assert.deepStrictEqual(NM.correccionDe(nombresDe(e4.api), W, 5, 1).a, { n: 'Matilde', a: 'Ruiz', a2: 'Soler' }, 'la corrección sigue guardada');
  bien('si el archivo trae lo mismo que traía entonces («Maty Ruiz»), sale ya con lo guardado («Matilde Ruiz Soler») marcado en la tarjeta, sin preguntar, y a la web llega corregido');
  // (b) el archivo trae otro nombre del que tenía: aviso y elección; mientras no elija, sale el del archivo y no se pisa lo guardado
  await abrir(e4.pg);
  await subir(e4.pg, pdf('Torneo C de Ejemplo', '05/12/2026', filasPdf('Maty R. - Pau Vidal Soler', 'Lola Mora Pons - Pepe Gil', 'Eloy Sanz - Rosa Gil'), 'c2'));
  await identificarTodos(e4.pg);
  await e4.pg.waitForSelector('[id="nom-conflicto-A:5:1"]');
  const av = await e4.pg.textContent('[id="nom-conflicto-A:5:1"]');
  assert(/tenías guardado que saliera como «Matilde Ruiz Soler»/.test(av) && /antes «Maty Ruiz»/.test(av) && /Mientras no elijas, sale el del archivo y no se toca lo guardado/.test(av), av);
  assert(await e4.pg.locator('.nom-tarjeta[data-cod="J0001"] input[name="nom-pag-A:5:1"][value=""]').isChecked(), 'por defecto, el del archivo');
  const antesOps = JSON.stringify(nombresDe(e4.api).personas[e4.cod].nom);
  assert(!/guardar cómo sale/.test(await e4.pg.textContent('#nombres-plan-texto')), 'sin elegir no se anota nada de lo elegido');
  await marcar(e4.pg);
  await e4.pg.click('#publicar');
  await e4.pg.waitForSelector('#registro:has-text("Guardado como borrador"), #registro:has-text("Publicado")', { timeout: 30000 });
  assert.strictEqual(JSON.stringify(nombresDe(e4.api).personas[e4.cod].nom), antesOps, 'lo guardado sigue como estaba: no se pisa en silencio');
  bien('si el archivo trae otro nombre del que tenía («Maty R.»), avisa con lo guardado y lo que traía antes, deja elegir y, mientras no se elija, sale el del archivo y lo guardado no se toca');
  // (c) elegir lo guardado: se aplica y se anota qué trae ahora el archivo
  await abrir(e4.pg);
  await subir(e4.pg, pdf('Torneo C de Ejemplo', '05/12/2026', filasPdf('Maty R. - Pau Vidal Soler', 'Lola Mora Pons - Pepe Gil', 'Eloy Sanz - Rosa Gil'), 'c3'));
  await identificarTodos(e4.pg);
  await e4.pg.waitForSelector('[id="nom-conflicto-A:5:1"]');
  const guardada = e4.pg.locator('.nom-tarjeta[data-cod="J0001"] .nom-op').filter({ hasText: 'el que guardaste para este torneo' });
  assert(/^Matilde Ruiz Soler · el que guardaste para este torneo, Ranking/.test(await guardada.locator('label').textContent()), 'el guardado es una sola línea, con sus etiquetas: ' + await guardada.locator('label').textContent());
  await guardada.locator('input[name="nom-pag-A:5:1"]').check();
  assert(/Se guarda cómo sale/.test(await e4.pg.textContent('#nombres-plan-texto')), await e4.pg.textContent('#nombres-plan-texto'));
  await marcar(e4.pg);
  await e4.pg.click('#publicar');
  await e4.pg.waitForSelector('#registro:has-text("Guardado como borrador"), #registro:has-text("Publicado")', { timeout: 30000 });
  const c3 = NM.correccionDe(nombresDe(e4.api), W, 5, 1);
  assert.deepStrictEqual([c3.de, c3.a], [{ n: 'Maty', a: 'R.' }, { n: 'Matilde', a: 'Ruiz', a2: 'Soler' }], 'ahora anota que el archivo traía «Maty R.»');
  const jb3 = e4.api.json(e4.api.repos.borr.has(`datos/${W}/jornada_07.json`) ? 'borr' : 'web', `datos/${W}/jornada_07.json`);
  assert.strictEqual(jb3.participantes.find((x) => x.id === 5).j1_apellido2, 'Soler');
  bien('al elegir «el que guardaste», sale ese en la página y se anota qué trae ahora el archivo: la próxima vez ya coincide y se aplica solo');
  assert.deepStrictEqual(e4.errores, []);
  await e4.ctx.close();

  /* ============ 5. Un Excel del ranking frente al nombre guardado para el ranking ============ */
  console.log('Un Excel del ranking frente a lo guardado');
  const e5 = await escenario([A], { ranking: false });
  { let d = nombresDe(e5.api); const cod = NM.codigoDeJ(d, 'J0001'); d = NM.aplicar(d, [{ op: 'nombre', cod, en: 'rk', de: { n: 'Maty', a: 'Ruiz', a2: 'Soler' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }]); e5.api.poner('prog', RUTA, NM.aTexto(d)); e5.cod = cod; }
  await abrir(e5.pg);
  const publicarRk = async (pg) => { await pg.click('#publicar'); await pg.waitForSelector('#registro:has-text("Guardado como borrador"), #registro:has-text("Publicado")', { timeout: 30000 }); await sinEspera(pg); };
  const rkPublicado = (api) => (api.json('borr', 'datos/ranking-ejemplo/actual.json') || api.json('web', 'datos/ranking-ejemplo/actual.json')).ranking[0];
  // (a) el Excel trae lo mismo que traía entonces: sale con lo guardado, sin preguntar
  await e5.pg.setInputFiles('#archivo', excelRanking([['Maty', 'Ruiz', '46/ 0921'], ['Pau', 'Vidal', '46/ 0922'], ['Lola', 'Mora', '46/ 0923'], ['Eloy', 'Sanz', '46/ 0924']], 'rk1'));
  await e5.pg.waitForSelector('#nombres-ranking', { timeout: 60000 }); await sinEspera(e5.pg);
  assert.strictEqual(await e5.pg.locator('#nombres-ranking-conflictos').count(), 0, 'sin aviso');
  await publicarRk(e5.pg);
  assert.deepStrictEqual([rkPublicado(e5.api).nombre, rkPublicado(e5.api).apellido2], ['Matilde', 'Soler']);
  bien('un Excel del ranking que trae lo mismo que traía cuando corregiste el nombre sale ya con lo guardado, sin preguntar');
  // (b) trae otro nombre: aviso y elección; por defecto sale el del Excel y lo guardado no se toca
  await abrir(e5.pg);
  await e5.pg.setInputFiles('#archivo', excelRanking([['Mati', 'Ruiz', '46/ 0921'], ['Pau', 'Vidal', '46/ 0922'], ['Lola', 'Mora', '46/ 0923'], ['Eloy', 'Sanz', '46/ 0924']], 'rk2'));
  await e5.pg.waitForSelector('#nombres-ranking-conflictos', { timeout: 60000 }); await sinEspera(e5.pg);
  assert(/En el Excel: «Mati Ruiz Soler»\. Guardado: «Matilde Ruiz Soler» \(el Excel traía «Maty Ruiz Soler»\)/.test(await e5.pg.textContent('#nombres-ranking-conflictos')), await e5.pg.textContent('#nombres-ranking-conflictos'));
  const antesRk5 = JSON.stringify(nombresDe(e5.api).personas[e5.cod].nom);
  await publicarRk(e5.pg);
  assert.strictEqual(rkPublicado(e5.api).nombre, 'Mati', 'sin elegir sale el del Excel');
  assert.strictEqual(JSON.stringify(nombresDe(e5.api).personas[e5.cod].nom), antesRk5, 'y lo guardado no se toca');
  bien('si el Excel trae otro nombre, avisa con los dos y lo que traía antes; mientras no se elija sale el del Excel y lo guardado no se toca (nunca se pisa en silencio)');
  // (c) se elige lo guardado
  await abrir(e5.pg);
  await e5.pg.setInputFiles('#archivo', excelRanking([['Mati', 'Ruiz', '46/ 0921'], ['Pau', 'Vidal', '46/ 0922'], ['Lola', 'Mora', '46/ 0923'], ['Eloy', 'Sanz', '46/ 0924']], 'rk3'));
  await e5.pg.waitForSelector('#nombres-ranking-conflictos', { timeout: 60000 }); await sinEspera(e5.pg);
  await e5.pg.selectOption('#nombres-ranking-conflictos select', 'corr');
  assert(/Se guarda cómo sale cada persona/.test(await e5.pg.textContent('#nombres-plan-texto')));
  await publicarRk(e5.pg);
  assert.strictEqual(rkPublicado(e5.api).nombre, 'Matilde');
  assert.deepStrictEqual(nombresDe(e5.api).personas[e5.cod].nom.rk, { de: { n: 'Mati', a: 'Ruiz', a2: 'Soler' }, a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }, 'se anota qué trae ahora el Excel');
  bien('al elegir «el que guardaste» sale ese en el ranking y se anota qué trae ahora el Excel, para que la próxima vez coincida');
  assert.deepStrictEqual(e5.errores, []);
  await e5.ctx.close();
  console.log(`\n${ok} bloques bien.`);
  await b.close();
})().catch((e) => { console.error('FALLA:', e); process.exit(1); });
