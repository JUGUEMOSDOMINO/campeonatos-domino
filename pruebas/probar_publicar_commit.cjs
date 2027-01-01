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

  console.log('Una publicación, un commit');
  const ID = 'campeonato-de-ejemplo-2027-01-01', J = `datos/${ID}/jornada_01.json`, A = `datos/${ID}/actual.json`, I = 'datos/indice.json';
  // Los pasos de una publicación de juguete, como los del panel: uno privado, dos archivos, el índice (que lee lo que acaba de escribir) y otro campeonato que no se toca.
  const pasos = (marcas, n = 1) => [
    { txt: 'nombres', privado: true, fn: async () => { marcas.privado = (marcas.privado || 0) + 1; } },
    { txt: 'jornada', fn: () => M.poner('web', J, JSON.stringify({ n }), 'Publicar') },
    { txt: 'actual', fn: () => M.poner('web', A, JSON.stringify({ n }), 'Publicar') },
    { txt: 'indice', fn: async () => { const i = await M.leer('web', I); const a = await M.leer('web', A); await M.poner('web', I, JSON.stringify({ torneos: [...i.json.torneos.filter((t) => t.id !== ID), { id: ID, n: a.json.n }] }), 'Publicar'); } },
  ];
  const web = async () => { const s = await simular(); await s.ponerWeb(I, JSON.stringify({ torneos: [{ id: 'otro' }] })); return s; };
  const publicar = (p) => M.ejecutar([M.unCommit(p, 'Publicar de prueba')]);
  const estado = async (s) => [await s.web(J), await s.web(A), await s.web(I)];
  const BIEN = [{ n: 1 }, { n: 1 }, { torneos: [{ id: 'otro' }, { id: ID, n: 1 }] }];
  const putsWeb = (s) => s.escrituras.filter((x) => x.repo === WEB).map((x) => x.ruta);
  const sinCommit = async (s) => { assert.strictEqual(s.commits.length, 0); assert.deepStrictEqual(putsWeb(s), []); assert.strictEqual(await s.web(A), null); };

  await ok('todo lo de la web entra en un solo commit, cifrado y con el autor de siempre; lo privado, una vez', async () => {
    const s = await web(), marcas = {};
    const dichos = [];
    const r = await M.ejecutar([M.unCommit(pasos(marcas), 'Publicar de prueba')], (t) => dichos.push(t));
    assert.strictEqual(r.error, null, r.error && r.error.message);
    assert.deepStrictEqual(r.hechos, ['nombres', 'jornada', 'actual', 'indice']); assert.deepStrictEqual(dichos, r.hechos);
    assert.deepStrictEqual(s.commits, [{ mensaje: 'Publicar de prueba', autor: M.AUTOR, rutas: [A, J, I].sort() }]);
    assert.deepStrictEqual(await estado(s), BIEN);
    assert.deepStrictEqual(putsWeb(s), []); assert.deepStrictEqual(s.enClaro, []); assert.strictEqual(marcas.privado, 1);
  });
  await ok('repetir lo que ya está publicado no hace otro commit', async () => {
    const s = await web();
    await publicar(pasos({}));
    assert.strictEqual((await publicar(pasos({}))).error, null);
    assert.strictEqual(s.commits.length, 1);
  });
  await ok('un borrado entra en el mismo commit', async () => {
    const s = await web();
    await publicar(pasos({}));
    await publicar([{ txt: 'quitar', fn: () => M.quitar('web', J, 'x') }, ...pasos({}, 2).slice(2)]);
    assert.strictEqual(s.commits.length, 2); assert.strictEqual(await s.web(J), null); assert.deepStrictEqual(s.commits[1].rutas, [A, J, I].sort());
  });
  await ok('si falla cualquier paso, la web no cambia; «Reintentar» lo termina sin repetir lo privado', async () => {
    for (let k = 0; k < 4; k++) {
      const s = await web(), marcas = {}, p = pasos(marcas), bueno = p[k].fn;
      p[k].fn = async () => { throw new M.ErrorGH(0, 'corte'); };
      const r = await publicar(p);
      assert.strictEqual(r.error.message, 'corte'); await sinCommit(s);
      assert.deepStrictEqual(r.hechos, k ? ['nombres'] : []);
      assert.strictEqual(r.pendientes.length, 1); assert.strictEqual(r.pendientes[0].txt, ['nombres', 'jornada', 'actual', 'indice'].slice(k ? 1 : 0).join('; '));
      p[k].fn = bueno;
      assert.strictEqual((await M.ejecutar(r.pendientes)).error, null);
      assert.strictEqual(s.commits.length, 1); assert.deepStrictEqual(await estado(s), BIEN); assert.strictEqual(marcas.privado, 1);
    }
  });
  const GIT = [['GET', '/git/ref/heads/main'], ['GET', '/git/commits/'], ['POST', '/git/trees'], ['POST', '/git/commits'], ['PATCH', '/git/refs/heads/main']];
  const falla = (s, [m, r], con, veces) => { let n = 0; s.fallar = (metodo, repo, ruta) => (metodo === m && ruta.startsWith(r) && n++ < veces ? con : null); };
  await ok('un corte o un error de GitHub en cualquier llamada se reintenta solo', async () => {
    for (const g of GIT) for (const con of ['red', 502]) {
      const s = await web();
      falla(s, g, con, 1);
      const r = await publicar(pasos({}));
      assert.strictEqual(r.error, null, g.join(' ') + ' ' + con + ' ' + (r.error && r.error.message));
      assert.strictEqual(s.commits.length, 1, g.join(' ')); assert.deepStrictEqual(putsWeb(s), [], g.join(' '));
    }
  });
  await ok('si el corte sigue, no cambia nada, no se va archivo a archivo y «Reintentar» lo termina', async () => {
    for (const g of GIT) for (const con of ['red', 502]) {
      const s = await web();
      falla(s, g, con, 99);
      const r = await publicar(pasos({}));
      assert(r.error, g.join(' ')); await sinCommit(s);
      s.fallar = null;
      assert.strictEqual((await M.ejecutar(r.pendientes)).error, null);
      assert.strictEqual(s.commits.length, 1); assert.deepStrictEqual(await estado(s), BIEN);
    }
  });
  await ok('se pierde la respuesta después de mover main: lo ve hecho y no lo repite', async () => {
    for (const perdida of ['red', 502, 422]) {
      const s = await web();
      s.trasMover = () => perdida;
      const r = await publicar(pasos({}));
      assert.strictEqual(r.error, null, String(perdida)); assert.strictEqual(s.commits.length, 1); assert.deepStrictEqual(putsWeb(s), []);
    }
  });
  await ok('otro dispositivo publica a la vez: se recalcula sobre lo suyo y no se pisa', async () => {
    const s = await web(), marcas = {};
    let hecho = false;
    s.antesDeEscribir = async (m) => { if (m === 'PATCH' && !hecho) { hecho = true; await s.ponerWeb(I, JSON.stringify({ torneos: [{ id: 'otro' }, { id: 'del-otro-dispositivo' }] })); } };
    assert.strictEqual((await publicar(pasos(marcas))).error, null);
    assert.deepStrictEqual((await s.web(I)).torneos.map((t) => t.id), ['otro', 'del-otro-dispositivo', ID]);
    assert.strictEqual(s.commits.length, 1); assert.strictEqual(marcas.privado, 1);
  });
  await ok('si main no para de moverse, avisa y no escribe nada', async () => {
    const s = await web();
    let n = 0;
    s.antesDeEscribir = async (m) => { if (m === 'PATCH') await s.ponerWeb(I, JSON.stringify({ torneos: [{ id: 'x' + ++n }] })); };
    const r = await publicar(pasos({}));
    assert(/a la vez/.test(r.error.message), r.error.message); await sinCommit(s); assert.strictEqual(n, 4);
  });
  await ok('GitHub rechaza esta forma (403, 409 o 422 al mover main; o en cualquier llamada): se publica como siempre, archivo a archivo y en el mismo orden', async () => {
    const casos = [403, 409, 422].map((c) => ['regla', c]).concat(GIT.flatMap((g) => [403, 404, 409, 422].map((c) => [g, c])));
    for (const [g, con] of casos) {
      const s = await web(), marcas = {};
      if (g === 'regla') s.regla = con; else falla(s, g, con, 99);
      const r = await publicar(pasos(marcas));
      const donde = String(g) + ' ' + con;
      assert.strictEqual(r.error, null, donde + ' ' + (r.error && r.error.message));
      assert.deepStrictEqual(r.hechos, ['nombres', 'jornada', 'actual', 'indice'], donde);
      assert.strictEqual(s.commits.length, 0, donde); assert.deepStrictEqual(putsWeb(s), [J, A, I], donde);
      assert.deepStrictEqual(await estado(s), BIEN, donde); assert.strictEqual(marcas.privado, 1, donde);
    }
  });
  await ok('archivo a archivo, un corte a medias deja lo de siempre: lo que falta, paso a paso', async () => {
    const s = await web();
    s.regla = 422;
    s.fallar = (m, repo, r) => (m === 'PUT' && r === A ? 500 : null);
    const r = await publicar(pasos({}));
    assert(r.error); assert.deepStrictEqual(r.hechos, ['nombres', 'jornada']); assert.deepStrictEqual(r.pendientes.map((p) => p.txt), ['actual', 'indice']);
    s.fallar = null;
    assert.strictEqual((await M.ejecutar(r.pendientes)).error, null);
    assert.deepStrictEqual(await estado(s), BIEN);
  });
  await ok('desde fuera no se puede usar la API de Git', async () => {
    await web();
    for (const [m, r] of [['GET', '/git/ref/heads/main'], ['POST', '/git/trees'], ['PATCH', '/git/refs/heads/main']]) await rechaza(M.llamar('web', r, { method: m, body: m === 'GET' ? undefined : '{}' }), /no permitida/);
  });
  await ok('lo que se puede mandar: árbol con base_tree y archivos normales de datos/, commit con un padre y el autor de siempre, mover main sin forzar al commit recién creado', async () => {
    const s = await simular();
    const h = (c) => c.repeat(40), sobre = JSON.stringify(await Cifra.cifrarTexto(s.clave, '{}'));
    const permiso = { cabeza: h('a'), base: h('b'), arbol: h('c'), commit: h('d') };
    const e = (x) => ({ path: J, mode: '100644', type: 'blob', content: sobre, ...x });
    const vale = (m, r, c) => M.gitPermitido(m, r, JSON.stringify(c), permiso);
    const arbol = (x, base = h('b')) => vale('POST', '/git/trees', { base_tree: base, tree: x });
    assert(arbol([e()])); assert(arbol([{ path: J, mode: '100644', type: 'blob', sha: null }]));
    assert(!vale('POST', '/git/trees', { tree: [e()] }), 'sin base_tree');
    assert(!arbol([e()], h('e')), 'otro base_tree'); assert(!arbol([]), 'vacío');
    for (const mal of [{ mode: '100755' }, { mode: '120000' }, { type: 'tree' }, { type: 'commit' }, { path: 'assets/mesa.js' }, { path: '.github/workflows/x.yml' }, { path: `datos/${ID}/../../x` }, { content: '{"en":"claro"}' }, { extra: 1 }]) assert(!arbol([e(mal)]), JSON.stringify(mal));
    assert(!arbol([{ path: 'datos/personas.json', mode: '100644', type: 'blob', sha: null }]), 'personas no se borra');
    const commit = { message: 'm', tree: h('c'), parents: [h('a')], author: M.AUTOR, committer: M.AUTOR };
    assert(vale('POST', '/git/commits', commit));
    for (const mal of [{ parents: [] }, { parents: [h('a'), h('b')] }, { parents: [h('e')] }, { tree: h('e') }, { author: { name: 'x', email: 'y@z' } }, { committer: undefined }]) assert(!vale('POST', '/git/commits', { ...commit, ...mal }), JSON.stringify(mal));
    const ref = '/git/refs/heads/main';
    assert(vale('PATCH', ref, { sha: h('d'), force: false }));
    assert(!vale('PATCH', ref, { sha: h('d'), force: true })); assert(!vale('PATCH', ref, { sha: h('d') })); assert(!vale('PATCH', ref, { sha: h('a'), force: false }), 'otro commit');
    assert(!vale('PATCH', '/git/refs/heads/otra', { sha: h('d'), force: false })); assert(!vale('DELETE', ref, {})); assert(!M.gitPermitido('PATCH', ref, JSON.stringify({ sha: h('d'), force: false }), null));
  });

  await ok('el ranking sacado de los datos entra en el mismo commit que el campeonato; si main se mueve, se saca otra vez de los datos de ese momento', async () => {
    const s = await web(), conWeb = (n) => JSON.stringify({ ...datos(), ajustes: { n_mejores: 7, web_id: 'ranking-de-prueba' }, n });
    s.poner(PROG, DATOS, conWeb(1));
    const R = 'datos/ranking-de-prueba/actual.json';
    let movida = false;
    const paso = { txt: 'ranking', fn: async () => {
      await M.publicarRankingDeDatos(TEMP, (d) => ({ n: d.n }), JSON.stringify, 'Ranking');
      if (!movida) { movida = true; s.poner(PROG, DATOS, conWeb(2)); await s.ponerWeb(I, JSON.stringify({ torneos: [{ id: 'otro' }, { id: 'de-otra-mesa' }] })); }
    } };
    const r = await publicar([...pasos({}), paso]);
    assert.strictEqual(r.error, null, r.error && r.error.message);
    assert.deepStrictEqual(s.commits.map((c) => c.rutas), [[A, J, I, R].sort()]);
    assert.deepStrictEqual(await s.web(R), { n: 2 }); assert.deepStrictEqual(s.enClaro, []);
  });

  console.log(`\n${hechos} bien, ${fallos} mal`);
  process.exit(fallos ? 1 : 0);
})();
