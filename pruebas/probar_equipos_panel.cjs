// Campeonato por equipos en la mesa de control, de punta a punta, con la API de GitHub simulada y un campeonato inventado:
// leer el Excel, borrador, publicar, corregir y volver a publicar la misma jornada, publicar la siguiente, ocultar, editar y eliminar.
// Uso: node pruebas/probar_equipos_panel.cjs [url-base, por defecto http://localhost:8765]
'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { instalar, recordarWeb, sembrar, TOKEN } = require('./api_simulada.cjs');
const K = require('./cripto_prueba.cjs');
const X = require('./equipos_ejemplo.cjs');
const P = require('../assets/persona.js'), NM = require('../assets/nombres.js');
const base = process.argv[2] || 'http://localhost:8765';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tumesa-equipos-'));

const AVISO = 'AVISO-INVENTADO-QUE-NO-SE-PUBLICA';
let n = 0;
const xlsx = (J, op) => {
  const c = path.join(tmp, ++n + '.json'), f = path.join(tmp, `equipos-${n}.xlsx`);
  fs.writeFileSync(c, JSON.stringify(X.valores(X.hoja(J, op))));
  execFileSync('python3', [path.join(__dirname, 'hacer_xlsx_equipos.py'), c, f]);
  return f;
};
const ID = 'equipos-inventado-2027', DIR = `datos/${ID}`;
const LIC = /(?<![0-9A-Za-z])9\d{4}(?![0-9A-Za-z])/;       // las licencias inventadas de equipos_ejemplo.cjs

// Un archivo de nombres con dos códigos unidos: si la mesa pasara por «códigos de persona», escribiría esos alias en datos/personas.json.
const [VIVO, VIEJO] = [P.nuevo(), P.nuevo()];
const NOMBRES = { version: 2, jugadores: {}, no_federados: [], personas: { [VIVO]: { nf: 1, alias: [VIEJO] } } };
const RUTA_NOMBRES = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
const vacio = () => JSON.stringify({ version: '1.0', publicado: '2026-01-01T00:00:00Z', torneos: [] }, null, 1) + '\n';

(async () => {
  assert(!NM.leer(NM.aTexto(NOMBRES)).error, NM.leer(NM.aTexto(NOMBRES)).error);
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  const fugas = [], abiertos = [];

  async function escenario({ sinClave = false, semilla } = {}) {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, locale: 'es-ES' });
    const api = await instalar(ctx, { sinClave });
    if (!sinClave) await recordarWeb(ctx);
    if (!sinClave) api.ponerCifrado('datos/indice.json', vacio());
    api.poner('prog', 'entregables/DESCARGAS.md', '# Descargas\n\n## Torneos\n');
    api.poner('prog', RUTA_NOMBRES, NM.aTexto(NOMBRES));
    if (semilla) semilla(api);
    await ctx.addInitScript((t) => localStorage.setItem('tumesa.token', t), TOKEN);
    const pg = await ctx.newPage(), r = { ctx, pg, api, errores: [], consola: [] };
    pg.on('pageerror', (e) => r.errores.push(e.message));
    pg.on('console', (m) => { r.consola.push(m.text()); if (/Content Security Policy|Refused to/i.test(m.text())) r.errores.push(m.text()); });
    await pg.goto(base + '/publicar.html');
    await listo(pg);
    abiertos.push(r);
    return r;
  }
  const listo = async (pg) => { await pg.waitForSelector('#lista-web[data-listo]', { state: 'attached' }); await pg.waitForSelector('#lista-borr[data-listo]', { state: 'attached' }); await quieto(pg); };
  const quieto = (pg) => pg.waitForFunction(() => !document.body.dataset.espera, null, { timeout: 30000 });
  const subir = async (pg, f) => { await pg.setInputFiles('#archivo', []); await pg.setInputFiles('#archivo', f); await pg.waitForSelector('#revision .resumen, #lectura .nota.caja', { state: 'visible' }); await quieto(pg); };
  // Las licencias no salen en ninguna parte de la pantalla (texto, atributos, dirección, consola).
  const sinLicencias = async (r, donde) => {
    const t = await r.pg.evaluate(() => [location.href, document.title, document.documentElement.outerHTML, document.body.innerText, ...[...document.querySelectorAll('input, textarea')].map((e) => e.value)].join('\n'));
    for (const x of [t, r.consola.join('\n')]) { const m = LIC.exec(x); if (m) fugas.push(`${donde}: …${x.slice(Math.max(0, m.index - 60), m.index + 20)}…`); }
  };
  const marcarTodo = async (pg) => { for (const c of await pg.$$('#revision li.confirma input[type=checkbox]')) await c.check(); };
  const publicar = async (pg, espera) => { await pg.click('#publicar'); await pg.waitForSelector(`#registro:has-text("${espera}")`); await quieto(pg); };
  const abrirListas = (pg) => pg.evaluate(() => document.querySelectorAll('#plegable-web, #plegable-borr').forEach((d) => { d.open = true; }));
  const boton = (pg, lista, texto) => pg.click(`#lista-${lista} li.torneo[data-id="${ID}"] button:text-is("${texto}")`);
  // Nada de lo publicado ni de los borradores lleva los avisos, y la web no recibe nada sin cifrar.
  const limpio = (api, donde) => {
    for (const clave of ['web', 'borr']) for (const ruta of api.rutas(clave)) assert(!String(api.bytes(clave, ruta)).includes(AVISO), `${donde}: un aviso en ${clave}:${ruta}`);
    assert.deepStrictEqual([api.enClaro, api.violaciones], [[], []], donde);
    assert(![...api.log].some((l) => l.includes('personas.json')), `${donde}: se ha escrito personas.json: ${api.log.filter((l) => l.includes('personas'))}`);
    assert(!api.repos.web.has('datos/personas.json'));
  };
  const jornadaDe = (api, clave) => api.json(clave, `${DIR}/actual.json`);
  const decididas = (j) => j.encuentros.reduce((s, x) => s + x.mesas.filter((m) => m.ganador).length, 0);

  const AVISOS = [{ codigo: 'licencia_desconocida', ronda: 1, equipo: 1, mesa: 2, lic: '99999', texto: AVISO }];
  const J1a = X.campeonato({ n: 8, jugadas: 3 });
  const J1b = X.campeonato({ n: 8, jugadas: 3 }); J1b.encuentros[0].mesas[0] = { ...J1b.encuentros[0].mesas[0], ganador: 'v', tantos: [120, 350] }; X.sumar(J1b);
  const J1c = X.campeonato({ n: 8, jugadas: 5 });
  const J2 = X.campeonato({ n: 8, jugadas: 7, sinJugar: 1 });

  /* 1. Leer, borrador y publicar el borrador */
  const r = await escenario();
  const { pg, api } = r;
  {
    await subir(pg, xlsx(J1a, { avisos: AVISOS }));
    const t = await pg.textContent('#paso-revision');
    assert(/CAMPEONATO POR EQUIPOS INVENTADO/.test(t) && /1 de 3/.test(t) && /84/.test(t) && /mesas con resultado/.test(t) && /8/.test(t), t);
    assert(t.includes(AVISO) && /solo se ven aquí/i.test(t) && /Peña Alerce/.test(t), 'los avisos se ven en el panel');
    await sinLicencias(r, 'revisión');
    assert.strictEqual(await pg.isChecked('input[name=destino][value=borr]'), true);
    assert.strictEqual(await pg.isDisabled('#publicar'), true, 'E13 sin confirmar');
    await marcarTodo(pg);
    await publicar(pg, 'Guardado como borrador');
    assert.deepStrictEqual(api.rutas('borr'), [`${DIR}/actual.json`, `${DIR}/jornada_01.json`, 'datos/indice.json']);
    assert.strictEqual(jornadaDe(api, 'borr').torneo.tipo, 'equipos');
    assert.deepStrictEqual(api.json('borr', 'datos/indice.json').torneos[0].n_participantes, 8);
    limpio(api, 'borrador'); await sinLicencias(r, 'borrador guardado');
    bien('leer el Excel: resumen y avisos en el panel, confirmar, y guardar como borrador sin los avisos');

    // «Ver» el borrador en la web: la misma página del campeonato, leída del repositorio de borradores.
    const ver = await r.ctx.newPage();
    ver.on('pageerror', (e) => r.errores.push(e.message));
    ver.on('console', (m) => r.consola.push(m.text()));
    await ver.goto(`${base}/torneo.html?t=${ID}&borrador=1&ver=equipos`);
    await ver.waitForSelector('details.equipo');
    await ver.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    assert(/Borrador privado/.test(await ver.innerText('body')) && (await ver.innerText('#contenido')).includes('Alba Alcor Arce'));
    await sinLicencias({ pg: ver, consola: r.consola }, 'ver el borrador');
    await ver.close();
    bien('ver el borrador en la web, sin licencias');

    await abrirListas(pg);
    assert(/Equipos/.test(await pg.textContent('#lista-borr li.torneo')) && !/Parejas/.test(await pg.textContent('#lista-borr li.torneo')));
    await boton(pg, 'borr', 'Publicar');
    await pg.click('text=Sí, publicar en la web'); await pg.waitForSelector('#registro-mesa:has-text("Publicado.")'); await quieto(pg);
    assert.strictEqual(jornadaDe(api, 'web').torneo.id, ID); assert.deepStrictEqual(api.rutas('borr'), ['datos/indice.json']);
    limpio(api, 'publicar borrador'); await sinLicencias(r, 'publicar borrador');
    bien('publicar el borrador: cifrado, fuera de borradores y sin escribir personas.json');
  }

  /* 2. Corregir y volver a publicar la misma jornada */
  {
    await subir(pg, xlsx(J1b));
    assert.strictEqual(await pg.isChecked('input[name=destino][value=web]'), true);
    assert(!/E15/.test(await pg.textContent('#revision')));
    await marcarTodo(pg);
    await publicar(pg, 'Publicado.');
    assert.deepStrictEqual(jornadaDe(api, 'web').encuentros[0].mesas[0].tantos, [120, 350]);
    assert.deepStrictEqual(jornadaDe(api, 'web').jornadas.map((x) => x.numero), [1]);
    limpio(api, 'misma jornada');
    bien('volver a publicar la misma jornada la sustituye');
  }

  /* 3. La mesa de un borrador más nuevo sobre lo ya publicado (mesa.js «mezcla»), y el Excel más viejo */
  {
    await subir(pg, xlsx(J1c));
    await pg.check('input[name=destino][value=borr]'); await quieto(pg); await pg.waitForSelector('#revision .resumen');
    await marcarTodo(pg);
    await publicar(pg, 'Guardado como borrador');
    await abrirListas(pg);
    await boton(pg, 'borr', 'Publicar');
    await pg.waitForSelector('#sustituir-publicadas');
    const t = await pg.textContent('#lista-borr .aviso-accion');
    assert(/jornada 1/.test(t) && !/partida/i.test(t), 'habla de jornadas, no de partidas: ' + t);
    await pg.check('#sustituir-publicadas');
    await pg.click('text=Sí, publicar en la web'); await pg.waitForSelector('#registro-mesa:has-text("Publicado.")'); await quieto(pg);
    assert(!/partida/i.test(await pg.textContent('#registro-mesa')), 'los pasos tampoco: ' + await pg.textContent('#registro-mesa'));
    assert(!/personas/i.test(await pg.textContent('#registro-mesa')));
    assert.strictEqual(decididas(jornadaDe(api, 'web')), 5 * 28);
    assert.strictEqual(api.json('web', 'datos/indice.json').torneos[0].tipo, 'equipos');
    limpio(api, 'mezcla'); await sinLicencias(r, 'mezcla');
    bien('publicar un borrador de un campeonato que ya está en la web: dice «jornada», actualiza el índice y no toca personas.json');

    await subir(pg, xlsx(J1a));
    const li = await pg.textContent('#revision li.confirma');
    assert(/56 mesas decididas menos/.test(li), li);
    assert.strictEqual(await pg.isDisabled('#publicar'), true);
    bien('un Excel con menos mesas decididas que lo publicado pide confirmar y dice cuántas');
  }

  /* 4. La jornada siguiente */
  {
    await subir(pg, xlsx(J2));
    assert(/2 de 3/.test(await pg.textContent('#revision')));
    await marcarTodo(pg);
    await publicar(pg, 'Publicado.');
    assert.deepStrictEqual(jornadaDe(api, 'web').jornadas.map((x) => x.numero), [1, 2]);
    assert(api.repos.web.has(`${DIR}/jornada_02.json`));
    assert.strictEqual(api.json('web', 'datos/indice.json').torneos[0].jornada_actual, 2);
    limpio(api, 'jornada 2');
    bien('publicar la jornada siguiente: su foto, la lista de jornadas y el índice');
  }

  /* 5. Ocultar, editar y eliminar */
  {
    await abrirListas(pg);
    await boton(pg, 'web', 'Ocultar');
    await pg.click('text=Sí, ocultar'); await pg.waitForSelector('#registro-mesa:has-text("Ocultado.")'); await quieto(pg);
    assert.deepStrictEqual(api.json('web', 'datos/indice.json').torneos, []);
    assert(api.repos.borr.has(`${DIR}/jornada_02.json`));
    limpio(api, 'ocultar');
    await abrirListas(pg);
    await boton(pg, 'borr', 'Editar');
    await pg.fill('#ed-nombre', 'EQUIPOS CON OTRO NOMBRE'); await pg.click('text=Guardar cambios'); await pg.waitForSelector('#registro-mesa:has-text("Guardado.")'); await quieto(pg);
    assert.strictEqual(jornadaDe(api, 'borr').torneo.nombre, 'EQUIPOS CON OTRO NOMBRE');
    limpio(api, 'editar');
    await abrirListas(pg);
    await boton(pg, 'borr', 'Publicar');
    await pg.click('text=Sí, publicar en la web'); await pg.waitForSelector('#registro-mesa:has-text("Publicado.")'); await quieto(pg);
    limpio(api, 'volver a publicar');
    await abrirListas(pg);
    await boton(pg, 'web', 'Eliminar');
    await pg.fill(`#lista-web input[placeholder="${ID}"]`, ID); await pg.click('text=Eliminar para siempre'); await pg.waitForSelector('#registro-mesa:has-text("Eliminado.")'); await quieto(pg);
    assert.deepStrictEqual(api.json('web', 'datos/indice.json').torneos, []);
    assert(!api.rutas('web').some((x) => x.startsWith(DIR)));
    limpio(api, 'eliminar'); await sinLicencias(r, 'ocultar, editar y eliminar');
    bien('ocultar, editar, volver a publicar y eliminar, sin escribir personas.json');
  }

  /* 6. Lo que bloquea, y sin contraseña */
  {
    const mal = X.campeonato({ n: 8 }); mal.equipos[0].jugadores[0].nombre = 'Alba 2';
    await subir(pg, xlsx(mal));
    assert(/E05/.test(await pg.textContent('#revision')) && await pg.isDisabled('#publicar') && await pg.isVisible('#guardar-solo'));
    await sinLicencias(r, 'error E05');
    const otro = X.campeonato({ n: 8 }); otro.encuentros[0].mesas[0].local[0] = { lic: '99999', nombre: null }; X.sumar(otro);
    await subir(pg, xlsx(otro));
    const t = await pg.textContent('#revision');
    assert(/E16/.test(t) && /ronda 1/.test(t) && /mesa 1/.test(t), t);
    await sinLicencias(r, 'jugador sin identificar');
    bien('lo que bloquea no se publica (solo se puede guardar el archivo); el jugador sin identificar se dice sin licencia');

    const s = await escenario({ sinClave: true });
    await subir(s.pg, xlsx(X.campeonato({ n: 4 })));
    await s.pg.check('input[name=destino][value=web]'); await quieto(s.pg); await s.pg.waitForSelector('#revision .resumen');
    await marcarTodo(s.pg);
    await s.pg.waitForFunction(() => document.querySelector('#publicar').textContent === 'Publicar en la web');
    assert.strictEqual(await s.pg.isDisabled('#publicar'), true);
    assert(/contraseña de la web/.test(await s.pg.textContent('#pub-nota')), await s.pg.textContent('#pub-nota'));
    assert.deepStrictEqual(s.api.log, []);
    bien('sin contraseña de la web no se publica un campeonato por equipos');
  }

  /* 7. Los jugadores de equipos no entran en el apartado de nombres */
  {
    const s = await escenario({ semilla: (a) => { const c = X.campeonato({ n: 4 }); c.publicado = '2027-02-13T11:00:00Z';
      a.ponerCifrado(`${DIR}/actual.json`, JSON.stringify(c)); a.ponerCifrado('datos/indice.json', JSON.stringify({ version: '1.0', publicado: c.publicado, torneos: [{ id: ID, nombre: c.torneo.nombre, tipo: 'equipos', estado: 'en_juego', fecha: c.torneo.fecha, jornada_actual: 1, n_jornadas: 3, n_participantes: 4 }] })); } });
    await s.pg.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    await s.pg.click('#revisar-publicados');
    await quieto(s.pg); await s.pg.waitForFunction(() => !/Leyendo/.test(document.querySelector('#revision-nombres').textContent));
    const t = await s.pg.textContent('#revision-nombres');
    assert(!/Alba Alcor|Bruno Brezo|sin anotar/.test(t), t);
    bien('la revisión de nombres no mira los campeonatos por equipos');
  }

  for (const x of abiertos) assert.deepStrictEqual([await x.pg.evaluate(() => 0), x.errores], [0, []], 'errores de página o CSP');
  assert.deepStrictEqual(fugas, []);
  bien('ninguna licencia en pantalla, HTML, dirección ni consola del panel');
  await b.close();
  console.log(`\n${ok} comprobaciones correctas`);
})().catch((e) => { console.error(e); process.exit(1); });
