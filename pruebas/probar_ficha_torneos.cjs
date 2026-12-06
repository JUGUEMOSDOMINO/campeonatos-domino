// Prueba, en un navegador (Playwright), de «Puntos por torneo» en la ficha del ranking: salen TODOS los torneos donde la persona está, aunque sume 0.
//  · se decide por código de persona (personas.json), por nombre (también sus otros_nombres de ese torneo y con el emparejamiento tolerante del buscador) o porque el ranking le da puntos o se fue;
//  · solo se omite un torneo con datos a la vista donde ningún criterio la encuentra; con duda real (sin datos del torneo, o sin personas.json y con código) se enseña;
//  · quien se retiró sale siempre, con su nota: «Abandonó o fue expulsado…» si el ranking lo marca, y si no, la que sale de los datos del torneo.
// Todo INVENTADO y servido cifrado con la contraseña de prueba: no se toca datos/.
// Uso: node pruebas/probar_ficha_torneos.cjs [url-base, por defecto http://localhost:8765]   (servidor: python3 -m http.server 8765)
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const D = 'd=datos/_prueba';
const sobre = (obj) => JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(obj)));
const [cOlga, cBerta, cNora, cIvan, cLola] = Array.from({ length: 5 }, () => P.nuevo());

const rk0 = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'ranking-medias', 'actual.json'), 'utf8'));
const NOMBRES_T = ['TORNEO UNO', 'TORNEO DOS', 'SUPER PRESTIGIO DE PRUEBA', 'TORNEO CUATRO', 'TORNEO CINCO'];
const sinPlaza = { plaza_ce: false, plaza_sp: 0, plaza_open: 0, plaza_ranking: false, por_repartir: null, pareja_n: null };
const fila = (nombre, apellido1, puntos, extra = {}) => ({ puesto: 0, empate: false, nombre, apellido1, licencia: '46/ 0000', licencia_ant: null, asociacion: 'Asociación de ejemplo', total: puntos.reduce((s, x) => s + (x || 0), 0), ...sinPlaza, puntos, abandonos: [], ...extra });
const SP = 2;                                                                                           // el Súper Prestigio de la prueba es el tercer torneo (posición 2)
// Todas están en el SP (el 3.º torneo) con 0 puntos, salvo las que se dicen. Cada una, con una forma de apuntarse distinta de la del ranking.
const jugadores = [
  fila('Matilde', 'Ruiz', [900, 800, 0, 0, 0]),                                                          // 0 · con puntos: sale en el 1.º y el 2.º
  fila('Irene', 'Costa', [0, 0, 0, 0, 0]),                                                                // 1 · en el SP como «Irene Cosat» (errata)
  fila('Teresa', 'Gil', [0, 0, 0, 0, 0], { apellido2: 'Mora' }),                                          // 2 · en el SP como «Teresa Gil» (sin el segundo apellido que lleva el ranking)
  fila('Carmen', 'Roca', [0, 0, 0, 0, 0], { otros_nombres: [{ nombre: 'Carmen Peris', campeonatos: [NOMBRES_T[SP]] }, { nombre: 'Carmen Roca Peris', campeonatos: ['OTRO TORNEO'] }] }), // 3 · en el SP como «Carmen Peris»
  fila('Olga', 'Navarro', [0, 0, 0, 0, 0], { codigo: cOlga }),                                            // 4 · en el SP como «Lola Ibáñez»: solo la une su código
  fila('Berta', 'Gil', [0, 0, 0, 0, 0], { codigo: cBerta }),                                              // 5 · no está en ningún torneo con datos
  fila('Nora', 'Bosch', [0, 0, 0, 0, 0], { codigo: cNora, abandonos: [SP] }),                             // 6 · se fue del SP; su compañero se queda
  fila('Ivan', 'Soler', [0, 0, 300, 0, 0], { codigo: cIvan }),                                            // 7 · el que se queda de esa pareja: puntúa
  fila('Sara', 'Lillo', [0, 0, 0, 0, 0]),                                                                 // 8 · su pareja se retiró; el ranking no dice quién
  fila('Hugo', 'Pons', [0, 0, 0, 0, 0], { abandonos: [SP] }),                                             // 9 · se fue del SP; allí consta con otro nombre
  fila('Quim', 'Arnau', [0, 0, 0, 0, 0]),                                                                 // 10 · en el SP con su nombre; su pareja se retiró y el ranking no marca nada
  fila('Tomas', 'Vela', [0, 0, 0, 0, 0]),                                                                // 11 · sin código y sin estar en ningún torneo: sin código no hay duda, aunque falte personas.json
  fila('Luis', 'Ortega', [0, 0, 0, 0, 0], { codigo: cLola })                                              // 12 · con código, pero otra persona con su mismo nombre juega en el SP con otro código
].map((f, i) => ({ ...f, puesto: i + 1 }));
const ranking = { ...rk0, version: '1.6', torneo: { ...rk0.torneo, id: 'ranking-ficha', n_jugadores: jugadores.length, plazas_provisionales: false },
  torneos: rk0.torneos.map((x, k) => ({ ...x, nombre: NOMBRES_T[k] })), ranking: jugadores };                  // sin `id` en cada torneo: así sale del Excel; la ficha los empareja con el índice
const part = (id, n1, a1, n2, a2, extra = {}) => ({ id, j1_nombre: n1, j1_apellido1: a1, j2_nombre: n2, j2_apellido1: a2, corto: `${a1}-${a2}`, grupo: 'A', ret: false, ret_desde: null, ...extra });
const juegan = {
  1: [part(1, 'Matilde', 'Ruiz', 'Pau', 'Nadal')],
  2: [part(1, 'Rosa', 'Soto', 'Matilde', 'Ruiz')],
  3: [part(1, 'Irene', 'Cosat', 'Pau', 'Nadal'), part(2, 'Teresa', 'Gil', 'Rosa', 'Soto'), part(3, 'Carmen', 'Peris', 'Eloy', 'Sanz'), part(4, 'Lola', 'Ibáñez', 'Raúl', 'Mora'),
    part(5, 'Nora', 'Bosch', 'Ivan', 'Soler', { ret: true, ret_desde: 2 }), part(6, 'Sara', 'Lillo', 'Didac', 'Nadal', { ret: true, ret_desde: 2 }), part(7, 'Quim', 'Arnau', 'Marc', 'Tomas', { ret: true, ret_desde: 2 }),
    part(8, 'Joaquim', 'Arnau', 'Hugo', 'Palau', { ret: true, ret_desde: 3 }), part(9, 'Luis', 'Ortega', 'Eva', 'Sans')],
  4: [part(1, 'Eloy', 'Sanz', 'Lola', 'Mora')],
  5: [part(1, 'Eloy', 'Sanz', 'Pau', 'Nadal')] };
// Quim Arnau (fila 10) está en el SP con su nombre (pareja 7, retirada): su pareja se retiró sin que el ranking diga quién. La pareja 8 es de otro Joaquim Arnau.
// Hugo Pons (fila 9) se fue del SP: allí no hay nadie con su nombre, pero el ranking lo marca; sale con la nota de abandono.
const clasi3 = juegan[3].map((p, i) => ({ id: p.id, puesto: i + 1, grupo: 'A' }));
const personasConLuis = P.conTorneo(P.vacio(), 'f-t3', { 4: [cOlga, null], 5: [cNora, cIvan], 9: [P.nuevo(), P.nuevo()] }); // en la pareja 9 consta «Luis Ortega» con otro código y su compañera, también con código
const mapaBase = { 'ranking-ficha/actual.json': ranking,
  'indice.json': { version: '1.0', publicado: '2026-12-05T18:30:00Z', torneos: [{ id: 'ranking-ficha', nombre: 'Ranking FVD Jaume I', tipo: 'ranking', temporada: '2026-27', fecha: '2027-01-23', estado: 'en_juego', jornada_actual: 5, n_jornadas: 5, n_participantes: jugadores.length, ganador: null },
    ...NOMBRES_T.map((n, k) => ({ id: 'f-t' + (k + 1), nombre: n, tipo: 'parejas', temporada: '2026-27', fecha: rk0.torneos[k].fecha, estado: 'terminado', jornada_actual: 1, n_jornadas: 1, n_participantes: 1, ganador: null }))] } };
for (const k of [1, 2, 3, 4, 5]) mapaBase[`f-t${k}/actual.json`] = { torneo: { id: 'f-t' + k, nombre: NOMBRES_T[k - 1], tipo: 'parejas' }, participantes: juegan[k], clasificacion: k === 3 ? clasi3 : [] };
const conPersonas = { ...mapaBase, 'personas.json': personasConLuis };
const sinPersonas = { ...mapaBase };                                                                    // sin personas.json (404)
const sinDatosSP = { ...conPersonas, 'f-t3/actual.json': { torneo: { id: 'f-t3', nombre: NOMBRES_T[2], tipo: 'parejas' }, participantes: [], clasificacion: [] } };

(async () => {
  const b = await chromium.launch();
  let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
  async function nueva(w, mapa) {
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, timezoneId: 'Europe/Madrid', locale: 'es-ES' });
    await K.recordarPrueba(ctx);
    await ctx.route('**/datos/_prueba/**', (route) => {
      const rel = new URL(route.request().url()).pathname.replace(/^.*\/datos\/_prueba\//, '');
      if (mapa[rel]) route.fulfill({ status: 200, contentType: 'application/json', body: sobre(mapa[rel]) }); else route.continue();
    });
    const pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    pg.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errs.push('consola: ' + m.text()));
    return { ctx, pg, errs };
  }
  const sinDesborde = (pg, sel) => pg.evaluate((s) => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(s)].every((e) => { const r = e.getBoundingClientRect(); return r.width === 0 || (r.left >= -1 && r.right <= innerWidth + 1); }), sel);
  const limpio = (t) => t.replace(/\s+/g, ' ').trim();
  const NOMBRE = (n) => `${jugadores[n].nombre} ${jugadores[n].apellido1}`;

  for (const [que, mapa] of [['con personas.json', conPersonas], ['sin personas.json', sinPersonas], ['con el SP sin datos a la vista', sinDatosSP]]) {
    for (const w of [320, 390]) {
      console.log(`${que} · ${w} px`);
      const { ctx, pg, errs } = await nueva(w, mapa);
      const ficha = async (i) => {
        await pg.goto(`${base}/ranking.html?r=ranking-ficha&${D}&j=${i + 1}`);
        await pg.waitForSelector('#ficha:not([hidden]) .puntos-ficha, #ficha:not([hidden]) .vacio');
        const f = pg.locator('#ficha');
        return { lis: (await f.locator('.puntos-ficha li').allInnerTexts()).map(limpio), hrefs: await f.locator('.puntos-ficha a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), vacio: await f.locator('.vacio').count() };
      };
      const sp = async (i) => { const f = await ficha(i); return { ...f, sp: f.lis.find((x) => x.startsWith('SUPER PRESTIGIO')) || null }; };
      const hayDatos = mapa !== sinDatosSP, hayCodigos = mapa === conPersonas;

      // 0 · con puntos
      assert.deepStrictEqual((await ficha(0)).lis, (hayDatos ? [] : ['SUPER PRESTIGIO DE PRUEBA 0']).concat(['TORNEO DOS 800', 'TORNEO UNO 900']), NOMBRE(0));
      // 1 a 3 · están en el SP con 0 puntos y otra forma del nombre: la errata, el segundo apellido que falta y su otro nombre de ese torneo
      for (const i of [1, 2, 3]) { const r = await sp(i); assert.strictEqual(r.sp, 'SUPER PRESTIGIO DE PRUEBA 0', NOMBRE(i) + ' ' + JSON.stringify(r.lis)); }
      bien('0 puntos con otra forma del nombre (errata, sin segundo apellido, otro nombre de ese torneo): sale en el SP con «0»');
      // 4 · solo por código
      const olga = await sp(4);
      assert.strictEqual(olga.sp, 'SUPER PRESTIGIO DE PRUEBA 0', 'Olga (por código, o con duda): ' + JSON.stringify(olga.lis));
      bien(hayCodigos ? 'identificada solo por su código: sale en el SP' : 'con código y sin forma de comprobarlo (sin personas.json o sin datos del torneo): con duda se enseña');
      // 5 · no está en ningún torneo con datos a la vista
      const berta = await ficha(5);
      if (hayCodigos) { assert.deepStrictEqual(berta.lis, []); assert.strictEqual(berta.vacio, 1); assert.strictEqual(limpio(await pg.locator('#ficha .vacio').innerText()), 'No aparece en ningún torneo de esta temporada.'); }
      else assert(berta.lis.length >= 1, 'con duda debe enseñar torneos: ' + JSON.stringify(berta.lis));
      bien(hayCodigos ? 'quien de verdad no está en un torneo con datos a la vista no sale en él, y si no sale en ninguno lo dice con su frase' : 'sin forma de comprobarlo, se enseña el torneo (mejor uno de más que esconder uno donde juega)');
      // 6 · se fue, con 0 puntos y con otro nombre
      const hugo = await sp(9);
      assert(hugo.sp && hugo.sp.includes('Abandonó o fue expulsado: no puntuó en este torneo') && hugo.sp.endsWith(' 0'), 'Hugo: ' + JSON.stringify(hugo.lis));
      bien('se fue, con 0 puntos y con otro nombre en el torneo: sale con la nota de abandono');
      // 7 · una pareja de la que solo se va uno (el ranking lo dice)
      if (hayDatos) {
        const nora = await sp(6), ivan = await sp(7);
        assert(nora.sp.includes('Abandonó o fue expulsado'), 'Nora: ' + nora.sp);
        assert(ivan.sp.startsWith('SUPER PRESTIGIO DE PRUEBA') && ivan.sp.includes('Su compañero de pareja se retiró') && !ivan.sp.includes('Abandonó') && ivan.sp.endsWith(' 300'), 'Iván: ' + ivan.sp);
        bien('pareja de la que solo se va uno: él sale con «Abandonó…», su compañero con puntos y «Su compañero de pareja se retiró», sin figurar como retirado');
      }
      // 8 · pareja retirada sin saber quién (y dos más retiradas por los datos del propio torneo)
      const sara = await sp(8), quim = await sp(10);
      if (hayDatos) {
        assert(sara.sp.includes('Su pareja se retiró del torneo') && sara.sp.endsWith(' 0'), 'Sara: ' + sara.sp);
        assert(quim.sp.includes('Su pareja se retiró del torneo') && !quim.sp.includes('Abandonó'), 'Quim: ' + quim.sp);
        bien('pareja retirada según los datos del torneo, sin saber quién: nota genérica de la pareja');
      }
      // 9 · enlaces: a su fila en la clasificación cuando se la encuentra; al torneo si no
      if (hayDatos) {
        const irene = await sp(1);
        assert(irene.hrefs.some((h) => /torneo\.html\?t=f-t3&ver=clasificacion&p=1\b/.test(h)), 'enlace a su fila: ' + irene.hrefs);
        const tomo = await sp(0);
        assert(tomo.hrefs.every((h) => !/ver=clasificacion/.test(h) && /t=f-t\d/.test(h)), 'sin fila en la clasificación: al torneo ' + tomo.hrefs);
        bien('el enlace lleva a su fila de la clasificación si se encuentra y, si no, al torneo');
      }
      // sin código, sin estar en el torneo y con datos a la vista: no sale ni con duda
      if (hayDatos) { const tomas = await ficha(11); assert.deepStrictEqual(tomas.lis, [], 'Tomás: ' + tomas.lis); bien('sin código y sin estar en ningún torneo con datos a la vista: no sale en ninguno (tampoco sin personas.json)'); }
      // 10 · un homónimo con otro código no es esta persona
      if (hayCodigos) { const luis = await ficha(12); assert(!luis.lis.some((x) => x.startsWith('SUPER PRESTIGIO')), 'Luis: ' + luis.lis); bien('con código distinto en el torneo, el mismo nombre no la une a otra persona'); }
      assert.strictEqual(await sinDesborde(pg, '#ficha *'), true, 'la ficha desborda a ' + w + ' px');
      assert.deepStrictEqual(errs, []);
      await ctx.close();
    }
  }
  await b.close();
  console.log(`\n${ok} comprobaciones correctas`);
})().catch((e) => { console.error(e); process.exit(1); });
