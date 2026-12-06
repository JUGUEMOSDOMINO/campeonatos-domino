// Prueba, en un navegador (Playwright), de la ficha del ranking con los datos TAL COMO LOS DEJA EL FLUJO REAL, no a mano:
//  · el ranking que sale del Excel NO trae `id` en cada torneo (solo col, nombre, fecha, tipo, categoria, parejas, cargado): la ficha tiene que emparejarlo con el índice por nombre o fecha;
//  · personas.json lo calculan las funciones del panel (nombres.js asignaciones/opsReconocidos + persona.js conTorneo/conAlias), no se escribe a mano.
// Caso de producción (06/12): la persona está en el Súper Prestigio con 0 puntos y su ficha no lo enseñaba. Causa: el emparejamiento por «misma fecha» o «parte del nombre» cogía el primer torneo
// del índice que encajaba (otro torneo de la misma fecha, otra edición…), no el que se llama igual, y la ficha miraba los participantes de otro campeonato.
// Todo INVENTADO y cifrado con la contraseña de prueba: no se toca datos/.
// Uso: node pruebas/probar_ficha_real.cjs [url-base, por defecto http://localhost:8765]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const P = require('../assets/persona.js');
const NM = require('../assets/nombres.js');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba';
const sobre = (obj) => JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(obj)));
const rk0 = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-medias', 'actual.json'), 'utf8'));
const limpio = (t) => t.replace(/\s+/g, ' ').trim();

const part = (id, n1, a1, n2, a2, extra = {}) => ({ id, j1_nombre: n1, j1_apellido1: a1, j2_nombre: n2, j2_apellido1: a2, corto: `${a1}-${a2}`, grupo: 'A', ret: false, ret_desde: null, ...extra });
const nombreDe = (p, k) => [p['j' + k + '_nombre'], p['j' + k + '_apellido1'], p['j' + k + '_apellido2']].filter(Boolean).join(' ');
const sinPlaza = { plaza_ce: false, plaza_sp: 0, plaza_open: 0, plaza_ranking: false, por_repartir: null, pareja_n: null };

// campeonatos: [{ id, nombre, fecha, parts, subs? }]; quien: { 'nombre tal como sale en el torneo': 'J0001' } (lo que el árbitro ha identificado en el panel).
// → { personas (el personas.json que escribiría el panel), cod: { J0001: código de persona } }
function comoLoEscribeElPanel(campeonatos, quien, alias) {
  const ops = [...new Set(Object.values(quien))].sort().map((j) => ({ op: 'persona', j }));
  for (const c of campeonatos) {
    const listos = [];
    for (const p of c.parts) for (const q of [1, 2]) { const t = nombreDe(p, q); if (t && quien[t]) listos.push({ c: c.nombre, f: c.fecha, w: c.id, num: p.id, quien: q, texto: t, cod: quien[t], elegido: false }); }
    ops.push({ op: 'torneo', w: c.id }, ...NM.opsReconocidos(listos, null));
  }
  const d = NM.aplicar(NM.vacio(), ops);
  let personas = P.vacio();
  for (const c of campeonatos) personas = P.conTorneo(personas, c.id, NM.asignaciones(d, c.id, c.parts.map((p) => ({ id: p.id, nombres: [nombreDe(p, 1), nombreDe(p, 2)] }))).mapa);
  personas = P.conAlias(personas, { ...NM.aliasMapa(d), ...(alias || {}) }, true);
  const cod = Object.fromEntries([...new Set(Object.values(quien))].map((j) => [j, NM.codigoDeJ(d, j)]));
  return { personas, cod };
}

// El torneo del ranking SIN id, como sale del Excel.
const torneoRk = (col, nombre, fecha) => ({ col, nombre, fecha, tipo: 'asociacion', categoria: 600, parejas: 30, cargado: true });
const filaRk = (puesto, nombre, apellido1, puntos, extra = {}) => ({ puesto, empate: false, nombre, apellido1, licencia: '46/ 0000', licencia_ant: null, asociacion: 'Asociación de ejemplo', total: puntos.reduce((s, x) => s + (x || 0), 0), ...sinPlaza, puntos, abandonos: [], ...extra });
const entrada = (c, tipo = 'parejas') => ({ id: c.id, nombre: c.nombre, tipo, temporada: '2026-27', fecha: c.fecha, estado: 'en_juego', jornada_actual: 1, n_jornadas: 1, n_participantes: c.parts.length, ganador: null });
const actual = (c) => ({ torneo: { id: c.id, nombre: c.nombre, tipo: 'parejas', fecha: c.fecha }, participantes: c.parts, sustituciones: c.subs || [], clasificacion: [] });

// Cada escenario devuelve { indice: [campeonatos del índice, en su orden], torneosRk: [[nombre, fecha]], filas(cod), quien, alias?, esperado: { nombre de fila: [líneas de «Puntos por torneo»] } }
const OLIVIA = ['Olivia', 'Navarro'], ULISES = ['Ulises', 'Bosch'];
const escenarios = {
  // El Open (publicado después, va primero en el índice) se juega el MISMO día que el SP y los dos están en el ranking.
  'SP y Open con la misma fecha: el primero del índice no es el SP': (() => {
    const open = { id: 'open-2026-11-28', nombre: 'Open de Prueba', fecha: '2026-11-28', parts: [part(1, 'Eloy', 'Sanz', 'Rosa', 'Soto'), part(2, 'Pau', 'Nadal', 'Lola', 'Mora')] };
    const sp = { id: 'sp-2026-11-28', nombre: 'Super Prestigio de Prueba', fecha: '2026-11-28', parts: [part(1, 'Irene', 'Costa', 'Raúl', 'Mora'), part(2, 'Olivia', 'Navarro', 'Marc', 'Tomas'), part(3, 'Eloy', 'Sanz', 'Pau', 'Nadal')] };
    return { indice: [open, sp], torneosRk: [['OPEN DE PRUEBA', '2026-11-28'], ['SUPER PRESTIGIO DE PRUEBA', '2026-11-28']],
      quien: { 'Olivia Navarro': 'J0001', 'Eloy Sanz': 'J0002', 'Pau Nadal': 'J0003' }, filas: (c) => [filaRk(1, 'Olivia', 'Navarro', [0, 0], { codigo: c.J0001 }), filaRk(2, 'Eloy', 'Sanz', [500, 0], { codigo: c.J0002 })],
      esperado: { 'Olivia Navarro': ['SUPER PRESTIGIO DE PRUEBA 0'], 'Eloy Sanz': ['OPEN DE PRUEBA 500', 'SUPER PRESTIGIO DE PRUEBA 0'] } };
  })(),
  // El nombre del ranking es parte del de otro torneo que va antes en el índice (otra edición, o el de la jornada anterior).
  'el nombre del ranking está dentro del de otro torneo': (() => {
    const viejo = { id: 'sp-2025-11-29', nombre: 'Super Prestigio de Prueba 2025', fecha: '2025-11-29', parts: [part(1, 'Irene', 'Costa', 'Raúl', 'Mora')] };
    const sp = { id: 'sp-2026-11-28', nombre: 'Super Prestigio de Prueba', fecha: '2026-11-28', parts: [part(1, 'Olivia', 'Navarro', 'Marc', 'Tomas'), part(2, 'Eloy', 'Sanz', 'Pau', 'Nadal')] };
    return { indice: [viejo, sp], torneosRk: [['SUPER PRESTIGIO DE PRUEBA', '2026-11-28']], quien: { 'Olivia Navarro': 'J0001' }, filas: (c) => [filaRk(1, 'Olivia', 'Navarro', [0], { codigo: c.J0001 })],
      esperado: { 'Olivia Navarro': ['SUPER PRESTIGIO DE PRUEBA 0'] } };
  })(),
  // Controles: lo que ya funcionaba y tiene que seguir funcionando.
  'control: el SP es el único con esa fecha y su nombre': (() => {
    const sp = { id: 'sp-2026-11-28', nombre: 'Super Prestigio de Prueba', fecha: '2026-11-28', parts: [part(1, 'Olivia', 'Navarro', 'Marc', 'Tomas'), part(7, 'Eloy', 'Sanz', 'Pau', 'Nadal')] };
    return { indice: [sp], torneosRk: [['SUPER PRESTIGIO DE PRUEBA', '2026-11-28']], quien: { 'Olivia Navarro': 'J0001', 'Eloy Sanz': 'J0002' }, filas: (c) => [filaRk(1, 'Olivia', 'Navarro', [0], { codigo: c.J0001 }), filaRk(2, 'Eloy', 'Sanz', [0], { codigo: c.J0002 })],
      esperado: { 'Olivia Navarro': ['SUPER PRESTIGIO DE PRUEBA 0'], 'Eloy Sanz': ['SUPER PRESTIGIO DE PRUEBA 0'] } };
  })(),
  'control: ella es el jugador 2 de una pareja con otro número, y con otra forma del nombre solo la une su código': (() => {
    const sp = { id: 'sp-2026-11-28', nombre: 'Super Prestigio de Prueba', fecha: '2026-11-28', parts: [part(1, 'Marc', 'Tomas', 'Pau', 'Nadal'), part(12, 'Raúl', 'Mora', 'Lola', 'Ibáñez')] };
    return { indice: [sp], torneosRk: [['SUPER PRESTIGIO DE PRUEBA', '2026-11-28']], quien: { 'Lola Ibáñez': 'J0001' }, filas: (c) => [filaRk(1, 'Olivia', 'Navarro', [0], { codigo: c.J0001 })],
      esperado: { 'Olivia Navarro': ['SUPER PRESTIGIO DE PRUEBA 0'] } };
  })(),
  'control: el código de la pareja es un alias (unida a otra persona)': (() => {
    const sp = { id: 'sp-2026-11-28', nombre: 'Super Prestigio de Prueba', fecha: '2026-11-28', parts: [part(1, 'Marc', 'Tomas', 'Pau', 'Nadal'), part(2, 'Lola', 'Ibáñez', 'Raúl', 'Mora')] };
    return { indice: [sp], torneosRk: [['SUPER PRESTIGIO DE PRUEBA', '2026-11-28']], quien: { 'Lola Ibáñez': 'J0001' }, viejo: true, filas: (c) => [filaRk(1, 'Olivia', 'Navarro', [0], { codigo: c.nuevo })],
      esperado: { 'Olivia Navarro': ['SUPER PRESTIGIO DE PRUEBA 0'] } };
  })(),
  'ella salió por una sustitución (solo por nombre) y el Open, el mismo día, va antes en el índice': (() => {
    const open = { id: 'open-2026-11-28', nombre: 'Open de Prueba', fecha: '2026-11-28', parts: [part(1, 'Eloy', 'Sanz', 'Rosa', 'Soto')] };
    const sp = { id: 'sp-2026-11-28', nombre: 'Super Prestigio de Prueba', fecha: '2026-11-28', parts: [part(1, 'Marc', 'Tomas', 'Pau', 'Nadal')], subs: [{ id: 1, sale_nombre: 'Olivia', sale_apellido1: 'Navarro', entra_nombre: 'Pau', entra_apellido1: 'Nadal' }] };
    return { indice: [open, sp], torneosRk: [['OPEN DE PRUEBA', '2026-11-28'], ['SUPER PRESTIGIO DE PRUEBA', '2026-11-28']], quien: {}, filas: () => [filaRk(1, 'Olivia', 'Navarro', [0, 0])],
      esperado: { 'Olivia Navarro': ['SUPER PRESTIGIO DE PRUEBA 0'] } };
  })()
};

(async () => {
  const b = await chromium.launch();
  let ok = 0;
  for (const [titulo, e] of Object.entries(escenarios)) {
    const campeonatos = e.indice;
    const { personas, cod } = comoLoEscribeElPanel(campeonatos, e.quien, null);
    if (e.viejo) {                                                                                // el código guardado en el SP es un alias: el ranking lleva el vigente
      cod.nuevo = P.nuevo();
      const j = Object.values(personas.torneos).flatMap((t) => Object.values(t)).flat().find((c) => c === cod.J0001);
      personas.alias[cod.J0001] = cod.nuevo; assert(j);
    }
    const filas = e.filas(cod).map((f, i) => ({ ...f, puesto: i + 1 }));
    const ranking = { ...rk0, version: '1.6', torneo: { ...rk0.torneo, id: 'ranking-real', n_jugadores: filas.length, n_torneos: e.torneosRk.length, plazas_provisionales: false },
      torneos: e.torneosRk.map(([n, f], k) => torneoRk(k + 1, n, f)), ranking: filas };
    assert(ranking.torneos.every((t) => !('id' in t)), 'el ranking real no trae id en los torneos');
    const mapa = { 'ranking-real/actual.json': ranking, 'personas.json': personas,
      'indice.json': { version: '1.0', publicado: '2026-12-05T18:30:00Z', torneos: [...campeonatos.map((c) => entrada(c)), { id: 'ranking-real', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-23', estado: 'en_juego', jornada_actual: 1, n_jornadas: 1, n_participantes: filas.length, ganador: null }] } };
    for (const c of campeonatos) mapa[`${c.id}/actual.json`] = actual(c);
    for (const w of [320, 390]) {
      const ctx = await b.newContext({ viewport: { width: w, height: 844 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
      await K.recordarPrueba(ctx);
      await ctx.route('**/datos/_prueba/**', (route) => {
        const rel = new URL(route.request().url()).pathname.replace(/^.*\/datos\/_prueba\//, '');
        if (mapa[rel]) route.fulfill({ status: 200, contentType: 'application/json', body: sobre(mapa[rel]) }); else route.continue();
      });
      const pg = await ctx.newPage(), errs = [];
      pg.on('pageerror', (x) => errs.push(x.message));
      for (const [i, f] of filas.entries()) {
        await pg.goto(`${base}/ranking.html?r=ranking-real&${D}&j=${i + 1}`);
        await pg.waitForSelector('#ficha:not([hidden]) .puntos-ficha, #ficha:not([hidden]) .vacio');
        const lis = (await pg.locator('#ficha .puntos-ficha li').allInnerTexts()).map(limpio);
        assert.deepStrictEqual(lis, e.esperado[`${f.nombre} ${f.apellido1}`], `${titulo} · ${w} px · ${f.nombre}: ${JSON.stringify(lis)}`);
      }
      assert.strictEqual(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'desborda a ' + w + ' px');
      assert.deepStrictEqual(errs, []);
      await ctx.close();
    }
    ok++; console.log('  ok  ' + titulo);
  }
  await b.close();
  console.log(`probar_ficha_real: ${ok} escenarios bien (320 y 390 px)`);
})().catch((e) => { console.error(e); process.exit(1); });
