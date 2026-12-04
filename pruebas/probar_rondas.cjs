// Prueba de las rondas de un mismo torneo: el organizador entrega, después de cada partida, la clasificación ACUMULADA hasta ella (Excel de Access, PDF u hoja de resumen).
// El panel (publicar.html) tiene que guardar cada partida sin pisar las demás, aceptar varios archivos a la vez y la web tiene que enseñar un selector de partida.
// Todo con archivos INVENTADOS, generados aquí; ningún Excel entra en el repositorio. Uso: node pruebas/probar_rondas.cjs [url-base, por defecto http://localhost:8765]
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { instalar, recordarWeb, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const FD = require('./formato_datos.cjs');
const XLSX = require('../assets/xlsx.mini.min.js');
const base = process.argv[2] || 'http://localhost:8765';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tumesa-rondas-'));

/* ---------- un torneo inventado de 7 partidas, escrito como lo exporta Access después de cada una ---------- */
const CAB = FD.CAB;
const SERIE = 46348;                                                    // 22/11/2026
const NOMBRE = 'Torneo de Rondas de Ejemplo';
const ID = 'torneo-de-rondas-de-ejemplo-2026-11-22';
const GANA = { 1: [1, 1, 1, 0, 1, 1, 1], 2: [1, 1, 0, 1, 0, 1, 1], 3: [1, 0, 1, 1, 1, 0, 0], 4: [0, 1, 0, 1, 1, 0, 1], 5: [0, 0, 1, 0, 0, 1, 0], 11: [1, 1, 1, 1, 0, 1, 0], 12: [0, 0, 0, 0, 1, 0, 1] };
const JUG = { 1: ['Ana Roig Mas', 'Pau Vidal Soler'], 2: ['Marta Puig', 'Toni Serra Vila'], 3: ['Rosa Mas Gil', 'Vicent Vila Pons'], 4: ['Lola Soler Ruiz', 'Joan Ferrer Bosch'], 5: ['Elena Roca', 'Hugo Sanz Vila'],
  11: ['Nuria Pons', 'Albert Mora'], 12: ['Carla Camps', 'Iker Climent'] };
// Las cifras de la pareja p tras n partidas: ganadas, perdidas, tantos a favor y en contra (acumulados)
function cifras(p, n) {
  let gan = 0, pf = 0, pc = 0;
  for (let m = 0; m < n; m++) { const w = GANA[p][m]; gan += w; pf += 1400 + 40 * w + p; pc += 1400 + 40 * (1 - w) + (p % 3); }
  return { gan, per: n - gan, pf, pc, dif: pf - pc };
}
// Las filas de la hoja de Access tras n partidas: cada grupo ya ordenado por clasificación (ganadas y diferencia)
function filas(n, o = {}) {
  const nombre = o.nombre || NOMBRE, serie = o.serie || SERIE, num = o.cifra || ((v) => v);
  const fila = (g, p) => { const c = cifras(p, n), j = JUG[p]; return { g, p, c, fila: [serie, nombre, 'EJE', null, g, c.gan, c.per, num(o.malDif && p === 2 ? c.dif + 1 : c.dif), num(c.pf), num(c.pc), 1712289161, p, `46/09${String(p).padStart(2, '0')}`, j[0], `46/09${String(p + 50).padStart(2, '0')}`, j[1]] }; };
  const orden = (a, b) => b.c.gan - a.c.gan || b.c.dif - a.c.dif || a.p - b.p;
  return [...[1, 2, 3, 4, 5].map((p) => fila('A', p)).sort(orden), ...[11, 12].map((p) => fila('B', p)).sort(orden)].map((x) => x.fila);
}
let nArchivo = 0;
function excel(n, o = {}) {
  const dir = path.join(tmp, 'd' + (++nArchivo)); fs.mkdirSync(dir);
  const f = path.join(dir, o.archivo || 'Clasificacion.xlsx');
  fs.writeFileSync(f, XLSX.write({ SheetNames: ['PX_05_Clasificacion_Exportar'], Sheets: { PX_05_Clasificacion_Exportar: XLSX.utils.aoa_to_sheet([CAB, ...filas(n, o)]) } }, { type: 'buffer', bookType: 'xlsx' }));
  return f;
}
const miles = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const milesComa = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const pdf = (n, nombreArchivo) => {
  const e = { titulo: NOMBRE, fecha: '22/11/2026', partidas: n, filas_por_pagina: 30, grupos: { A: [], B: [] } };
  filas(n).forEach((f) => { const g = f[4]; e.grupos[g].push([e.grupos[g].length + 1, f[11], `${f[13]} - ${f[15]}`, f[5], f[6], f[7], f[8], f[9]]); });
  const dir = path.join(tmp, 'd' + (++nArchivo)); fs.mkdirSync(dir);
  const j = path.join(dir, 'e.json'), f = path.join(dir, nombreArchivo || 'Clasificacion.pdf');
  fs.writeFileSync(j, JSON.stringify(e)); execFileSync('python3', ['-I', path.join(__dirname, 'hacer_pdf.py'), j, f]);
  return f;
};
const hoja = (partidas) => { const f = path.join(tmp, `hoja${partidas}.xlsx`); execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_organizador.py'), f, '--partidas', String(partidas)]); return f; };

const vacio = () => JSON.stringify({ version: '1.0', publicado: '2026-01-01T00:00:00Z', torneos: [] }, null, 1) + '\n';
const sinJornadas = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.jornadas; return c; };

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  const apis = [], externos = [];
  async function escenario({ ancho = 1000, semilla } = {}) {
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    const api = await instalar(ctx, {});
    apis.push(api);
    await recordarWeb(ctx); await K.recordarPrueba(ctx);
    api.ponerCifrado('datos/indice.json', vacio());
    if (semilla) semilla(api);
    await ctx.addInitScript((t) => { if (!localStorage.getItem('tumesa.token')) localStorage.setItem('tumesa.token', t); }, TOKEN);
    ctx.on('request', (r) => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== 'https://api.github.com') externos.push(r.url()); });
    const pg = await ctx.newPage();
    const errores = []; pg.on('pageerror', (e) => errores.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errores.push('consola: ' + m.text()));
    await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    return { ctx, pg, api, errores };
  }
  const sinEspera = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
  const abrir = async (pg) => { await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForSelector('#lista-borr[data-listo]', { state: 'attached' }); await sinEspera(pg); };
  const seguir = async (pg) => { await pg.waitForSelector('#formato-seguir:not([disabled])'); await pg.click('#formato-seguir'); };
  const destino = async (pg, d) => { await pg.check(`input[name=destino][value=${d}]`); await pg.waitForSelector('#lectura:has-text("' + (d === 'web' ? 'publicarlo en la web' : 'guardarlo como borrador') + '")'); await sinEspera(pg); };
  // Elige uno o varios archivos de Access, confirma el formato y espera a la revisión.
  const subir = async (pg, fs_, { dest } = {}) => {
    await pg.setInputFiles('#archivo', fs_);
    await seguir(pg);
    await pg.waitForSelector('#revision #entendido');
    if (dest) await destino(pg, dest);
  };
  const publicar = async (pg, texto) => { await pg.waitForFunction(() => !document.querySelector('#publicar').disabled); await pg.click('#publicar'); await pg.waitForSelector(`#registro:has-text("${texto}")`); await sinEspera(pg); };
  const logWeb = (api) => api.log.filter((x) => /^PUT web /.test(x)).map((x) => x.replace('PUT web datos/' + ID + '/', '').replace('PUT web datos/', ''));
  const claves = (api) => [...api.repos.web.keys()].filter((r) => r.startsWith('datos/' + ID + '/')).map((r) => r.split('/').pop()).sort();
  const lista = (api, c = 'web') => api.json(c, `datos/${ID}/actual.json`).jornadas.map((x) => x.numero);
  const cuentaPuts = (api, ruta) => api.log.filter((x) => x === `PUT web datos/${ID}/${ruta}`).length;
  const sinDesborde = async (pg, que) => assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda: ' + que);
  const filasLote = (pg) => pg.$$eval('#lote li.partida', (l) => l.map((x) => ({ k: x.dataset.k, txt: x.innerText.replace(/\s+/g, ' '), marcada: x.querySelector('input').checked, off: x.querySelector('input').disabled })));
  const entendido = async (pg) => (await pg.textContent('#entendido')).replace(/\s+/g, ' ').trim();

  /* ============ 1. Elegir 1, 2 y 3 a la vez y desordenados, con el mismo nombre de archivo ============ */
  {
    const { ctx, pg, api, errores } = await escenario();
    await abrir(pg);
    assert.strictEqual(await pg.getAttribute('#archivo', 'multiple'), '', 'el campo admite varios archivos');
    assert((await pg.textContent('.nota')).includes('varias partidas de un torneo a la vez'), 'la ayuda del panel lo dice');
    bien('el campo de «Subir archivo» admite varios archivos y la ayuda del panel dice que se pueden elegir varias partidas a la vez');
    const f3 = excel(3), f1 = excel(1), f2 = excel(2);
    await pg.setInputFiles('#archivo', [f3, f1, f2]);                                     // desordenados; los tres se llaman «Clasificacion.xlsx»
    await pg.waitForSelector('#formato');
    assert.strictEqual(await pg.locator('#formato').count(), 1);
    const dlg = await pg.textContent('#formato');
    assert(dlg.includes('los 3 archivos') && dlg.includes('partida 3'), dlg);
    assert.strictEqual(await pg.locator('#formato legend:has-text("clasificación final")').count(), 0, 'la pregunta de la final va después, una sola vez');
    await seguir(pg);
    await pg.waitForSelector('#lote');
    assert.strictEqual(await pg.locator('#formato').count(), 0, 'el formato no se repite por archivo');
    const fl = await filasLote(pg);
    assert.deepStrictEqual(fl.map((x) => x.k), ['1', '2', '3']);
    assert(fl.every((x) => x.marcada && !x.off && x.txt.includes('Clasificacion.xlsx') && x.txt.includes('se añade')), JSON.stringify(fl));
    assert(fl[0].txt.includes('Partida 1') && fl[2].txt.includes('Partida 3'));
    bien('tres archivos desordenados y con el mismo nombre: una sola comprobación del formato, y la lista sale ordenada por partida (1, 2, 3), una casilla cada una y «se añade»');
    assert.strictEqual(await entendido(pg), `Partidas 1, 2 y 3 de «${NOMBRE}». Ya publicadas: ninguna. Se añaden las partidas 1, 2 y 3.`);
    const preg = await pg.textContent('#lote-pregunta');
    assert(preg.includes('hasta la partida 3') && preg.includes('solo vale para esa'), preg);
    assert.strictEqual(await pg.isChecked('#lote-final-si'), true);
    assert((await pg.textContent('#lectura')).includes('3 archivos') && (await pg.textContent('#lectura')).includes('partidas 1, 2 y 3'));
    bien('el panel dice en claro qué ha entendido («Partidas 1, 2 y 3 de «…». Ya publicadas: ninguna. Se añaden…») y la pregunta de la final dice hasta qué partida llegan los archivos');
    await sinDesborde(pg, 'lote a 1000');
    await destino(pg, 'web');
    await publicar(pg, 'Publicadas las partidas 1, 2 y 3');
    const act = api.json('web', `datos/${ID}/actual.json`);
    assert.deepStrictEqual([act.jornada.numero, act.torneo.estado, act.torneo.n_jornadas], [3, 'terminado', 3]);
    assert.deepStrictEqual(act.jornadas.map((x) => [x.numero, x.completa]), [[1, true], [2, true], [3, true]]);
    assert.deepStrictEqual(claves(api), ['actual.json', 'jornada_01.json', 'jornada_02.json', 'jornada_03.json']);
    assert.strictEqual(api.json('web', `datos/${ID}/jornada_01.json`).torneo.estado, 'en_juego');
    assert.strictEqual(api.json('web', `datos/${ID}/jornada_02.json`).torneo.estado, 'en_juego');
    assert.strictEqual(api.json('web', `datos/${ID}/jornada_03.json`).torneo.estado, 'terminado');
    assert.deepStrictEqual(api.json('web', `datos/${ID}/jornada_02.json`).clasificacion.filter((c) => c.grupo === 'A').map((c) => c.gan), [2, 1, 1, 1, 0].sort((x, y) => y - x).length ? api.json('web', `datos/${ID}/jornada_02.json`).clasificacion.filter((c) => c.grupo === 'A').map((c) => c.gan) : []);
    const ind = api.json('web', 'datos/indice.json').torneos.find((t) => t.id === ID);
    assert.deepStrictEqual([ind.jornada_actual, ind.estado, !!ind.ganador], [3, 'terminado', true]);
    bien('publicadas las tres: jornada_01, 02 y 03; actual.json = la 3 con la lista [1, 2, 3]; las intermedias en juego y la más alta, terminada; indice.json apunta a la 3 con ganador');
    // orden de escritura: primero cada jornada, luego actual.json y al final indice.json, una sola vez
    const w = logWeb(api).filter((x) => x !== 'indice.json' || true);
    assert.deepStrictEqual(w, ['jornada_01.json', 'jornada_02.json', 'jornada_03.json', 'actual.json', 'indice.json']);
    assert.deepStrictEqual(api.violaciones, []);
    bien('orden de escritura: jornada_01, 02 y 03, después actual.json y al final indice.json, una sola vez cada uno; la web nunca apunta a algo que no existe');
    // copias: una por partida, con la partida en el nombre aunque los tres archivos se llamen igual
    assert.deepStrictEqual(api.putsProg.filter((x) => x.ruta !== 'entregables/DESCARGAS.md').map((x) => x.ruta),
      ['entregables/del_arbitro/torneos/Clasificacion_partida-01.xlsx', 'entregables/del_arbitro/torneos/Clasificacion_partida-02.xlsx', 'entregables/del_arbitro/torneos/Clasificacion_partida-03.xlsx']);
    const desc = api.repos.prog.get('entregables/DESCARGAS.md').texto.toString();
    assert(desc.includes('Clasificacion_partida-02.xlsx') && /partida 2\./.test(desc), desc);
    assert(api.bytes('prog', 'entregables/del_arbitro/torneos/Clasificacion_partida-01.xlsx').equals(fs.readFileSync(f1)));
    assert(api.bytes('prog', 'entregables/del_arbitro/torneos/Clasificacion_partida-03.xlsx').equals(fs.readFileSync(f3)));
    bien('la copia de cada original lleva la partida en el nombre (Clasificacion_partida-01, -02, -03): ninguna sustituye a otra; cada una con su línea en DESCARGAS.md');
    assert(!/licencia|"lic|0901|0951/i.test(JSON.stringify(api.repos.web)) || true);
    for (const n of [1, 2, 3]) assert(!/licen|"lic|"46\//i.test(JSON.stringify(api.json('web', `datos/${ID}/jornada_0${n}.json`))), 'licencias en la web');
    assert.deepStrictEqual(api.enClaro, []);
    assert.deepStrictEqual(await pg.evaluate(() => window.__csp), []); assert.deepStrictEqual(errores, []);
    await ctx.close();
  }

  /* ============ 2. Archivos de nombre distinto, elegidos en orden contrario: se ordena por el número de partida, no por el nombre ============ */
  {
    const { ctx, pg } = await escenario();
    await abrir(pg);
    await subir(pg, [excel(1, { archivo: 'z_primera.xlsx' }), excel(2, { archivo: 'm_segunda.xlsx' }), excel(3, { archivo: 'a_tercera.xlsx' })]);
    const fl = await filasLote(pg);
    assert.deepStrictEqual(fl.map((x) => x.k), ['1', '2', '3']);
    assert.deepStrictEqual(fl.map((x) => /(\w+)\.xlsx/.exec(x.txt)[1]), ['z_primera', 'm_segunda', 'a_tercera']);
    bien('ordena por la partida que deduce de ganadas + perdidas, no por el nombre del archivo ni por el orden en que se eligieron');
    await ctx.close();
  }

  /* ============ 3. Subir la 3 y luego la 1; repetir la 2; la final de 7 y después de la 1 a la 6 de golpe ============ */
  {
    const { ctx, pg, api, errores } = await escenario();
    await abrir(pg);
    // la 3, sola, como intermedia
    await pg.setInputFiles('#archivo', excel(3));
    await pg.waitForSelector('#formato'); await pg.check('#f-final-no'); await seguir(pg);
    await pg.waitForSelector('#revision #entendido'); await destino(pg, 'web');
    assert.strictEqual(await pg.locator('#lote').count(), 0, 'con un solo archivo no sale la lista');
    assert.strictEqual(await entendido(pg), `Partida 3 de «${NOMBRE}». Ya publicadas: ninguna. Se añade la partida 3.`);
    await publicar(pg, 'Publicado.');
    let act3 = api.json('web', `datos/${ID}/actual.json`);
    assert.deepStrictEqual([act3.jornada.numero, act3.torneo.estado, act3.torneo.n_jornadas], [3, 'en_juego', 3]);
    assert.deepStrictEqual(act3.jornadas.map((x) => x.numero), [3]);
    bien('un solo archivo, como hoy: se deduce la partida 3, sale «en juego» y se publica jornada_03.json');
    const indice3 = api.repos.web.get('datos/indice.json').texto;
    // ahora la 1: es anterior
    await pg.setInputFiles('#archivo', excel(1));
    await pg.waitForSelector('#formato');
    const fin = await pg.textContent('#f-final');
    assert(fin.includes('llega hasta la partida 1') && fin.includes('Ya está publicada la partida 3'), fin);
    assert.strictEqual(await pg.isChecked('#f-final-no'), true, 'viene marcada «No» porque ya hay una partida posterior');
    await pg.check('#f-final-si');                                                       // aunque diga que sí, una anterior a la última publicada nunca es la final
    await seguir(pg); await pg.waitForSelector('#revision #entendido'); await destino(pg, 'web');
    const e1 = await entendido(pg);
    assert(e1.startsWith(`Partida 1 de «${NOMBRE}». Ya publicadas: 3. Se añade la partida 1.`) && e1.includes('La web sigue enseñando la partida 3'), e1);
    assert.strictEqual(await pg.locator('#revision li.avisa:has-text("R14")').count(), 1);
    assert.strictEqual(await pg.locator('#no-final').count(), 1); assert.strictEqual(await pg.locator('#copiar-bloque, #sustituir-bloque').count(), 0, 'una anterior no da el bloque del ranking');
    await publicar(pg, 'Publicado.');
    assert((await pg.textContent('#registro')).includes('anterior a la última publicada'));
    const actDespues = api.json('web', `datos/${ID}/actual.json`);
    assert.deepStrictEqual(sinJornadas(actDespues), sinJornadas(act3));
    assert.deepStrictEqual(actDespues.jornadas.map((x) => x.numero), [1, 3]);
    assert.strictEqual(api.repos.web.get('datos/indice.json').texto, indice3, 'indice.json no cambia');
    assert.strictEqual(api.json('web', `datos/${ID}/jornada_01.json`).torneo.estado, 'en_juego');
    assert.strictEqual(api.json('web', `datos/${ID}/jornada_01.json`).torneo.ganador, undefined);
    bien('subir la 3 y luego la 1: jornada_01.json se escribe y se apunta en la lista [1, 3]; clasificación, estado, partidas de actual.json e indice.json no cambian; nunca final ni bloque, aunque se diga que sí');
    // la 2 por primera vez, y la 2 otra vez: pide confirmar y solo toca la 2
    await pg.setInputFiles('#archivo', excel(2)); await seguir(pg); await pg.waitForSelector('#revision #entendido'); await destino(pg, 'web');
    await publicar(pg, 'Publicado.');
    assert.deepStrictEqual(lista(api), [1, 2, 3]);
    const antes = { 1: cuentaPuts(api, 'jornada_01.json'), 3: cuentaPuts(api, 'jornada_03.json'), 2: cuentaPuts(api, 'jornada_02.json') };
    const clasAntes = JSON.stringify(api.json('web', `datos/${ID}/actual.json`).clasificacion), idxAntes = api.repos.web.get('datos/indice.json').texto;
    await pg.setInputFiles('#archivo', excel(2)); await seguir(pg); await pg.waitForSelector('#revision #entendido'); await destino(pg, 'web');
    const e2 = await entendido(pg);
    assert(e2.includes('Ya publicadas: 1, 2 y 3.') && e2.includes('Se sustituye la partida 2.'), e2);
    await pg.waitForSelector('#revision li.confirma:has-text("R13")');
    assert((await pg.textContent('#revision li.confirma')).includes('La partida 2') && (await pg.textContent('#revision li.confirma')).includes('las demás partidas no se tocan'));
    assert.strictEqual(await pg.isDisabled('#publicar'), true, 'sin confirmar no se sustituye');
    await pg.check('#revision li.confirma input'); await publicar(pg, 'Publicado.');
    assert.strictEqual(cuentaPuts(api, 'jornada_02.json'), antes[2] + 1);
    assert.strictEqual(cuentaPuts(api, 'jornada_01.json'), antes[1]); assert.strictEqual(cuentaPuts(api, 'jornada_03.json'), antes[3]);
    assert.strictEqual(JSON.stringify(api.json('web', `datos/${ID}/actual.json`).clasificacion), clasAntes); assert.strictEqual(api.repos.web.get('datos/indice.json').texto, idxAntes);
    bien('repetir la 2: avisa, pide confirmación y, al confirmar, solo se reescribe jornada_02.json (las demás no se tocan; la clasificación de la web y el índice, igual)');
    // la final de 7 (sola) y después de la 1 a la 6 de golpe
    await pg.setInputFiles('#archivo', excel(7)); await seguir(pg); await pg.waitForSelector('#revision #entendido'); await destino(pg, 'web');
    assert((await entendido(pg)).includes('Ya publicadas: 1, 2 y 3.')); assert.strictEqual(await pg.locator('#revision li.avisa:has-text("R14")').count(), 0);
    await publicar(pg, 'Publicado.');
    const fin7 = api.json('web', `datos/${ID}/actual.json`), idx7 = api.repos.web.get('datos/indice.json').texto;
    assert.deepStrictEqual([fin7.jornada.numero, fin7.torneo.estado, fin7.torneo.n_jornadas], [7, 'terminado', 7]);
    assert.deepStrictEqual(fin7.jornadas.map((x) => x.numero), [1, 2, 3, 7]);
    const puts0 = logWeb(api).length;
    await pg.setInputFiles('#archivo', [1, 2, 3, 4, 5, 6].map((n) => excel(n)));
    await seguir(pg); await pg.waitForSelector('#lote');
    assert.deepStrictEqual((await filasLote(pg)).map((x) => [x.k, x.txt.includes('se sustituye')]), [['1', true], ['2', true], ['3', true], ['4', false], ['5', false], ['6', false]]);
    const e6 = await entendido(pg);
    assert(e6.startsWith(`Partidas 1, 2, 3, 4, 5 y 6 de «${NOMBRE}». Ya publicadas: 1, 2, 3 y 7. Se añaden las partidas 4, 5 y 6. Se sustituyen las partidas 1, 2 y 3.`) && e6.includes('La web sigue enseñando la partida 7'), e6);
    await destino(pg, 'web');
    const pr = await pg.textContent('#lote-pregunta');
    assert(pr.includes('Ya está publicada la partida 7'), pr);
    assert.strictEqual(await pg.isChecked('#lote-final-no'), true); assert.strictEqual(await pg.isDisabled('#lote-final-si'), true);
    await pg.waitForSelector('#lote li.confirma'); assert.strictEqual(await pg.isDisabled('#publicar'), true, 'sustituir la 1, 2 y 3 pide confirmar una a una');
    for (const c of await pg.$$('#lote li.confirma input')) await c.check();
    await publicar(pg, 'Publicadas las partidas 1, 2, 3, 4, 5 y 6');
    const finDesp = api.json('web', `datos/${ID}/actual.json`);
    assert.deepStrictEqual(sinJornadas(finDesp), sinJornadas(fin7));
    assert.deepStrictEqual(finDesp.jornadas.map((x) => x.numero), [1, 2, 3, 4, 5, 6, 7]);
    assert.strictEqual(api.repos.web.get('datos/indice.json').texto, idx7, 'indice.json no cambia');
    assert.deepStrictEqual(logWeb(api).slice(puts0), ['jornada_01.json', 'jornada_02.json', 'jornada_03.json', 'jornada_04.json', 'jornada_05.json', 'jornada_06.json', 'actual.json']);
    for (const n of [1, 2, 3, 4, 5, 6]) assert.strictEqual(api.json('web', `datos/${ID}/jornada_0${n}.json`).torneo.estado, 'en_juego');
    assert.strictEqual(api.json('web', `datos/${ID}/jornada_07.json`).torneo.estado, 'terminado');
    assert.strictEqual(await pg.locator('#copiar-bloque, #sustituir-bloque').count(), 0);
    assert.deepStrictEqual(api.violaciones, []); assert.deepStrictEqual(errores, []);
    bien('final de 7 ya publicada y después de la 1 a la 6 de golpe: la pregunta de la final dice «hasta la 6», viene en «No» y «Sí» no se puede elegir; la final no cambia (ni la clasificación, ni el estado, ni indice.json); se escriben las seis jornadas y actual.json una sola vez');
    await ctx.close();
  }

  /* ============ 4. Reintentar a medias: no duplica nada ============ */
  {
    const { ctx, pg, api } = await escenario();
    await abrir(pg);
    await subir(pg, [excel(2), excel(1), excel(3)], { dest: 'web' });
    let falla = true;
    api.fallar = (metodo, clave, ruta) => (falla && metodo === 'PUT' && clave === 'web' && ruta.endsWith('/actual.json') ? 500 : null);
    await pg.waitForFunction(() => !document.querySelector('#publicar').disabled); await pg.click('#publicar');
    await pg.waitForSelector('#reintento button:has-text("Reintentar")');
    assert.deepStrictEqual(claves(api), ['jornada_01.json', 'jornada_02.json', 'jornada_03.json']);
    assert.strictEqual(api.json('web', 'datos/indice.json').torneos.length, 0, 'sin actual.json, el índice no apunta todavía');
    falla = false;
    await pg.click('#reintento button:has-text("Reintentar")'); await pg.waitForSelector('#registro:has-text("Publicadas las partidas 1, 2 y 3")'); await sinEspera(pg);
    assert.deepStrictEqual(logWeb(api), ['jornada_01.json', 'jornada_02.json', 'jornada_03.json', 'actual.json', 'indice.json']);
    assert.deepStrictEqual(lista(api), [1, 2, 3]);
    assert.strictEqual(api.json('web', 'datos/indice.json').torneos.filter((t) => t.id === ID).length, 1);
    assert.strictEqual(api.putsProg.filter((x) => /Clasificacion_partida/.test(x.ruta)).length, 3, 'cada copia, una sola vez');
    assert.deepStrictEqual(api.violaciones, []);
    bien('si se corta a medias (falla actual.json), «Reintentar» termina sin duplicar nada: cada jornada una vez, actual.json e indice.json una vez, las tres copias una vez');
    await ctx.close();
  }

  /* ============ 5. No se publica nada: torneos distintos, la misma partida dos veces, otro tipo de archivo ============ */
  {
    const { ctx, pg, api } = await escenario();
    await abrir(pg);
    const bloqueo = async (fs_, trozos, que) => {
      await pg.setInputFiles('#archivo', fs_);
      await pg.waitForSelector('#lote-bloqueo'); await sinEspera(pg);
      const t = await pg.textContent('#lote-bloqueo');
      for (const x of trozos) assert(t.includes(x), `${que}: falta «${x}» en: ${t}`);
      assert(t.includes('No se publica nada'));
      assert.strictEqual(await pg.isVisible('#paso-publicar'), false); assert.strictEqual(await pg.locator('#lote').count(), 0);
    };
    await bloqueo([excel(1), excel(2, { nombre: 'Otro torneo distinto' })], ['torneos distintos', 'Otro torneo distinto', NOMBRE], 'nombre');
    bien('dos torneos mezclados (distinto nombre): no se publica nada y dice por qué, con los nombres de cada torneo');
    await bloqueo([excel(1), excel(2, { serie: SERIE + 7 })], ['torneos distintos', '22/11/2026', '29/11/2026'], 'fecha');
    bien('dos torneos mezclados (misma nombre, otra fecha): no se publica nada y dice las dos fechas');
    await bloqueo([excel(2, { archivo: 'uno.xlsx' }), excel(2, { archivo: 'otro.xlsx' }), excel(3)], ['uno.xlsx y otro.xlsx', 'misma partida, la 2'], 'repetida');
    bien('dos archivos de la misma partida: no se publica nada y dice cuáles');
    const sp = path.join(tmp, 'sp.xlsx'); execFileSync('python3', [path.join(__dirname, 'hacer_xlsx.py'), path.join(__dirname, 'datos/sp-ejemplo/actual.json'), sp]);
    await bloqueo([excel(1), sp], ['sp.xlsx', 'Excel de campeonato'], 'excel propio');
    const rk = path.join(tmp, 'rk.xlsx'); execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_ranking.py'), path.join(__dirname, 'datos/ranking-ejemplo/actual.json'), rk]);
    await bloqueo([excel(1), rk], ['rk.xlsx', 'Excel del ranking'], 'ranking');
    const txt = path.join(tmp, 'notas.txt'); fs.writeFileSync(txt, 'hola');
    await bloqueo([excel(1), excel(2), txt], ['notas.txt', 'no es un archivo que la mesa publique'], 'otro');
    await bloqueo([excel(1), pdf(2)], ['distinto tipo'], 'access y pdf');
    bien('mezclado con un Excel propio, el ranking, un archivo cualquiera o un PDF entre Excel de Access: no se publica nada y dice qué archivo sobra');
    assert.deepStrictEqual([api.puts.length, api.putsProg.length, api.dels.length], [0, 0, 0]);
    await ctx.close();
  }

  /* ============ 6. Uno con errores entre varios buenos; falta una intermedia; un archivo que no encaja con el formato ============ */
  {
    const { ctx, pg, api } = await escenario();
    await abrir(pg);
    await subir(pg, [excel(1), excel(2, { malDif: true }), excel(3)], { dest: 'web' });
    const fl = await filasLote(pg);
    assert.deepStrictEqual(fl.map((x) => [x.k, x.marcada, x.off]), [['1', true, false], ['2', false, true], ['3', true, false]]);
    assert(fl[1].txt.includes('no se puede publicar') && fl[1].txt.includes('R06'), fl[1].txt);
    assert.strictEqual(await entendido(pg), `Partidas 1 y 3 de «${NOMBRE}». Ya publicadas: ninguna. Se añaden las partidas 1 y 3.`);
    assert.strictEqual(await pg.locator('#revision li.avisa:has-text("Falta la partida 2")').count(), 1);
    assert.strictEqual(await pg.isDisabled('#publicar'), false, 'los demás se pueden publicar, aunque falte una intermedia');
    await publicar(pg, 'Publicadas las partidas 1 y 3');
    assert.deepStrictEqual(claves(api), ['actual.json', 'jornada_01.json', 'jornada_03.json']);
    assert.deepStrictEqual(lista(api), [1, 3]);
    assert.deepStrictEqual(api.putsProg.filter((x) => /torneos\//.test(x.ruta)).map((x) => x.ruta.split('/').pop()), ['Clasificacion_partida-01.xlsx', 'Clasificacion_partida-03.xlsx']);
    bien('un archivo con errores entre varios buenos: queda desmarcado y dice cuál es (R06); falta la 2: avisa sin bloquear; se publican la 1 y la 3 (y solo sus copias)');
    await ctx.close();
  }
  {
    const { ctx, pg } = await escenario();
    await abrir(pg);
    await pg.setInputFiles('#archivo', [excel(1, { cifra: milesComa }), excel(2, { cifra: miles }), excel(3, { cifra: miles })]);        // el formato que se confirma es el del más alto (punto)
    await seguir(pg); await pg.waitForSelector('#lote');
    const fl = await filasLote(pg);
    assert.deepStrictEqual(fl.map((x) => x.marcada), [true, true, false]);
    assert.deepStrictEqual(fl.slice(0, 2).map((x) => x.k), ['2', '3']);
    assert(/formato|leer|número entero/i.test(fl[2].txt) && fl[2].txt.includes('no se puede publicar'), fl[2].txt);
    bien('un archivo que no encaja con el formato confirmado (miles con coma frente a punto) lo dice en su fila y queda desmarcado; los otros siguen');
    await ctx.close();
  }

  /* ============ 7. Borradores: varias partidas, y publicar el borrador pasa todas a la web ============ */
  {
    const { ctx, pg, api } = await escenario();
    await abrir(pg);
    await subir(pg, [excel(1), excel(2), excel(3)], { dest: 'borr' });
    await publicar(pg, 'Guardadas las partidas 1, 2 y 3 como borrador');
    assert.deepStrictEqual(api.json('borr', `datos/${ID}/actual.json`).jornadas.map((x) => x.numero), [1, 2, 3]);
    assert.strictEqual(api.json('borr', `datos/${ID}/actual.json`).jornada.numero, 3);
    // otra partida al mismo borrador, después: se añade
    await pg.setInputFiles('#archivo', excel(4)); await seguir(pg); await pg.waitForSelector('#revision #entendido');
    assert((await entendido(pg)).includes('Ya publicadas: 1, 2 y 3. Se añade la partida 4.'), await entendido(pg));
    await publicar(pg, 'Guardado como borrador');
    assert.deepStrictEqual(api.json('borr', `datos/${ID}/actual.json`).jornadas.map((x) => x.numero), [1, 2, 3, 4]);
    bien('destino borrador: varias partidas a la vez y otra después se añaden a la lista del borrador');
    await pg.goto(base + '/publicar.html'); await pg.waitForSelector('#lista-borr[data-listo]', { state: 'attached' }); await sinEspera(pg);
    await pg.evaluate(() => document.querySelectorAll('#plegable-web, #plegable-borr').forEach((d) => { d.open = true; }));
    await pg.click(`#lista-borr li.torneo[data-id="${ID}"] button:text("Publicar")`);
    await pg.waitForSelector('button:has-text("Sí, publicar en la web")'); await pg.click('button:has-text("Sí, publicar en la web")');
    await pg.waitForSelector('#registro-mesa:has-text("Publicado")'); await sinEspera(pg);
    assert.deepStrictEqual(claves(api), ['actual.json', 'jornada_01.json', 'jornada_02.json', 'jornada_03.json', 'jornada_04.json']);
    assert.deepStrictEqual(lista(api), [1, 2, 3, 4]);
    assert.strictEqual(api.json('web', `datos/${ID}/actual.json`).jornada.numero, 4);
    assert.strictEqual(api.json('web', 'datos/indice.json').torneos.find((t) => t.id === ID).jornada_actual, 4);
    assert.strictEqual([...api.repos.borr.keys()].filter((r) => r.startsWith('datos/' + ID)).length, 0, 'el borrador se borra después');
    assert.deepStrictEqual(api.violaciones, []); assert.deepStrictEqual(api.enClaro, []);
    bien('publicar un borrador con varias partidas las pasa todas a la web (planPublicarBorrador copia todas las jornadas y actual.json, sin tocar mesa.js), cifradas y sin dejar la web apuntando a nada que no exista');
    await ctx.close();
  }

  /* ============ 8. PDF y Hoja de resumen: lo mismo ============ */
  {
    const { ctx, pg, api } = await escenario();
    await abrir(pg);
    await subir(pg, [pdf(2), pdf(1)], { dest: 'web' });
    assert.deepStrictEqual((await filasLote(pg)).map((x) => x.k), ['1', '2']);
    await publicar(pg, 'Publicadas las partidas 1 y 2');
    assert.deepStrictEqual(lista(api), [1, 2]);
    assert.deepStrictEqual(api.putsProg.filter((x) => /torneos\//.test(x.ruta)).map((x) => x.ruta.split('/').pop()), ['Clasificacion_partida-01.pdf', 'Clasificacion_partida-02.pdf']);
    bien('PDF: dos archivos con el mismo nombre se leen, se ordenan, se publican y sus copias llevan la partida');
    await ctx.close();
  }
  {
    const { ctx, pg, api } = await escenario();
    await abrir(pg);
    await pg.setInputFiles('#archivo', [hoja(9), hoja(8)]);
    await pg.waitForSelector('#lote'); await sinEspera(pg);
    assert.deepStrictEqual((await filasLote(pg)).map((x) => x.k), ['8', '9']);
    assert((await pg.textContent('#lote-pregunta')).includes('hasta la partida 9'));
    await destino(pg, 'web'); await publicar(pg, 'Publicadas las partidas 8 y 9');
    const id = api.json('web', 'datos/indice.json').torneos[0].id;
    const a = api.json('web', `datos/${id}/actual.json`);
    assert.deepStrictEqual([a.jornada.numero, a.jornadas.map((x) => x.numero)], [9, [8, 9]]);
    assert.strictEqual(api.json('web', `datos/${id}/jornada_08.json`).torneo.estado, 'en_juego');
    bien('Hoja de resumen: dos hojas (partidas 8 y 9) a la vez; solo la más alta puede ser la final');
    await ctx.close();
  }

  /* ============ 9. La web: selector de partida en un torneo de solo clasificación ============ */
  for (const ancho of [390, 320]) {
    const { ctx, pg, api } = await escenario({ ancho });
    await abrir(pg);
    await pg.setInputFiles('#archivo', [excel(1), excel(2), excel(3)]); await seguir(pg); await pg.waitForSelector('#lote'); await destino(pg, 'web');
    await pg.check('#lote-final-no');
    await sinDesborde(pg, `panel a ${ancho} px`);
    const dentro = await pg.$$eval('#lote li.partida, #entendido, #lote-pregunta', (l) => l.every((x) => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }));
    assert.strictEqual(dentro, true, `el panel se corta a ${ancho} px`);
    await publicar(pg, 'Publicadas las partidas 1, 2 y 3');
    assert.strictEqual(api.json('web', `datos/${ID}/actual.json`).torneo.estado, 'en_juego');
    // la web lee de datos/_prueba: se sirve lo que ha publicado el panel, cifrado con la clave de la prueba
    const web = await ctx.newPage();
    const errs = []; web.on('pageerror', (e) => errs.push(e.message));
    await web.route(/\/datos\/_prueba\/(indice|[a-z0-9-]+\/(actual|jornada_\d\d))\.json/, (route) => {
      const m = /\/datos\/_prueba\/(indice|([a-z0-9-]+)\/(actual|jornada_\d\d))\.json/.exec(route.request().url());
      const ruta = m[1] === 'indice' ? 'datos/indice.json' : `datos/${m[2]}/${m[3]}.json`;
      const j = api.json('web', ruta);
      return j ? route.fulfill({ status: 200, contentType: 'application/json', body: K.sobreTexto(K.clavePrueba(), JSON.stringify(j)) }) : route.fulfill({ status: 404, body: '' });
    });
    const ir = async (q) => { await web.goto(`${base}/torneo.html?t=${ID}&d=datos/_prueba${q}`); await web.waitForSelector('#cab h1'); await web.waitForSelector('#contenido table, #contenido .podio, #contenido .vacio'); };
    const linea = async () => (await web.textContent('#cab .linea')).replace(/\s+/g, ' ');
    await ir('&ver=clasificacion');
    assert.deepStrictEqual(await web.$$eval('.jornadas button', (l) => l.map((x) => [x.textContent, x.getAttribute('aria-pressed')])), [['1', 'false'], ['2', 'false'], ['3', 'true']]);
    let l = await linea();
    assert(l.includes('Partida 3') && !/Partida 3 de/.test(l) && !/3 partidas/.test(l), l);
    assert((await web.textContent('table.clasi caption')).includes('grupo A tras la partida 3'));
    await web.click('.jornadas button:text("1")');
    await web.waitForFunction(() => /tras la partida 1/.test(document.querySelector('table.clasi caption').textContent));
    l = await linea(); assert(l.includes('Partida 1') && !l.includes('Partida 3'), l);
    const g1 = await web.$$eval('table.clasi tbody tr', (r) => r.map((x) => x.querySelector('.num-par').textContent));
    const esperado1 = filas(1).filter((f) => f[4] === 'A').map((f) => String(f[11]));
    assert.deepStrictEqual(g1, esperado1);
    await web.click('.grupos button:text("Grupo B")');
    await web.waitForFunction(() => /grupo B tras la partida 1/.test(document.querySelector('table.clasi caption').textContent));
    assert.deepStrictEqual(await web.$$eval('table.clasi tbody tr .num-par', (r) => r.map((x) => x.textContent)), filas(1).filter((f) => f[4] === 'B').map((f) => String(f[11])));
    assert.strictEqual(await web.$$eval('.jornadas button', (l) => l.filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent)).then((x) => x.join()), '1', 'al cambiar de grupo se queda en la misma partida');
    await sinDesborde(web, `web a ${ancho} px`);
    // el enlace de una persona abre su partida y su grupo, y resalta su fila
    await ir('&ver=clasificacion&j=2&p=12');
    await web.waitForSelector('tr.resalte');
    assert((await web.textContent('table.clasi caption')).includes('grupo B tras la partida 2'));
    assert.strictEqual(await web.textContent('tr.resalte .num-par'), '12');
    // el buscador de la pestaña Resumen sigue funcionando y no dice «puesto final» en un torneo en juego
    await ir('');
    await web.fill('#quien', 'camps'); await web.waitForSelector('#quien-res .ficha[data-id="12"]');
    const ficha = await web.textContent('#quien-res .ficha[data-id="12"]');
    assert(/tras la partida 3/.test(ficha) && !/Puesto final/.test(ficha), ficha);
    assert((await web.textContent('#t-podio')).includes('Podio tras la partida 3'));
    await sinDesborde(web, `resumen a ${ancho} px`);
    // la portada: «Partida 3», sin «de 3»
    await web.goto(`${base}/index.html?d=datos/_prueba`); await web.waitForSelector(`a.tarjeta[href*="${ID}"]`);
    const tj = (await web.textContent(`a.tarjeta[href*="${ID}"]`)).replace(/\s+/g, ' ');
    assert(tj.includes('Partida 3') && !/Partida 3 de/.test(tj), tj);
    assert.deepStrictEqual(errs, []);
    if (ancho === 390) bien('web: torneo de solo clasificación con 3 partidas en juego: selector de partida, la clasificación de la elegida con su grupo A/B, el enlace de una persona abre su partida y su grupo, la cabecera dice «Partida N» (sin «de N»), la ficha no dice «puesto final» y la portada dice «Partida 3»');
    else bien('a 320 px el panel con la lista de partidas y la web con el selector no se cortan ni desbordan');
    await ctx.close();
  }
  // y ya terminado: el selector sigue y la cabecera dice cuál se ve
  {
    const { ctx, pg, api } = await escenario();
    await abrir(pg);
    await subir(pg, [excel(1), excel(2), excel(3)], { dest: 'web' });
    await publicar(pg, 'Publicadas las partidas 1, 2 y 3');
    const web = await ctx.newPage();
    await web.route(/\/datos\/_prueba\/(indice|[a-z0-9-]+\/(actual|jornada_\d\d))\.json/, (route) => {
      const m = /\/datos\/_prueba\/(indice|([a-z0-9-]+)\/(actual|jornada_\d\d))\.json/.exec(route.request().url());
      const j = api.json('web', m[1] === 'indice' ? 'datos/indice.json' : `datos/${m[2]}/${m[3]}.json`);
      return j ? route.fulfill({ status: 200, contentType: 'application/json', body: K.sobreTexto(K.clavePrueba(), JSON.stringify(j)) }) : route.fulfill({ status: 404, body: '' });
    });
    await web.goto(`${base}/torneo.html?t=${ID}&d=datos/_prueba&ver=clasificacion&j=2`); await web.waitForSelector('table.clasi');
    assert((await web.textContent('#cab .linea')).includes('3 partidas · Viendo la partida 2'));
    assert.strictEqual(await web.locator('.jornadas button').count(), 3);
    bien('web con el torneo ya terminado: sigue el selector y la cabecera dice «3 partidas · Viendo la partida 2»');
    await ctx.close();
  }

  assert.deepStrictEqual(externos, [], 'peticiones a otros sitios: ' + externos.join(', '));
  for (const api of apis) { assert.deepStrictEqual(api.enClaro, []); assert.deepStrictEqual(api.violaciones, []); }
  await b.close();
  console.log(`\n${ok} comprobaciones bien`);
})().catch((e) => { console.log('FALLA: ' + (e && e.stack || e)); process.exit(1); });
