// assets/mesa.js sin navegador, contra GitHub simulado (pruebas/github_memoria.cjs): los datos del ranking en programas-domino y la publicación en un solo commit. Todo inventado.
// Uso: node pruebas/probar_publicar_commit.cjs
const assert = require('assert');
const { simular, M, WEB, PROG } = require('./github_memoria.cjs');

let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 8).join('\n       ')); } };

const TEMP = '2026-27', DATOS = `entregables/del_arbitro/ranking-fvd/datos_ranking_${TEMP}.json`;
const datos = () => ({ formato: 'ranking-fvd-datos', version: 1, temporada: TEMP, cerrada: false, ajustes: { n_mejores: 7 }, plazas_manual: { sp: [], open: [] },
  jugadores: [{ codigo: 'J001', nombre: 'Ada', apellido1: 'Arco', apellido2: 'Alto' }], licencias: [{ licencia: 90001, codigo: 'J001', desde: 2026 }], torneos: [] });
const conDatos = async (d) => { const s = await simular(); s.poner(PROG, DATOS, typeof d === 'string' ? d : JSON.stringify(d || datos())); return s; };
const leido = (s) => JSON.parse(s.repos[PROG].get(DATOS).texto);
const puts = (s, repo) => s.escrituras.filter((x) => x.repo === repo);
const rechaza = (p, re) => assert.rejects(p, (e) => re.test(e.message));

(async () => {
  console.log('Datos del ranking (programas-domino)');
  await ok('sin archivo no hay temporadas, se lee null y guardar no lo crea', async () => {
    const s = await simular();
    assert.deepStrictEqual(await M.temporadasRanking(), []);
    assert.strictEqual(await M.leerDatosRanking(TEMP), null);
    await rechaza(M.guardarDatosRanking(TEMP, (d) => d), /ya no está/);
    assert.strictEqual(s.escrituras.length, 0);
  });
  await ok('las temporadas salen la última primero y solo cuentan los archivos con ese nombre', async () => {
    const s = await conDatos();
    s.poner(PROG, DATOS.replace(TEMP, '2025-26'), '{}');
    s.poner(PROG, 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json', '{}');
    assert.deepStrictEqual(await M.temporadasRanking(), [TEMP, '2025-26']);
    assert.strictEqual(s.escrituras.length, 0);
  });
  await ok('un token sin programas-domino no se toma por «no hay archivo»', async () => {
    const s = await simular();
    const antes = globalThis.fetch;
    globalThis.fetch = async (url, op) => (String(url).includes('/' + PROG) ? { ok: false, status: 404, json: async () => ({}) } : antes(url, op));
    await rechaza(M.temporadasRanking(), /programas-domino/);
    assert.strictEqual(s.escrituras.length, 0);
  });
  await ok('guardar usa el sha de lo leído; si no cambia nada no escribe', async () => {
    const s = await conDatos();
    await M.guardarDatosRanking(TEMP, (d) => d);
    assert.strictEqual(s.escrituras.length, 0);
    const sha = s.repos[PROG].get(DATOS).sha;
    await M.guardarDatosRanking(TEMP, (d) => ({ ...d, cerrada: true }));
    assert.deepStrictEqual(puts(s, PROG).map((x) => x.sha), [sha]);
    assert.strictEqual(leido(s).cerrada, true);
  });
  await ok('dos mesas a la vez: relee y aplica encima de lo que guardó la otra', async () => {
    const s = await conDatos();
    let hecho = false;
    s.antesDeEscribir = async (m, repo, r) => { if (!hecho && r === DATOS) { hecho = true; s.poner(PROG, DATOS, JSON.stringify({ ...datos(), torneos: [{ col: 1, nombre: 'De la otra mesa', resultados: [] }] })); } };
    await M.guardarDatosRanking(TEMP, (d) => ({ ...d, torneos: [...d.torneos, { col: d.torneos.length + 1, nombre: 'Mío', resultados: [] }] }));
    assert.deepStrictEqual(leido(s).torneos.map((t) => [t.col, t.nombre]), [[1, 'De la otra mesa'], [2, 'Mío']]);
  });
  await ok('dañado (no es JSON, otro formato, otra temporada, listas rotas): no se escribe nada', async () => {
    for (const mal of ['{ "formato": ', JSON.stringify({ ...datos(), formato: 'otro' }), JSON.stringify({ ...datos(), version: 2 }), JSON.stringify({ ...datos(), temporada: '2025-26' }),
      JSON.stringify({ ...datos(), jugadores: null }), JSON.stringify({ ...datos(), torneos: [{ col: 'x', resultados: [] }] })]) {
      const s = await conDatos(mal);
      await rechaza(M.leerDatosRanking(TEMP), /dañado/);
      await rechaza(M.guardarDatosRanking(TEMP, (d) => ({ ...d, cerrada: true })), /dañado/);
      assert.strictEqual(s.escrituras.length, 0);
    }
  });
  await ok('lo que dejaría el archivo ilegible no se guarda', async () => {
    const s = await conDatos();
    await rechaza(M.guardarDatosRanking(TEMP, (d) => ({ ...d, torneos: {} })), /dañado/);
    assert.strictEqual(s.escrituras.length, 0);
  });
  await ok('su línea en DESCARGAS.md, una vez al día', async () => {
    const s = await conDatos();
    await M.anotarDatosRankingEnDescargas(TEMP, '2027-01-01');
    await M.anotarDatosRankingEnDescargas(TEMP, '2027-01-01');
    assert.strictEqual(puts(s, PROG).length, 1);
    assert(s.repos[PROG].get('entregables/DESCARGAS.md').texto.includes(`datos_ranking_${TEMP}.json`));
  });
  await ok('«Subir archivo» no puede sustituirlo; con otro nombre o en otra categoría, sí', async () => {
    await simular();
    const plan = (nombre, categoria) => () => M.planCopia(new Uint8Array([1]), nombre, categoria, 'Archivo de prueba');
    assert.throws(plan(`datos_ranking_${TEMP}.json`, 'Ranking FVD'), /datos del ranking/);
    plan('datos_ranking_mios.json', 'Ranking FVD')();
    plan(`datos_ranking_${TEMP}.json`, 'Otros')();
  });

  console.log(`\n${hechos} bien, ${fallos} mal`);
  process.exit(fallos ? 1 : 0);
})();
