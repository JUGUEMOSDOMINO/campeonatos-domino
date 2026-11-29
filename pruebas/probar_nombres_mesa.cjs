// Prueba de lo que mesa.js deja hacer con el archivo de nombres de los jugadores: escribir ESE archivo (y ningún otro nuevo) solo en programas-domino y solo en main,
// con sha para no pisar un cambio de otra mesa, y que nada de esto llegue al repositorio público ni a borradores. Sin red: una API de GitHub simulada en memoria. Todo inventado.
// Uso: node pruebas/probar_nombres_mesa.cjs
const assert = require('assert');
const crypto = require('crypto');
globalThis.Archivos = require('../assets/archivos.js');
globalThis.Nombres = require('../assets/nombres.js');
const M = require('../assets/mesa.js');
const N = globalThis.Nombres;

let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.message).split('\n').slice(0, 8).join('\n       ')); } };
const rechaza = async (fn, patron) => { let e = null; try { await fn(); } catch (x) { e = x; } assert.ok(e, 'tenía que rechazarlo'); if (patron) assert.ok(patron.test(e.message), e.message); return e; };

const RUTA = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
const OTRO_NOMBRE = (a) => N.registros([{ texto: 'Maty Ruiz', cod: 'J0001', elegido: true }], { jugadores: [{ codigo: 'J0001', ap1: 'Ruiz' }] }, { c: 'Torneo ' + a, f: '2026-11-2' + a });

// GitHub simulado: tres repositorios en memoria. `alEscribir` deja que la prueba haga que «otra mesa» guarde justo antes de nuestro PUT.
function simular() {
  const repos = { 'programas-domino': new Map(), 'campeonatos-domino': new Map(), 'campeonatos-borradores': new Map() };
  const s = { repos, llamadas: [], alEscribir: null, n: 0 };
  s.poner = (repo, ruta, texto) => { repos[repo].set(ruta, { sha: crypto.createHash('sha1').update(String(++s.n)).digest('hex'), texto }); };
  globalThis.fetch = async (url, op = {}) => {
    const u = new URL(url), metodo = op.method || 'GET';
    s.llamadas.push({ metodo, url, cuerpo: op.body ? JSON.parse(op.body) : null });
    const m = /^\/repos\/JUGUEMOSDOMINO\/([^/]+)\/contents\/(.*)$/.exec(u.pathname);
    const res = (estado, o) => ({ ok: estado < 300, status: estado, json: async () => o });
    if (!m || !repos[m[1]]) return res(404, {});
    const repo = repos[m[1]], ruta = decodeURIComponent(m[2]);
    if (metodo === 'GET') { const f = repo.get(ruta); return f ? res(200, { sha: f.sha, content: Buffer.from(f.texto).toString('base64') }) : res(404, {}); }
    if (s.alEscribir) { const h = s.alEscribir; s.alEscribir = null; h(); }
    const c = JSON.parse(op.body), f = repo.get(ruta);
    if (f && c.sha !== f.sha) return res(409, {});
    if (!f && c.sha) return res(422, {});
    s.poner(m[1], ruta, Buffer.from(c.content, 'base64').toString('utf8'));
    return res(201, {});
  };
  return s;
}
const escrituras = (s) => s.llamadas.filter((x) => x.metodo !== 'GET');

(async () => {
  M.token.usar('ghp_TOKEN_DE_PRUEBA');

  console.log('Qué rutas se pueden escribir');
  await ok('la ruta de mesa.js y la de nombres.js son la misma', () => { assert.strictEqual(M.RUTA_NOMBRES, N.RUTA); assert.strictEqual(M.RUTA_NOMBRES, RUTA); });
  await ok('en programas-domino solo la ruta exacta del archivo de nombres, además de lo de siempre', async () => {
    const s = simular();
    await M.guardarNombres(OTRO_NOMBRE(1));
    assert.deepStrictEqual(escrituras(s).map((x) => x.url.replace(/^.*\/contents\//, '')), [RUTA]);
  });
  await ok('cualquier otra ruta nueva del privado se rechaza antes de llamar a GitHub', async () => {
    const s = simular();
    for (const ruta of ['entregables/nombres_jugadores.json', 'entregables/ranking/nombres_jugadores.json', 'entregables/del_arbitro/nombres_jugadores.json', 'entregables/del_arbitro/ranking-fvd/sub/nombres_jugadores.json',
      'entregables/del_arbitro/ranking-fvd/../nombres_jugadores.json', 'entregables/del_arbitro/mantenimiento/nombres_jugadores.json', 'docs/nombres_jugadores.json', 'ranking/fuentes/nombres_jugadores.json', 'src/nombres_jugadores.json',
      'datos/nombres_jugadores.json', 'nombres_jugadores.json', 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json%2f..%2fx'])
      await rechaza(() => M.llamar('prog', `/contents/${ruta}`, { method: 'PUT', body: '{}' }), /no permitida|solo se escribe/i);
    assert.strictEqual(s.llamadas.length, 0);
  });
  await ok('al público y a borradores no se escribe nada fuera de las rutas de siempre, y el archivo de nombres tampoco', async () => {
    const s = simular();
    for (const clave of ['web', 'borr']) for (const ruta of [RUTA, 'datos/nombres_jugadores.json', 'datos/idx/nombres_jugadores.json', 'nombres_jugadores.json', 'entregables/nombres_jugadores.json', 'datos/ranking-2026/nombres.json']) {
      await rechaza(() => M.escribir(clave, ruta, '{"x":1}', null, 'x'), /no permitida/i);
      await rechaza(() => M.llamar(clave, `/contents/${ruta}`, { method: 'PUT', body: '{}' }), /no permitida/i);
    }
    assert.strictEqual(s.llamadas.length, 0);
  });
  await ok('el archivo de nombres no se escribe en la rama que no es main, ni con otro autor, ni por la subida de archivos', async () => {
    const s = simular();
    await M.guardarNombres(OTRO_NOMBRE(1));
    const c = escrituras(s)[0].cuerpo;
    assert.strictEqual(c.branch, 'main');
    assert.deepStrictEqual(c.author, M.AUTOR); assert.deepStrictEqual(c.committer, M.AUTOR);
    assert.ok(!/Maty|Ruiz|J0001/.test(c.message), 'el mensaje del commit no lleva nombres: ' + c.message);
    const bytes = new Uint8Array(Buffer.from('{}'));                                          // «Subir archivo» con ese nombre sustituiría el archivo de nombres
    assert.throws(() => M.planCopia(bytes, 'nombres_jugadores.json', 'Ranking FVD', 'Una descripción.'), /nombres de los jugadores|no vale/i);
    assert.doesNotThrow(() => M.planCopia(bytes, 'otro.json', 'Ranking FVD', 'Una descripción.'));
    assert.doesNotThrow(() => M.planCopia(bytes, 'nombres_jugadores.json', 'Torneos', 'Una descripción.'));
  });

  console.log('Leer, crear y mezclar con sha');
  await ok('sin archivo, lo crea (sin sha); con archivo, lo lee y añade sin quitar nada', async () => {
    const s = simular();
    assert.strictEqual(await M.leerNombres(), null);
    const r1 = await M.guardarNombres(OTRO_NOMBRE(1));
    assert.strictEqual(r1.creado, true);
    assert.strictEqual(escrituras(s)[0].cuerpo.sha, undefined);
    const sha0 = s.repos['programas-domino'].get(RUTA).sha;
    const r2 = await M.guardarNombres(OTRO_NOMBRE(2));
    assert.strictEqual(r2.creado, false);
    const f = await M.leerNombres();
    assert.ok(f.sha && f.datos.jugadores.J0001.formas.length === 2);
    assert.strictEqual(escrituras(s)[1].cuerpo.sha, sha0);                                     // con el sha de lo que había: no pisa un cambio ajeno
  });
  await ok('dos subidas casi a la vez: si otra mesa guardó entre medias, se relee, se mezcla, se reintenta una vez y no se pierde ningún nombre', async () => {
    const s = simular();
    await M.guardarNombres(OTRO_NOMBRE(1));
    const suya = N.registros([{ texto: 'Lola Mora', cod: 'J0003' }], { jugadores: [{ codigo: 'J0003', ap1: 'Mora' }] }, { c: 'Otra mesa', f: '2026-11-25' });
    s.alEscribir = () => s.poner('programas-domino', RUTA, N.aTexto(N.aplicar(N.leer(s.repos['programas-domino'].get(RUTA).texto).datos, suya)));
    const r = await M.guardarNombres(OTRO_NOMBRE(2));
    assert.strictEqual(r.reintentado, true);
    const d = N.leer(s.repos['programas-domino'].get(RUTA).texto).datos;
    assert.deepStrictEqual(Object.keys(d.jugadores).sort(), ['J0001', 'J0003']);
    assert.strictEqual(d.jugadores.J0001.formas.length, 2);
    assert.strictEqual(escrituras(s).length, 3);                                              // la creación, el intento que falló por el sha y el bueno
  });
  await ok('si vuelve a chocar, avisa con un mensaje claro y no deja el archivo a medias', async () => {
    const s = simular();
    await M.guardarNombres(OTRO_NOMBRE(1));
    const antes = s.repos['programas-domino'].get(RUTA).texto;
    const choca = () => { s.alEscribir = () => s.poner('programas-domino', RUTA, antes + ' '); };
    const original = globalThis.fetch;
    globalThis.fetch = async (url, op = {}) => { if (op.method === 'PUT') choca(); return original(url, op); };
    const e = await rechaza(() => M.guardarNombres(OTRO_NOMBRE(2)), /otra vez|a la vez/i);
    assert.ok(e.estado === 409 || e.estado === 422);
    assert.strictEqual(N.leer(s.repos['programas-domino'].get(RUTA).texto.trim()).error, undefined);
  });
  await ok('un archivo dañado en GitHub no se toca', async () => {
    const s = simular();
    s.poner('programas-domino', RUTA, 'esto no es json');
    await rechaza(() => M.guardarNombres(OTRO_NOMBRE(1)), /dañado|no es/i);
    assert.strictEqual(escrituras(s).length, 0);
    await rechaza(() => M.leerNombres(), /dañado|no es/i);
  });
  await ok('un fallo de conexión no corta a medias: lo dice y no escribe', async () => {
    simular();
    globalThis.fetch = async () => { throw new Error('sin red'); };
    await rechaza(() => M.guardarNombres(OTRO_NOMBRE(1)), /conexión/i);
  });

  console.log('Su línea en DESCARGAS.md');
  await ok('al crear el archivo anota su línea en «Ranking FVD»; al guardar otra vez solo cambia la fecha, y si no cambia nada no escribe', async () => {
    const s = simular();
    s.poner('programas-domino', 'entregables/DESCARGAS.md', '# Descargas\n\n## Ranking FVD\n\n| Archivo | Qué es | Fecha |\n|---|---|---|\n| `del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx` | Excel del ranking. | 2026-11-28 |\n');
    await M.anotarNombresEnDescargas('2026-11-29');
    const t1 = s.repos['programas-domino'].get('entregables/DESCARGAS.md').texto;
    assert.ok(/\| `del_arbitro\/ranking-fvd\/nombres_jugadores\.json` \| [^|]+ \| 2026-11-29 \|/.test(t1), t1);
    assert.ok(/## Ranking FVD\n\n\| Archivo \| Qué es \| Fecha \|\n\|---\|---\|---\|\n\| `del_arbitro\/ranking-fvd\/nombres_jugadores\.json`/.test(t1));
    assert.ok(!/Maty|J0001/.test(t1));
    const n = escrituras(s).length;
    await M.anotarNombresEnDescargas('2026-11-29');
    assert.strictEqual(escrituras(s).length, n);
    await M.anotarNombresEnDescargas('2026-12-01');
    assert.ok(/nombres_jugadores\.json` \| [^|]+ \| 2026-12-01 \|/.test(s.repos['programas-domino'].get('entregables/DESCARGAS.md').texto));
  });

  console.log('El Excel del ranking del árbitro');
  await ok('el primer relleno busca el Excel más reciente en del_arbitro/ranking-fvd/ (solo lee)', async () => {
    const s = simular();
    s.poner('programas-domino', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2025-26.xlsx', 'viejo');
    s.poner('programas-domino', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx', 'nuevo');
    s.poner('programas-domino', 'entregables/del_arbitro/ranking-fvd/otra_cosa.xlsx', 'otro');
    const orig = globalThis.fetch;
    globalThis.fetch = async (url, op = {}) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/git/trees/main')) return { ok: true, status: 200, json: async () => ({ tree: [...s.repos['programas-domino']].map(([path, f]) => ({ path, type: 'blob', sha: f.sha })) }) };
      const b = /\/git\/blobs\/([0-9a-f]{40})$/.exec(u.pathname);
      if (b) { const f = [...s.repos['programas-domino'].values()].find((x) => x.sha === b[1]); return { ok: true, status: 200, json: async () => ({ content: Buffer.from(f.texto).toString('base64') }) }; }
      return orig(url, op);
    };
    const r = await M.rankingDelArbitro();
    assert.strictEqual(r.nombre, 'Ranking_FVD_2026-27.xlsx');
    assert.strictEqual(Buffer.from(r.bytes).toString(), 'nuevo');
    assert.strictEqual(escrituras(s).length, 0);
  });

  console.log('Qué Excel del ranking se usa (un solo sitio decide)');
  const conArbol = (s) => {
    const orig = globalThis.fetch; s.arbol = 0;
    globalThis.fetch = async (url, op = {}) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/git/trees/main')) { s.arbol++; return { ok: true, status: 200, json: async () => ({ tree: [...s.repos['programas-domino']].map(([path, f]) => ({ path, type: 'blob', sha: f.sha })) }) }; }
      const b = /\/git\/blobs\/([0-9a-f]{40})$/.exec(u.pathname);
      if (b) { const f = [...s.repos['programas-domino'].values()].find((x) => x.sha === b[1]); return { ok: true, status: 200, json: async () => ({ content: Buffer.from(f.texto).toString('base64') }) }; }
      return orig(url, op);
    };
  };
  await ok('prefiere el del árbitro (del_arbitro/ranking-fvd/) al de entregables/ranking/, con una sola consulta del árbol', async () => {
    const s = simular();
    s.poner('programas-domino', 'entregables/ranking/Ranking_FVD_2026-27.xlsx', 'copia antigua');
    s.poner('programas-domino', 'entregables/del_arbitro/ranking-fvd/Ranking_FVD_2026-27.xlsx', 'del arbitro');
    conArbol(s);
    const r = await M.rankingExcel();
    assert.deepStrictEqual([r.nombre, Buffer.from(r.bytes).toString(), r.copiaAntigua], ['Ranking_FVD_2026-27.xlsx', 'del arbitro', false]);
    assert.strictEqual(s.arbol, 1);
  });
  await ok('si no hay el del árbitro, usa el de entregables/ranking/ y lo marca como copia que puede no estar al día', async () => {
    const s = simular();
    s.poner('programas-domino', 'entregables/ranking/Ranking_FVD_2026-27.xlsx', 'copia antigua');
    s.poner('programas-domino', 'entregables/ranking/Ranking_FVD_plantilla.xlsx', 'vacia');
    conArbol(s);
    const r = await M.rankingExcel();
    assert.deepStrictEqual([Buffer.from(r.bytes).toString(), r.copiaAntigua], ['copia antigua', true]);
  });
  await ok('sin ninguno, null', async () => { const s = simular(); conArbol(s); assert.strictEqual(await M.rankingExcel(), null); });

  console.log(`\n${hechos} bien, ${fallos} mal.`);
  process.exit(fallos ? 1 : 0);
})();
