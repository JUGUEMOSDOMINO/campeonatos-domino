// Prueba, en un navegador (Playwright), de dos cosas de la ficha del ranking. Todo INVENTADO y cifrado con la contraseña de prueba: no se toca datos/.
//  A · Decisión del 06/12: la ficha enseña todos los torneos donde la persona está, aunque nunca vaya a sumar. El Súper Prestigio (SP) publicado «en juego» (por jornadas, sin ganador) NO tiene
//      columna cargada en el Excel del ranking («sin resultados», cargado = 0): la ficha, que solo recorría las columnas cargadas, no lo enseñaba a nadie. Ahora, además de las columnas, lista
//      los campeonatos del índice donde consta la persona según personas.json (por código, siguiendo alias) que no casan con una columna enseñada: «En juego · aún no puntúa» o «No puntúa para el ranking».
//  D · Emparejar cada columna del ranking con su campeonato del índice por los participantes (códigos de persona) antes que por fecha o lugar: solo si gana uno con claridad.
//  C · ?diag=1: tabla de diagnóstico (solo lectura) con una fila por torneo del ranking; sin ?diag=1 no sale nada.
// Uso: node pruebas/probar_ficha_sp.cjs [url-base, por defecto http://localhost:8765]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba';
const sobre = (obj) => JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(obj)));
const rk0 = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-medias', 'actual.json'), 'utf8'));
const limpio = (t) => t.replace(/\s+/g, ' ').trim();
const sinPlaza = { plaza_ce: false, plaza_sp: 0, plaza_open: 0, plaza_ranking: false, por_repartir: null, pareja_n: null };

// Una persona inventada: su código no cambia en toda la prueba.
const COD = {};
const cod = (clave) => COD[clave] || (COD[clave] = P.nuevo());
const part = (id, n1, a1, n2, a2, extra = {}) => ({ id, j1_nombre: n1, j1_apellido1: a1, j2_nombre: n2, j2_apellido1: a2, corto: `${a1}-${a2}`, grupo: 'A', ret: false, ret_desde: null, ...extra });
const fila = (clave, nombre, apellido1, puntos, extra = {}) => ({ puesto: 0, empate: false, nombre, apellido1, licencia: '46/ 0000', licencia_ant: null, asociacion: 'Asociación de ejemplo', total: puntos.reduce((s, x) => s + (x || 0), 0), ...sinPlaza, puntos, abandonos: [], codigo: cod(clave), ...extra });
// Un campeonato del índice como lo escribe el panel (contrato.js: indiceNuevo + actual.json con `jornadas`). `pares`: [[id de pareja, clave del jugador 1, clave del jugador 2], …]
const campeonato = (id, nombre, fecha, tipo, estado, pares, extra = {}) => ({ id, nombre, fecha, tipo, estado, extra,
  parts: pares.map(([n, a, b]) => part(n, a, 'Jugador', b, 'Compañero', extra.ret && extra.ret.includes(n) ? { ret: true, ret_desde: 2 } : {})), pares });
const entrada = (c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, temporada: '2026-27', fecha: c.fecha, estado: c.estado, jornada_actual: c.estado === 'terminado' ? 14 : 4, n_jornadas: 14, n_participantes: c.parts.length, ganador: null });
const actual = (c) => ({ torneo: { id: c.id, nombre: c.nombre, tipo: c.tipo, fecha: c.fecha, estado: c.estado, n_jornadas: 14 }, jornadas: [1, 2, 3, 4].map((n) => ({ numero: n, completa: c.estado === 'terminado' || n < 4, publicado: 'pub' in c.extra ? c.extra.pub : '2026-12-05T09:57:00Z' })),
  participantes: c.parts, sustituciones: [], clasificacion: [] });
const torneoRk = (col, nombre, fecha, tipo = 'asociacion', cargado = true) => ({ col, nombre, fecha, tipo, categoria: cargado ? 600 : null, parejas: cargado ? 30 : null, cargado });

function montar(e) {
  let personas = P.vacio();
  for (const c of e.indice) personas = P.conTorneo(personas, c.id, Object.fromEntries(c.pares.map(([n, a, b]) => [String(n), [cod(a), b ? cod(b) : null]])));
  if (e.alias) personas = P.conAlias(personas, e.alias(), true);
  const filas = e.filas().map((f, i) => ({ ...f, puesto: i + 1 }));
  const ranking = { ...rk0, version: '1.6', torneo: { ...rk0.torneo, id: 'ranking-sp', n_jugadores: filas.length, n_torneos: e.torneosRk.length, plazas_provisionales: false }, torneos: e.torneosRk, ranking: filas };
  const mapa = { 'ranking-sp/actual.json': ranking, 'indice.json': { version: '1.0', publicado: '2026-12-06T18:30:00Z', torneos: [...e.indice.map(entrada),
    { id: 'ranking-sp', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-23', estado: 'en_juego', jornada_actual: 1, n_jornadas: 1, n_participantes: filas.length, ganador: null }] } };
  if (!e.sinPersonas) mapa['personas.json'] = personas;
  for (const c of e.indice) mapa[`${c.id}/actual.json`] = actual(c);
  return { mapa, filas };
}

const SP_EN_JUEGO = 'SUPER PRESTIGIO DE PRUEBA';
const t1 = () => campeonato('t1-2026-09-26', 'TORNEO UNO DE PRUEBA', '2026-09-26', 'parejas', 'terminado', [[1, 'olivia', 'pau'], [2, 'eloy', 'rosa']]);
const escenarios = {
  // Lo de producción: el SP está publicado en juego y su columna del ranking, «sin resultados». Ninguna columna cargada lo nombra.
  'SP en juego, su columna del ranking sin cargar: sale con «En juego · aún no puntúa»': {
    indice: [campeonato('sp-2026-27', SP_EN_JUEGO, '2026-10-13', 'sp', 'en_juego', [[1, 'olivia', 'marc'], [2, 'julia', 'raul'], [3, 'eloy', 'lola'], [4, 'nuria', 'quim', ]], { ret: [4] }), t1()],
    torneosRk: [torneoRk(1, 'TORNEO UNO DE PRUEBA', '2026-09-26'), torneoRk(2, '24º SP', '2026-10-13', 'sp', false)],
    filas: () => [fila('olivia', 'Olivia', 'Navarro', [0, null]), fila('julia', 'Julia', 'Ortiz', [0, null]), fila('eloy', 'Eloy', 'Sanz', [500, null]), fila('berta', 'Berta', 'Gil', [300, null]), fila('nuria', 'Nuria', 'Bosch', [0, null])],
    esperado: [[SP_EN_JUEGO + ' En juego · aún no puntúa', 'TORNEO UNO DE PRUEBA 0'],                // Olivia: en los dos: primero el que está en juego (el SP), luego el terminado
      [SP_EN_JUEGO + ' En juego · aún no puntúa'],                                                  // Julia: solo en el SP (el torneo 1 tiene datos y no está)
      [SP_EN_JUEGO + ' En juego · aún no puntúa', 'TORNEO UNO DE PRUEBA 500'],
      ['TORNEO UNO DE PRUEBA 300'],                                                                 // Berta: no está en el SP: no sale
      [SP_EN_JUEGO + ' Su pareja se retiró del torneo En juego · aún no puntúa']]                   // Nuria: la pareja se retiró; el SP sigue en juego
  },
  'SP terminado y sin columna cargada: «No puntúa para el ranking»': {
    indice: [campeonato('sp-2025-26', SP_EN_JUEGO + ' 2025', '2025-12-01', 'sp', 'terminado', [[1, 'olivia', 'marc']], { pub: '2025-12-02T10:00:00Z' }), t1()],
    torneosRk: [torneoRk(1, 'TORNEO UNO DE PRUEBA', '2026-09-26')],
    filas: () => [fila('olivia', 'Olivia', 'Navarro', [0]), fila('berta', 'Berta', 'Gil', [300])],
    esperado: [['TORNEO UNO DE PRUEBA 0', SP_EN_JUEGO + ' 2025 No puntúa para el ranking'], ['TORNEO UNO DE PRUEBA 300']]                       // terminados: el que acabó más tarde va antes
  },
  // Decisión del 06/12: de más reciente a más antiguo. Los en juego (sin terminar) por fecha de inicio; los terminados por fin (la última jornada publicada; sin ella, la fecha del torneo).
  // Sin ninguna fecha, al final de su grupo; con la misma fecha, por nombre. Las columnas del ranking van en otro orden (A, B, C) y tampoco mandan.
  'orden: en juego arriba (por inicio), terminados por fin, sin fecha al final, empates por nombre': {
    indice: [
      campeonato('a-x', 'TERMINADO A', '2026-09-26', 'parejas', 'terminado', [[1, 'olivia', 'pau']], { pub: '2026-09-27T10:00:00Z' }),
      campeonato('b-x', 'TERMINADO B', '2026-10-02', 'parejas', 'terminado', [[1, 'olivia', 'pau']], { pub: '2026-10-03T10:00:00Z' }),            // empieza después de que A acabe
      campeonato('c-x', 'TERMINADO C', '2026-08-01', 'parejas', 'terminado', [[1, 'olivia', 'pau']], { pub: '2026-10-20T10:00:00Z' }),            // empezó el primero y acabó el último
      campeonato('ej-col', 'EN JUEGO CON COLUMNA', '2026-11-05', 'parejas', 'en_juego', [[1, 'olivia', 'pau']]),
      campeonato('sp-2026-27', SP_EN_JUEGO, '2026-10-13', 'sp', 'en_juego', [[1, 'olivia', 'pau']]),                                             // sin columna cargada
      campeonato('e-b', 'EMPATE B', '2026-08-30', 'parejas', 'terminado', [[1, 'olivia', 'pau']], { pub: '2026-09-01T10:00:00Z' }),
      campeonato('e-a', 'EMPATE A', '2026-08-31', 'parejas', 'terminado', [[1, 'olivia', 'pau']], { pub: '2026-09-01T08:00:00Z' }),
      campeonato('sin-f', 'SIN FECHA', null, 'parejas', 'terminado', [[1, 'olivia', 'pau']], { pub: null })],
    torneosRk: [torneoRk(1, 'TERMINADO A', '2026-09-26'), torneoRk(2, 'TERMINADO B', '2026-10-02'), torneoRk(3, 'TERMINADO C', '2026-08-01'), torneoRk(4, 'EN JUEGO CON COLUMNA', '2026-11-05')],
    filas: () => [fila('olivia', 'Olivia', 'Navarro', [100, 200, 300, 50])],
    esperado: [['EN JUEGO CON COLUMNA 50', SP_EN_JUEGO + ' En juego · aún no puntúa', 'TERMINADO C 300', 'TERMINADO B 200', 'TERMINADO A 100',
      'EMPATE A No puntúa para el ranking', 'EMPATE B No puntúa para el ranking', 'SIN FECHA No puntúa para el ranking']]
  },
  'el código de la persona es un alias: también sale el SP': {
    indice: [campeonato('sp-2026-27', SP_EN_JUEGO, '2026-10-13', 'sp', 'en_juego', [[1, 'olivia', 'marc']])],
    alias: () => ({ [cod('olivia')]: cod('olivia_nueva') }),
    torneosRk: [torneoRk(1, '24º SP', '2026-10-13', 'sp', false)],
    filas: () => [fila('olivia_nueva', 'Olivia', 'Navarro', [])],
    esperado: [[SP_EN_JUEGO + ' En juego · aún no puntúa']]
  },
  'sin duplicar: la columna cargada del SP lo casa por nombre y sale una sola vez, con sus puntos': {
    indice: [campeonato('sp-2026-27', SP_EN_JUEGO, '2026-10-13', 'sp', 'terminado', [[1, 'olivia', 'marc']])],
    torneosRk: [torneoRk(1, SP_EN_JUEGO, '2026-10-13', 'sp')],
    filas: () => [fila('olivia', 'Olivia', 'Navarro', [0])],
    esperado: [[SP_EN_JUEGO + ' 0']]
  },
  'sin duplicar: columna cargada del SP sin casar con nada (con duda): sale la columna y no el campeonato': {
    indice: [campeonato('sp-2026-27', 'CAMPEONATO MAYOR DE PRUEBA', '2026-10-13', 'sp', 'terminado', [[1, 'olivia', 'marc']]), campeonato('x-2026-10-13', 'OTRO DE PRUEBA', '2026-10-13', 'parejas', 'terminado', [[1, 'eloy', 'rosa']])],
    torneosRk: [torneoRk(1, '24º SP', '2026-10-13', 'sp')],
    filas: () => [fila('olivia', 'Olivia', 'Navarro', [0])],
    esperado: [['24º SP 0']]
  },
  'sin personas.json no se adivina: el SP no sale sin columna cargada': {
    indice: [campeonato('sp-2026-27', SP_EN_JUEGO, '2026-10-13', 'sp', 'en_juego', [[1, 'olivia', 'marc']])], sinPersonas: true,
    torneosRk: [torneoRk(1, '24º SP', '2026-10-13', 'sp', false)],
    filas: () => [fila('olivia', 'Olivia', 'Navarro', [])],
    esperado: [[]]
  }
};

// D · participantes. Cuatro con puntos en cada columna (los que de verdad jugaron ese torneo).
const grupo = (prefijo, n) => Array.from({ length: n }, (_, i) => `${prefijo}${i}`);
const pares = (claves) => claves.reduce((a, c, i) => (i % 2 ? a : [...a, [i / 2 + 1, c, claves[i + 1] || null]]), []);
const delSP = grupo('s', 6), delOpen = grupo('o', 6);
const escenariosD = {
  'D · SP y Open el mismo día, con nombres del ranking que no son los del índice: cada columna con su campeonato por quién jugó': {
    indice: [campeonato('open-x', 'GRAN TORNEO ABIERTO DE PRUEBA', '2026-11-28', 'parejas', 'terminado', pares([...delOpen, 'olivia'])), campeonato('sp-x', 'CAMPEONATO MAYOR DE PRUEBA', '2026-11-28', 'sp', 'terminado', pares([...delSP, 'julia']))],
    torneosRk: [torneoRk(1, 'OPEN VALENCIA', '2026-11-28', 'federacion'), torneoRk(2, 'SP 25', '2026-11-28', 'sp')],
    filas: () => [...delOpen.map((c) => fila(c, 'Jugador', c, [400, 0])), ...delSP.map((c) => fila(c, 'Jugador', c, [0, 400])), fila('olivia', 'Olivia', 'Navarro', [0, 0]), fila('julia', 'Julia', 'Ortiz', [0, 0])],
    // Olivia solo está en el Open; Julia solo en el SP. Con el emparejamiento firme, el torneo donde no están se oculta y el otro lleva a su campeonato.
    esperado: { Olivia: [['OPEN VALENCIA 0', 'open-x']], Julia: [['SP 25 0', 'sp-x']] }
  },
  'D · el nombre del ranking y su fecha no se parecen a los del índice: casa por quién jugó': {
    indice: [campeonato('pop-x', 'TORNEO POPULAR BARRIO ALTO', '2026-08-07', 'parejas', 'terminado', pares([...delOpen, 'olivia'])), campeonato('otro-x', 'TORNEO DE OTRO LUGAR', '2026-08-06', 'parejas', 'terminado', pares([...delSP, 'julia']))],
    torneosRk: [torneoRk(1, '5º LA CAÑADA', '2026-08-06')],
    filas: () => [...delOpen.map((c) => fila(c, 'Jugador', c, [300])), fila('olivia', 'Olivia', 'Navarro', [0])],
    esperado: { Olivia: [['5º LA CAÑADA 0', 'pop-x']] }
  },
  'D · poca coincidencia o empate: no se decide, el torneo sale con duda (sin enlace)': {
    indice: [campeonato('a-x', 'TORNEO A DE PRUEBA', '2026-08-01', 'parejas', 'terminado', pares([...delOpen.slice(0, 2), ...delSP.slice(0, 2), 'olivia'])), campeonato('b-x', 'TORNEO B DE PRUEBA', '2026-08-02', 'parejas', 'terminado', pares([...delOpen.slice(2, 4), ...delSP.slice(2, 4), 'julia']))],
    torneosRk: [torneoRk(1, '5º LA CAÑADA', '2026-08-06')],
    filas: () => [...delOpen.slice(0, 4).map((c) => fila(c, 'Jugador', c, [300])), fila('olivia', 'Olivia', 'Navarro', [0]), fila('julia', 'Julia', 'Ortiz', [0])],
    esperado: { Olivia: [['5º LA CAÑADA 0', null]], Julia: [['5º LA CAÑADA 0', null]] }
  }
};

(async () => {
  const b = await chromium.launch();
  let ok = 0;
  async function abrir(w, mapa) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    await K.recordarPrueba(ctx);
    await ctx.route('**/datos/_prueba/**', (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^.*\/datos\/_prueba\//, '');
      if (mapa[rel]) route.fulfill({ status: 200, contentType: 'application/json', body: sobre(mapa[rel]) }); else route.continue();
    });
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (x) => errs.push(x.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errs.push('consola: ' + m.text()));
    return { ctx, pg, errs };
  }
  const ficha = async (pg, i, extra = '') => {
    await pg.goto(`${base}/ranking.html?r=ranking-sp&${D}&j=${i + 1}${extra}`);
    await pg.waitForSelector('#ficha:not([hidden]) .puntos-ficha, #ficha:not([hidden]) .vacio');
    return { lis: (await pg.locator('#ficha .puntos-ficha li').allInnerTexts()).map(limpio), hrefs: await pg.locator('#ficha .puntos-ficha li').evaluateAll((ls) => ls.map((l) => { const a = l.querySelector('a'); return a ? a.getAttribute('href') : null; })) };
  };

  for (const [titulo, e] of Object.entries(escenarios)) {
    const { mapa, filas } = montar(e);
    for (const w of [320, 390]) {
      const { ctx, pg, errs } = await abrir(w, mapa);
      for (const [i] of filas.entries()) {
        const r = await ficha(pg, i);
        assert.deepStrictEqual(r.lis, e.esperado[i], `${titulo} · ${w} px · fila ${i + 1}: ${JSON.stringify(r.lis)}`);
      }
      assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda a ' + w + ' px');
      assert.deepStrictEqual(errs, []);
      await ctx.close();
    }
    ok++; console.log('  ok  ' + titulo);
  }

  for (const [titulo, e] of Object.entries(escenariosD)) {
    const { mapa, filas } = montar(e);
    const { ctx, pg, errs } = await abrir(390, mapa);
    for (const [quien, esp] of Object.entries(e.esperado)) {
      const i = filas.findIndex((f) => f.nombre === quien);
      const r = await ficha(pg, i);
      assert.deepStrictEqual(r.lis, esp.map(([t]) => t), `${titulo} · ${quien}: ${JSON.stringify(r.lis)}`);
      esp.forEach(([, id], k) => (id ? assert(new RegExp('[?&]t=' + id + '(&|$)').test(r.hrefs[k] || ''), `${titulo} · ${quien}: enlace ${r.hrefs[k]} (esperaba ${id})`) : assert.strictEqual(r.hrefs[k], null, `${titulo} · ${quien}: sin enlace (con duda): ${r.hrefs[k]}`)));
    }
    assert.deepStrictEqual(errs, []);
    await ctx.close();
    ok++; console.log('  ok  ' + titulo);
  }

  // C · ?diag=1: la tabla sale solo con ?diag=1, una fila por torneo del ranking (y una por campeonato del índice que sale sin columna), sin nombres de personas ni códigos, y se desplaza a 320 px.
  {
    const e = escenarios['SP en juego, su columna del ranking sin cargar: sale con «En juego · aún no puntúa»'];
    const { mapa, filas } = montar(e);
    for (const w of [320, 390]) {
      const { ctx, pg, errs } = await abrir(w, mapa);
      const sin = await ficha(pg, 0);
      assert.strictEqual(await pg.locator('#diag-ficha').count(), 0, 'sin ?diag=1 no hay tabla');
      const con = await ficha(pg, 0, '&diag=1');
      assert.deepStrictEqual(con.lis, sin.lis, 'con ?diag=1 la ficha no cambia');
      await pg.waitForSelector('#diag-ficha table');
      const filasD = await pg.locator('#diag-ficha tbody tr').allInnerTexts();
      assert.strictEqual(filasD.length, 3, 'dos columnas del ranking y el SP del índice sin columna: ' + JSON.stringify(filasD));
      const todo = limpio(await pg.locator('#diag-ficha').innerText());
      assert(/24º SP/.test(todo) && /no está cargado|sin cargar/i.test(todo) && /sp-2026-27/.test(todo) && /sin columna/i.test(todo), todo);
      for (const f of filas) assert(!todo.includes(f.nombre) && !todo.includes(f.apellido1) && !todo.includes(f.codigo), 'la tabla no lleva nombres ni códigos de personas');
      assert(!/46\//.test(todo), 'ni licencias');
      assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'la página desborda a ' + w + ' px con la tabla');
      assert.strictEqual(await pg.evaluate(() => { const c = document.querySelector('#diag-ficha .tabla-caja'); return !!c && getComputedStyle(c).overflowX === 'auto'; }), true, 'la tabla se desplaza');
      assert.deepStrictEqual(errs, []);
      await ctx.close();
    }
    ok++; console.log('  ok  ?diag=1: tabla de solo lectura, sin datos de personas, desplazable a 320 px');
  }
  await b.close();
  console.log(`probar_ficha_sp: ${ok} escenarios bien`);
})().catch((e) => { console.error(e); process.exit(1); });
