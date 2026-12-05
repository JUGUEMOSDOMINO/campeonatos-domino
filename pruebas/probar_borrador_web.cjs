// Prueba de «Publicar» un borrador (Mesa.planPublicarBorrador) cuando el campeonato ya está en la web: tiene que comportarse como subir esas partidas directamente.
// Sin red ni navegador: una API de GitHub simulada en memoria (web cifrada, borradores en claro). Todo inventado.
// Uso: node pruebas/probar_borrador_web.cjs
const assert = require('assert');
const crypto = require('crypto');
globalThis.Cifra = require('../assets/cifra.js');
globalThis.Contrato = require('../assets/contrato.js');
globalThis.Persona = require('../assets/persona.js');
globalThis.Nombres = require('../assets/nombres.js');
const M = require('../assets/mesa.js');
const C = globalThis.Contrato;

let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 8).join('\n       ')); } };

/* ---------- campeonato inventado: 7 partidas; en la partida n gana la pareja 1 si n es impar y la 2 si es par ---------- */
const ID = 'torneo-de-borradores-de-ejemplo-2026-12-05';
const N = 7;
function partida(n, o = {}) {
  const final = n === N, ganan = n % 2 ? 1 : 2, pierden = 3 - ganan;
  return {
    version: '1.0', publicado: o.publicado || '2026-12-05T10:00:00Z',
    torneo: { id: ID, nombre: o.nombre || 'Torneo de Borradores de Ejemplo', tipo: o.tipo || 'parejas', temporada: '2026-2027', fecha: '2026-12-05', estado: final ? 'terminado' : 'en_juego', n_jornadas: N, n_participantes: 2, hay_b: false },
    jornada: { numero: n, completa: true, mesas_pendientes: 0 },
    participantes: [{ id: 1, corto: 'Pareja Uno', grupo: 'A' }, { id: 2, corto: 'Pareja Dos', grupo: 'A' }],
    clasificacion: [{ id: ganan, grupo: 'A', puesto: 1, gan: n, jug: n }, { id: pierden, grupo: 'A', puesto: 2, gan: 0, jug: n }],
    emparejamientos: [{ mesa: 1, grupo: 'A', izq: [1], dcha: [2], estado: 'jugada', p_izq: ganan === 1 ? 1 : 0, p_dcha: ganan === 2 ? 1 : 0, t_izq: 100, t_dcha: 90 }],
  };
}
const nn = (n) => String(n).padStart(2, '0');
const ruta = (f) => `datos/${ID}/${f}`;
const lista = (nums, o) => nums.map((n) => ({ numero: n, completa: true, publicado: (o && o.publicado) || '2026-12-05T10:00:00Z' }));
// Los archivos de un campeonato con las partidas `nums`: una por archivo y el actual.json de la más alta con su lista.
function archivos(nums, o = {}) {
  const f = {};
  for (const n of nums) f[`jornada_${nn(n)}.json`] = C.aTexto(partida(n, o));
  const ult = Math.max(...nums);
  f['actual.json'] = C.aTexto(C.conJornadas(partida(ult, o), lista(nums, o)));
  return f;
}
const entradaIndice = (n, o = {}) => ({ id: ID, nombre: o.nombre || 'Torneo de Borradores de Ejemplo', tipo: o.tipo || 'parejas', temporada: '2026-2027', fecha: '2026-12-05', estado: n === N ? 'terminado' : 'en_juego', jornada_actual: n, n_jornadas: N, n_participantes: 2,
  ganador: n === N ? { id: 1, corto: 'Pareja Uno' } : null });

/* ---------- GitHub simulado ---------- */
async function simular() {
  const cj = await Cifra.crearClaveJson('contraseña de la web de prueba');
  const s = { repos: { 'campeonatos-domino': new Map(), 'campeonatos-borradores': new Map() }, llamadas: [], enClaro: [], fallar: null, perderRespuesta: null, n: 0, clave: cj.clave, cj };
  s.poner = (repo, r, texto) => { s.repos[repo].set(r, { sha: crypto.createHash('sha1').update(String(++s.n)).digest('hex'), texto }); };
  s.ponerWeb = async (r, texto) => s.poner('campeonatos-domino', r, JSON.stringify(await Cifra.cifrarTexto(cj.clave, texto)) + '\n');
  s.web = async (r) => { const f = s.repos['campeonatos-domino'].get(r); return f ? JSON.parse(new TextDecoder().decode(await Cifra.descifrar(cj.clave, JSON.parse(f.texto)))) : null; };
  s.borr = (r) => { const f = s.repos['campeonatos-borradores'].get(r); return f ? JSON.parse(f.texto) : null; };
  s.poner('campeonatos-domino', 'datos/clave.json', JSON.stringify(cj.json));
  globalThis.fetch = async (url, op = {}) => {
    const u = new URL(url), metodo = op.method || 'GET';
    const m = /^\/repos\/JUGUEMOSDOMINO\/([^/]+)\/contents\/(.*)$/.exec(u.pathname);
    const res = (estado, o) => ({ ok: estado < 300, status: estado, json: async () => o });
    if (!m || !s.repos[m[1]]) return res(404, {});
    const repo = s.repos[m[1]], r = decodeURIComponent(m[2]);
    s.llamadas.push({ metodo, repo: m[1], ruta: r });
    const forzado = s.fallar && s.fallar(metodo, m[1], r);
    if (forzado) return res(forzado, {});
    if (metodo === 'GET') {
      const f = repo.get(r);
      if (f) return res(200, { sha: f.sha, content: Buffer.from(f.texto).toString('base64') });
      const hijos = new Map();
      for (const k of repo.keys()) if (k.startsWith(r + '/')) { const resto = k.slice(r.length + 1), nombre = resto.split('/')[0]; hijos.set(nombre, { name: nombre, type: resto.includes('/') ? 'dir' : 'file' }); }
      return hijos.size ? res(200, [...hijos.values()]) : res(404, {});
    }
    const c = JSON.parse(op.body), f = repo.get(r);
    if (metodo === 'PUT') {
      if (f && c.sha !== f.sha) return res(409, {});
      if (!f && c.sha) return res(422, {});
      const texto = Buffer.from(c.content, 'base64').toString('utf8');
      if (m[1] === 'campeonatos-domino' && r !== 'datos/clave.json' && !Cifra.esSobreTexto(texto)) s.enClaro.push(r);
      s.poner(m[1], r, texto);
      if (s.perderRespuesta && s.perderRespuesta(metodo, m[1], r)) return res(500, {}); // la escritura llegó, la respuesta no
      return res(201, {});
    }
    if (metodo === 'DELETE') { if (!f) return res(404, {}); if (c.sha !== f.sha) return res(409, {}); repo.delete(r); return res(200, {}); }
    return res(405, {});
  };
  M.token.usar('ghp_TOKEN_DE_PRUEBA');
  await M.estadoClave();
  assert.ok(await M.abrirClave('contraseña de la web de prueba', false));
  return s;
}
// Siembra: `web` / `borr` = { nums, n (partida del índice) } o null
async function escenario({ web, borr, entradaBorr }) {
  const s = await simular();
  const WEB = 'campeonatos-domino', BORR = 'campeonatos-borradores';
  if (web) {
    for (const [f, t] of Object.entries(archivos(web.nums, web.o))) await s.ponerWeb(ruta(f), t);
    await s.ponerWeb('datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T10:30:00Z', torneos: [{ id: 'otro-torneo-2026-11-01', nombre: 'Otro', tipo: 'parejas', fecha: '2026-11-01', estado: 'terminado' }, entradaIndice(Math.max(...web.nums), web.o)] }));
  }
  if (borr) {
    for (const [f, t] of Object.entries(archivos(borr.nums, borr.o))) s.poner(BORR, ruta(f), t);
    s.poner(BORR, 'datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T09:00:00Z', torneos: [entradaBorr || entradaIndice(Math.max(...borr.nums), borr.o)] }));
  }
  s.escrituras = () => s.llamadas.filter((x) => x.metodo !== 'GET');
  s.deLaWeb = () => s.escrituras().filter((x) => x.repo === WEB).map((x) => x.ruta);
  s.restoBorr = () => [...s.repos[BORR].keys()].filter((k) => k.startsWith(`datos/${ID}/`));
  s.numerosWeb = async () => (await s.web(ruta('actual.json'))).jornadas.map((x) => x.numero);
  s.archivosWeb = () => [...s.repos[WEB].keys()].filter((k) => k.startsWith(`datos/${ID}/`)).map((k) => k.split('/').pop()).sort();
  return s;
}
const publicar = async (s) => { const plan = await M.planPublicarBorrador(ID); const r = await M.ejecutar(plan.pasos); assert.strictEqual(r.error, null, r.error && r.error.message); return { plan, r }; };
// Las fechas de «publicado» cambian de una ejecución a otra (es el momento de publicar): para comparar se quitan.
const sinFecha = (o) => JSON.parse(JSON.stringify(o, (k, v) => (k === 'publicado' ? undefined : v)));
const vacio = async (s) => ({ ind: await s.web('datos/indice.json'), act: await s.web(ruta('actual.json')) });

(async () => {
  console.log('Borrador más antiguo que lo publicado');
  await ok('final de 7 en la web y borrador de 1 a 6: la final no cambia y se ven las 7', async () => {
    const s = await escenario({ web: { nums: [7] }, borr: { nums: [1, 2, 3, 4, 5, 6], o: { publicado: '2026-12-05T08:00:00Z' } } });
    const antes = await vacio(s), textoIndice = s.repos['campeonatos-domino'].get('datos/indice.json').texto;
    const plan = await M.planPublicarBorrador(ID);
    assert.deepStrictEqual([plan.mezcla, plan.reciente, plan.anade, plan.sustituye, plan.enWeb, plan.delBorrador], [true, false, [1, 2, 3, 4, 5, 6], [], 7, 6]);
    const r = await M.ejecutar(plan.pasos); assert.strictEqual(r.error, null);
    const ahora = await vacio(s);
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepStrictEqual(s.archivosWeb(), ['actual.json', ...[1, 2, 3, 4, 5, 6, 7].map((n) => `jornada_${nn(n)}.json`)]);
    const { jornadas: _a, ...a0 } = antes.act, { jornadas: _b, ...a1 } = ahora.act;
    assert.deepStrictEqual(a1, a0, 'actual.json: lo que no es la lista queda igual (clasificación, estado, ganador, partida 7)');
    assert.strictEqual(ahora.act.jornada.numero, 7); assert.strictEqual(ahora.act.torneo.estado, 'terminado'); assert.strictEqual(ahora.act.clasificacion[0].id, 1);
    assert.strictEqual(s.repos['campeonatos-domino'].get('datos/indice.json').texto, textoIndice, 'el índice no se toca');
    assert.deepStrictEqual(ahora.ind, antes.ind);
    assert.ok(!s.deLaWeb().includes('datos/indice.json'));
    assert.deepStrictEqual(Object.keys(ahora.act), Object.keys(antes.act), 'mismo orden de claves: «jornadas» sigue detrás de «jornada»');
    for (const n of [1, 2, 3, 4, 5, 6]) assert.deepStrictEqual((await s.web(ruta(`jornada_${nn(n)}.json`))).clasificacion, partida(n).clasificacion);
    assert.deepStrictEqual(s.restoBorr(), [], 'el borrador se borra al final');
    assert.strictEqual(s.borr('datos/indice.json').torneos.length, 0);
    assert.deepStrictEqual(s.enClaro, []);
  });
  await ok('lo mismo con 1 a 7 ya en la web: las seis del borrador se sustituyen y siguen saliendo las siete', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3, 4, 5, 6, 7] }, borr: { nums: [1, 2, 3, 4, 5, 6] } });
    const antes = await vacio(s);
    const { plan } = await publicar(s);
    assert.deepStrictEqual([plan.reciente, plan.anade, plan.sustituye], [false, [], [1, 2, 3, 4, 5, 6]]);
    const ahora = await vacio(s);
    assert.deepStrictEqual(ahora.act.jornadas.map((x) => x.numero), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepStrictEqual(ahora.ind, antes.ind);
    assert.strictEqual(ahora.act.torneo.estado, 'terminado'); assert.strictEqual(ahora.act.jornada.numero, 7);
    assert.deepStrictEqual(ahora.act.jornadas.filter((x) => x.numero === 7), antes.act.jornadas.filter((x) => x.numero === 7), 'la 7 no se toca');
    assert.deepStrictEqual(s.restoBorr(), []);
  });
  await ok('borrador de 1 a 3 con la web en la 5, que no estaba en el índice: se apunta con lo que hay en la web, sin cambiarlo', async () => {
    const s = await escenario({ web: { nums: [4, 5] }, borr: { nums: [1, 2, 3] } });
    await s.ponerWeb('datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T10:30:00Z', torneos: [] })); // la web tiene los archivos pero el índice no la lista
    await publicar(s);
    const ind = await s.web('datos/indice.json');
    assert.deepStrictEqual(ind.torneos.map((t) => [t.id, t.jornada_actual]), [[ID, 5]]);
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4, 5]);
  });

  console.log('Borrador más reciente que lo publicado');
  await ok('web en la 3 y borrador de 4 a 6: se añaden y la web pasa a la 6 (actual.json e índice del borrador)', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3] }, borr: { nums: [4, 5, 6] } });
    const { plan } = await publicar(s);
    assert.deepStrictEqual([plan.reciente, plan.anade, plan.sustituye], [true, [4, 5, 6], []]);
    const { ind, act } = await vacio(s);
    assert.strictEqual(act.jornada.numero, 6); assert.deepStrictEqual(act.jornadas.map((x) => x.numero), [1, 2, 3, 4, 5, 6]);
    assert.deepStrictEqual(act.clasificacion, partida(6).clasificacion);
    assert.deepStrictEqual(ind.torneos.find((t) => t.id === ID), entradaIndice(6));
    assert.deepStrictEqual(ind.torneos.map((t) => t.id), ['otro-torneo-2026-11-01', ID], 'conserva el sitio en la portada');
    assert.deepStrictEqual(s.restoBorr(), []);
  });
  await ok('web en la 5 y borrador de 5 a 7 (repite la 5): la sustituye, añade la 6 y la 7 y la final es la del borrador', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3, 4, 5] }, borr: { nums: [5, 6, 7] } });
    const { plan } = await publicar(s);
    assert.deepStrictEqual([plan.reciente, plan.anade, plan.sustituye], [true, [6, 7], [5]]);
    const { ind, act } = await vacio(s);
    assert.deepStrictEqual(act.jornadas.map((x) => x.numero), [1, 2, 3, 4, 5, 6, 7]);
    assert.strictEqual(act.torneo.estado, 'terminado');
    assert.deepStrictEqual(ind.torneos.find((t) => t.id === ID), entradaIndice(7));
  });
  await ok('las ediciones del actual.json del borrador (nombre) pasan a la web y al índice cuando es más reciente; nunca cuando es anterior', async () => {
    const s = await escenario({ web: { nums: [1, 2] }, borr: { nums: [3, 4] } });
    const a = JSON.parse(s.repos['campeonatos-borradores'].get(ruta('actual.json')).texto); a.torneo.nombre = 'Nombre editado';
    s.poner('campeonatos-borradores', ruta('actual.json'), C.aTexto(a));
    await publicar(s);
    const { ind, act } = await vacio(s);
    assert.deepStrictEqual([act.torneo.nombre, ind.torneos.find((t) => t.id === ID).nombre], ['Nombre editado', 'Nombre editado']);
    const s2 = await escenario({ web: { nums: [1, 2, 3, 4] }, borr: { nums: [1, 2] } });
    const b = JSON.parse(s2.repos['campeonatos-borradores'].get(ruta('actual.json')).texto); b.torneo.nombre = 'Nombre editado'; b.torneo.estado = 'terminado';
    s2.poner('campeonatos-borradores', ruta('actual.json'), C.aTexto(b));
    await publicar(s2);
    const w = await vacio(s2);
    assert.deepStrictEqual([w.act.torneo.nombre, w.act.torneo.estado, w.ind.torneos.find((t) => t.id === ID).nombre, w.ind.torneos.find((t) => t.id === ID).estado], ['Torneo de Borradores de Ejemplo', 'en_juego', 'Torneo de Borradores de Ejemplo', 'en_juego']);
  });

  console.log('Torneo que no estaba en la web, y el ranking: como siempre');
  await ok('un torneo nuevo se copia tal cual, se apunta en el índice y el borrador se borra', async () => {
    const s = await escenario({ web: null, borr: { nums: [1, 2, 3] } });
    const textos = Object.fromEntries(Object.entries(archivos([1, 2, 3])));
    const plan = await M.planPublicarBorrador(ID);
    assert.strictEqual(plan.mezcla, false);
    const r = await M.ejecutar(plan.pasos); assert.strictEqual(r.error, null);
    for (const [f, t] of Object.entries(textos)) assert.deepStrictEqual(await s.web(ruta(f)), JSON.parse(t), f + ' igual que en el borrador');
    assert.deepStrictEqual((await s.web('datos/indice.json')).torneos.map((t) => t.id), [ID]);
    assert.deepStrictEqual(s.restoBorr(), []);
    assert.deepStrictEqual(s.enClaro, []);
  });
  await ok('el ranking (sin partidas) se publica encima de lo que haya, como hoy', async () => {
    const idR = 'ranking-fvd-2026-27';
    const rk = (n) => ({ version: '1.3', publicado: '2026-12-05T09:00:00Z', torneo: { id: idR, nombre: 'Ranking inventado', tipo: 'ranking', estado: 'en_juego' }, ranking: { filas: [{ puesto: 1, nombre: 'Jugador ' + n }] } });
    const s = await simular();
    const fila = { id: idR, nombre: 'Ranking inventado', tipo: 'ranking', fecha: '2026-11-01', estado: 'en_juego' };
    await s.ponerWeb(`datos/${idR}/actual.json`, C.aTexto(rk('de la web')));
    await s.ponerWeb('datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-01T00:00:00Z', torneos: [fila] }));
    s.poner('campeonatos-borradores', `datos/${idR}/actual.json`, C.aTexto(rk('del borrador')));
    s.poner('campeonatos-borradores', 'datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T09:00:00Z', torneos: [fila] }));
    const plan = await M.planPublicarBorrador(idR);
    assert.strictEqual(plan.mezcla, false);
    assert.strictEqual((await M.ejecutar(plan.pasos)).error, null);
    assert.strictEqual((await s.web(`datos/${idR}/actual.json`)).ranking.filas[0].nombre, 'Jugador del borrador');
    assert.strictEqual([...s.repos['campeonatos-borradores'].keys()].filter((k) => k.startsWith(`datos/${idR}/`)).length, 0);
  });

  console.log('Si se corta a medias');
  const cortes = [
    ['al copiar una partida', (m, repo, r) => m === 'PUT' && repo === 'campeonatos-domino' && r === ruta('jornada_03.json')],
    ['al apuntar las partidas en actual.json', (m, repo, r) => m === 'PUT' && repo === 'campeonatos-domino' && r === ruta('actual.json')],
    ['al actualizar el índice de la web', (m, repo, r) => m === 'PUT' && repo === 'campeonatos-domino' && r === 'datos/indice.json'],
    ['al quitarlo del índice de borradores', (m, repo, r) => m === 'PUT' && repo === 'campeonatos-borradores' && r === 'datos/indice.json'],
    ['al borrar un archivo del borrador', (m, repo, r) => m === 'DELETE' && r === ruta('jornada_04.json')],
  ];
  const casos = [['borrador más antiguo', { web: { nums: [1, 2, 3, 4, 5, 6, 7] }, borr: { nums: [1, 2, 3, 4, 5, 6] } }], ['borrador más reciente', { web: { nums: [1, 2] }, borr: { nums: [3, 4, 5, 6] } }]];
  for (const [que, op] of casos) for (const [donde, falla] of cortes) {
    if (que === 'borrador más antiguo' && /índice de la web/.test(donde)) continue; // aquí el índice de la web no se toca: no hay paso que cortar
    await ok(`${que}, corte ${donde}: reintentar lo que falta termina igual que sin corte, sin duplicar`, async () => {
      const limpio = await escenario(op); await publicar(limpio);
      const esperado = { act: await limpio.web(ruta('actual.json')), ind: await limpio.web('datos/indice.json'), ficheros: limpio.archivosWeb() };
      const s = await escenario(op);
      const plan = await M.planPublicarBorrador(ID);
      let cortado = false;
      s.fallar = (m, repo, r) => { if (!cortado && falla(m, repo, r)) { cortado = true; return 500; } return null; };
      const antes = JSON.stringify([...s.repos['campeonatos-borradores'].keys()].sort());
      const r1 = await M.ejecutar(plan.pasos);
      assert.ok(r1.error, 'tenía que cortarse'); assert.ok(r1.pendientes.length > 0);
      const faltaBorrar = r1.pendientes.every((p) => /Quitar|Borrar|Actualizar indice.json \(borradores\)/.test(p.txt));
      if (!faltaBorrar) assert.strictEqual(JSON.stringify([...s.repos['campeonatos-borradores'].keys()].sort()), antes, 'mientras falte algo por subir a la web, el borrador sigue entero');
      s.fallar = null;
      const r2 = await M.ejecutar(r1.pendientes);
      assert.strictEqual(r2.error, null, r2.error && r2.error.message);
      assert.deepStrictEqual(sinFecha(await s.web(ruta('actual.json'))), sinFecha(esperado.act));
      assert.deepStrictEqual(sinFecha(await s.web('datos/indice.json')), sinFecha(esperado.ind));
      assert.deepStrictEqual(s.archivosWeb(), esperado.ficheros);
      const nums = await s.numerosWeb(); assert.deepStrictEqual(nums, [...new Set(nums)].sort((a, b) => a - b));
      assert.deepStrictEqual(s.restoBorr(), []);
      assert.strictEqual(s.borr('datos/indice.json').torneos.length, 0);
      assert.deepStrictEqual(s.enClaro, []);
    });
  }
  await ok('cortado antes de borrar nada del borrador y planteado otra vez desde cero (se cerró la página): termina igual y sin duplicar', async () => {
    const op = { web: { nums: [1, 2, 3, 4, 5, 6, 7] }, borr: { nums: [1, 2, 3, 4, 5, 6] } };
    const limpio = await escenario(op); await publicar(limpio);
    const s = await escenario(op);
    s.fallar = (m, repo, r) => (m === 'PUT' && repo === 'campeonatos-domino' && r === ruta('actual.json') ? 500 : null);
    assert.ok((await M.ejecutar((await M.planPublicarBorrador(ID)).pasos)).error);
    s.fallar = null;
    assert.strictEqual(s.restoBorr().length, 7, 'el borrador sigue entero');
    await publicar(s);
    assert.deepStrictEqual(sinFecha(await s.web(ruta('actual.json'))), sinFecha(await limpio.web(ruta('actual.json'))));
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepStrictEqual(s.restoBorr(), []);
  });
  await ok('repetir el plan entero dos veces seguidas no duplica nada', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3] }, borr: { nums: [2, 3, 4] } });
    const plan = await M.planPublicarBorrador(ID);
    const r = await M.ejecutar(plan.pasos); assert.strictEqual(r.error, null);
    const pasosWeb = plan.pasos.filter((p) => !/borradores|Borrar/.test(p.txt));
    assert.strictEqual((await M.ejecutar(pasosWeb)).error, null);
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4]);
  });

  console.log('Lo que dice antes de publicar');
  await ok('añade y sustituye salen bien separados, y con web igual o mayor «reciente» es verdad solo si la del borrador no es anterior', async () => {
    const s = await escenario({ web: { nums: [2, 3, 4] }, borr: { nums: [1, 2, 3, 4] } });
    const plan = await M.planPublicarBorrador(ID);
    assert.deepStrictEqual([plan.anade, plan.sustituye, plan.reciente, plan.unidad], [[1], [2, 3, 4], true, 'partida']);
  });
  await ok('una partida del borrador cuyo archivo no es la que dice ser no se publica', async () => {
    const s = await escenario({ web: { nums: [1] }, borr: { nums: [2, 3] } });
    s.poner('campeonatos-borradores', ruta('jornada_03.json'), C.aTexto(partida(2)));
    await assert.rejects(() => M.planPublicarBorrador(ID), /jornada_03\.json dice que es la partida 2/);
    assert.deepStrictEqual(s.escrituras(), []);
  });

  console.log('A. La web tiene partidas pero su actual.json falta o no vale: no se copia nada');
  const sinEscribir = (s) => assert.deepStrictEqual(s.escrituras(), [], 'no se escribe ni se borra nada');
  await ok('jornada_NN.json en la web y sin actual.json: para en el plan, en castellano', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3] }, borr: { nums: [4, 5] } });
    s.repos['campeonatos-domino'].delete(ruta('actual.json'));
    await assert.rejects(() => M.planPublicarBorrador(ID), /tiene partidas de este campeonato pero no su actual\.json/);
    sinEscribir(s);
  });
  await ok('actual.json de la web con el número como texto («5»): para en el plan', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3, 4, 5] }, borr: { nums: [1, 2] } });
    const a = await s.web(ruta('actual.json')); a.jornada.numero = '5';
    await s.ponerWeb(ruta('actual.json'), C.aTexto(a));
    await assert.rejects(() => M.planPublicarBorrador(ID), /número de la partida de su actual\.json/);
    sinEscribir(s);
  });
  await ok('actual.json de la web sin «jornada» y con partidas en la web: para en el plan', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3] }, borr: { nums: [4] } });
    const { jornada, ...sin } = await s.web(ruta('actual.json'));
    await s.ponerWeb(ruta('actual.json'), C.aTexto(sin));
    await assert.rejects(() => M.planPublicarBorrador(ID), /número de la partida/);
    sinEscribir(s);
  });
  await ok('una carpeta de la web sin partidas ni actual.json (un torneo que no estaba) se publica como hoy', async () => {
    const s = await escenario({ web: null, borr: { nums: [1, 2] } });
    s.poner('campeonatos-domino', `datos/${ID}/normativa.pdf.cifrado`, '{}'); // algo suelto que no es de datos
    const plan = await M.planPublicarBorrador(ID);
    assert.strictEqual(plan.mezcla, false);
    assert.strictEqual((await M.ejecutar(plan.pasos)).error, null);
    assert.deepStrictEqual(s.restoBorr(), []);
  });

  console.log('B. Si la web cambia entre el plan y la ejecución, no se pisa lo que no se marcó');
  const CAMBIADA = /La web ha cambiado: vuelve a abrir Publicar/;
  for (const [que, identica] of [['con otro contenido', false], ['con el mismo contenido que la del borrador', true]]) {
    await ok(`alguien publica la partida 4 en la web después del plan (${que}): para sin tocarla`, async () => {
      const s = await escenario({ web: { nums: [1, 2] }, borr: { nums: [3, 4, 5] } });
      const plan = await M.planPublicarBorrador(ID);
      assert.deepStrictEqual([plan.anade, plan.sustituye], [[3, 4, 5], []]);
      const ajena = identica ? partida(4, { publicado: '2026-12-05T08:00:00Z' }) : { ...partida(4), nombre_extra: 'otra versión', clasificacion: partida(5).clasificacion };
      const textoAjeno = C.aTexto(ajena);
      await s.ponerWeb(ruta('jornada_04.json'), textoAjeno);
      const r = await M.ejecutar(plan.pasos);
      assert.ok(r.error && CAMBIADA.test(r.error.message), r.error && r.error.message);
      assert.strictEqual(JSON.stringify(await s.web(ruta('jornada_04.json'))), JSON.stringify(JSON.parse(textoAjeno)), 'la 4 de la web sigue como la dejó el otro');
      assert.ok(!s.deLaWeb().includes(ruta('jornada_04.json')));
      assert.ok(!s.deLaWeb().includes(ruta('actual.json')), 'actual.json no se toca');
      assert.strictEqual(s.restoBorr().length, 4, 'el borrador sigue entero');
    });
  }
  await ok('la partida solo figura en la lista «jornadas» de la web (sin archivo): también para', async () => {
    const s = await escenario({ web: { nums: [1, 2] }, borr: { nums: [3, 4] } });
    const plan = await M.planPublicarBorrador(ID);
    const a = await s.web(ruta('actual.json')); a.jornadas.push({ numero: 4, completa: true, publicado: '2026-12-05T09:00:00Z' });
    await s.ponerWeb(ruta('actual.json'), C.aTexto(a));
    const r = await M.ejecutar(plan.pasos);
    assert.ok(r.error && CAMBIADA.test(r.error.message), r.error && r.error.message);
    assert.ok(!s.deLaWeb().includes(ruta('jornada_04.json')));
  });
  await ok('lo que sí estaba en «sustituye» (casilla marcada) se sigue sustituyendo aunque cambie en la web', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3] }, borr: { nums: [2, 3] } });
    const plan = await M.planPublicarBorrador(ID);
    assert.deepStrictEqual(plan.sustituye, [2, 3]);
    await s.ponerWeb(ruta('jornada_02.json'), C.aTexto({ ...partida(2), publicado: '2026-12-05T09:59:00Z' }));
    assert.strictEqual((await M.ejecutar(plan.pasos)).error, null);
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3]);
  });
  await ok('la escritura llegó pero falló la respuesta: «Reintentar» termina, sin duplicar y sin decir que la web ha cambiado', async () => {
    const op = { web: { nums: [1, 2] }, borr: { nums: [3, 4, 5] } };
    const limpio = await escenario(op); await publicar(limpio);
    const s = await escenario(op);
    const plan = await M.planPublicarBorrador(ID);
    let perdida = false;
    s.perderRespuesta = (m, repo, r) => { if (!perdida && m === 'PUT' && repo === 'campeonatos-domino' && r === ruta('jornada_04.json')) { perdida = true; return true; } return false; };
    const r1 = await M.ejecutar(plan.pasos);
    assert.ok(r1.error && perdida, 'se corta con la 4 ya escrita');
    assert.ok(s.repos['campeonatos-domino'].has(ruta('jornada_04.json')));
    const r2 = await M.ejecutar(r1.pendientes);
    assert.strictEqual(r2.error, null, r2.error && r2.error.message);
    assert.deepStrictEqual(sinFecha(await s.web(ruta('actual.json'))), sinFecha(await limpio.web(ruta('actual.json'))));
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4, 5]);
    assert.deepStrictEqual(s.archivosWeb(), limpio.archivosWeb());
    assert.deepStrictEqual(s.restoBorr(), []);
  });
  await ok('lo mismo si la que se pierde es una de las que sustituye', async () => {
    const op = { web: { nums: [1, 2, 3] }, borr: { nums: [2, 3, 4] } };
    const s = await escenario(op);
    const plan = await M.planPublicarBorrador(ID);
    let perdida = false;
    s.perderRespuesta = (m, repo, r) => { if (!perdida && m === 'PUT' && repo === 'campeonatos-domino' && r === ruta('jornada_03.json')) { perdida = true; return true; } return false; };
    const r1 = await M.ejecutar(plan.pasos); assert.ok(r1.error);
    assert.strictEqual((await M.ejecutar(r1.pendientes)).error, null);
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4]);
  });
  await ok('la respuesta se pierde, otro cambia esa partida en la web y se reintenta: para sin pisarla', async () => {
    const s = await escenario({ web: { nums: [1, 2] }, borr: { nums: [3, 4, 5] } });
    const plan = await M.planPublicarBorrador(ID);
    let perdida = false;
    s.perderRespuesta = (m, repo, r) => { if (!perdida && m === 'PUT' && repo === 'campeonatos-domino' && r === ruta('jornada_04.json')) { perdida = true; return true; } return false; };
    const r1 = await M.ejecutar(plan.pasos); assert.ok(r1.error);
    const ajena = C.aTexto({ ...partida(4), nombre_extra: 'cambiada por otro' });
    await s.ponerWeb(ruta('jornada_04.json'), ajena);
    const r2 = await M.ejecutar(r1.pendientes);
    assert.ok(r2.error && CAMBIADA.test(r2.error.message), r2.error && r2.error.message);
    assert.strictEqual(JSON.stringify(await s.web(ruta('jornada_04.json'))), JSON.stringify(JSON.parse(ajena)));
  });

  console.log('C. Los números de partida del borrador: enteros de 1 a n_jornadas');
  const conArchivo = (s, f, j) => s.poner('campeonatos-borradores', ruta(f), C.aTexto(j));
  for (const [que, web] of [['con el campeonato en la web', { nums: [1, 2] }], ['sin estar en la web', null]]) {
    await ok(`una partida mayor que n_jornadas (${que}): error claro y nada escrito`, async () => {
      const s = await escenario({ web, borr: { nums: [3, 4] } });
      conArchivo(s, 'jornada_08.json', partida(8));
      await assert.rejects(() => M.planPublicarBorrador(ID), /partida 8.*entre 1 y 7/);
      sinEscribir(s);
    });
    await ok(`la partida 0 (${que}): error claro y nada escrito`, async () => {
      const s = await escenario({ web, borr: { nums: [3, 4] } });
      conArchivo(s, 'jornada_00.json', partida(0));
      await assert.rejects(() => M.planPublicarBorrador(ID), /partida 0.*entre 1 y 7/);
      sinEscribir(s);
    });
    await ok(`número con decimales o como texto (${que}): error claro y nada escrito`, async () => {
      for (const malo of [2.5, '3', null]) {
        const s = await escenario({ web, borr: { nums: [3, 4] } });
        const j = partida(3); j.jornada.numero = malo; conArchivo(s, 'jornada_03.json', j);
        await assert.rejects(() => M.planPublicarBorrador(ID), /número|entre 1 y/);
        sinEscribir(s);
      }
    });
  }
  await ok('con n_jornadas mayor de 99 el límite sigue siendo 99', async () => {
    const s = await escenario({ web: { nums: [1, 2] }, borr: { nums: [3, 4] } });
    const a = JSON.parse(s.repos['campeonatos-borradores'].get(ruta('actual.json')).texto); a.torneo.n_jornadas = 150; a.jornada.numero = 100;
    s.poner('campeonatos-borradores', ruta('actual.json'), C.aTexto(a));
    await assert.rejects(() => M.planPublicarBorrador(ID), /entre 1 y 99/);
    sinEscribir(s);
  });

  console.log('D. actual.json de la web desaparece entre el plan y la ejecución');
  await ok('torneo eliminado de la web después del plan: mensaje en castellano y ningún archivo suelto', async () => {
    const s = await escenario({ web: { nums: [1, 2] }, borr: { nums: [3, 4] } });
    const plan = await M.planPublicarBorrador(ID);
    for (const k of [...s.repos['campeonatos-domino'].keys()]) if (k.startsWith(`datos/${ID}/`)) s.repos['campeonatos-domino'].delete(k);
    const r = await M.ejecutar(plan.pasos);
    assert.ok(r.error && /ya no está en la web/.test(r.error.message) && !/Cannot read/.test(r.error.message), r.error && r.error.message);
    assert.deepStrictEqual(s.deLaWeb(), [], 'no se escribió nada en la web');
    assert.deepStrictEqual(s.archivosWeb(), []);
    assert.strictEqual(s.restoBorr().length, 3, 'el borrador sigue entero');
  });
  await ok('solo se pierde actual.json (las partidas siguen): también para, sin escribir', async () => {
    const s = await escenario({ web: { nums: [1, 2] }, borr: { nums: [3, 4] } });
    const plan = await M.planPublicarBorrador(ID);
    s.repos['campeonatos-domino'].delete(ruta('actual.json'));
    const r = await M.ejecutar(plan.pasos);
    assert.ok(r.error && /ya no está en la web|actual\.json/.test(r.error.message) && !/Cannot read/.test(r.error.message), r.error && r.error.message);
    assert.deepStrictEqual(s.deLaWeb(), []);
  });

  console.log('E. La lista «jornadas» de la web con números como texto');
  await ok('«1», «2», «3» como texto: no se duplican, se cuenta bien lo que se sustituye y la lista queda con enteros', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3] }, borr: { nums: [3, 4] } });
    const a = await s.web(ruta('actual.json')); a.jornadas = a.jornadas.map((x) => ({ ...x, numero: String(x.numero) }));
    await s.ponerWeb(ruta('actual.json'), C.aTexto(a));
    const plan = await M.planPublicarBorrador(ID);
    assert.deepStrictEqual([plan.anade, plan.sustituye], [[4], [3]]);
    assert.strictEqual((await M.ejecutar(plan.pasos)).error, null);
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4]);
  });
  await ok('un número de la lista que no es un entero ni un texto de cifras: para en el plan', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3] }, borr: { nums: [4] } });
    const a = await s.web(ruta('actual.json')); a.jornadas[0].numero = 'uno';
    await s.ponerWeb(ruta('actual.json'), C.aTexto(a));
    await assert.rejects(() => M.planPublicarBorrador(ID), /lista de partidas/);
    sinEscribir(s);
  });

  console.log('F. Tipo sp y dos planes del mismo borrador intercalados');
  await ok('sp: añade jornadas, dice «jornada» y deja la web igual que subiéndolas directamente', async () => {
    const s = await escenario({ web: { nums: [1, 2], o: { tipo: 'sp' } }, borr: { nums: [3, 4], o: { tipo: 'sp' } } });
    const plan = await M.planPublicarBorrador(ID);
    assert.deepStrictEqual([plan.unidad, plan.anade, plan.sustituye, plan.reciente], ['jornada', [3, 4], [], true]);
    assert.strictEqual((await M.ejecutar(plan.pasos)).error, null);
    const { ind, act } = await vacio(s);
    assert.deepStrictEqual(act.jornadas.map((x) => x.numero), [1, 2, 3, 4]);
    assert.strictEqual(act.torneo.tipo, 'sp'); assert.strictEqual(ind.torneos.find((t) => t.id === ID).tipo, 'sp');
    assert.deepStrictEqual(s.restoBorr(), []);
  });
  await ok('sp: borrador anterior que sustituye jornadas; la clasificación de la web no cambia', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3, 4], o: { tipo: 'sp' } }, borr: { nums: [2, 3], o: { tipo: 'sp' } } });
    const antes = await vacio(s);
    const plan = await M.planPublicarBorrador(ID);
    assert.deepStrictEqual([plan.unidad, plan.sustituye, plan.reciente], ['jornada', [2, 3], false]);
    assert.strictEqual((await M.ejecutar(plan.pasos)).error, null);
    const ahora = await vacio(s);
    assert.deepStrictEqual(ahora.act.clasificacion, antes.act.clasificacion); assert.deepStrictEqual(ahora.act.jornadas.map((x) => x.numero), [1, 2, 3, 4]);
  });
  await ok('sp: sin actual.json en la web y con jornadas, para igual que en parejas', async () => {
    const s = await escenario({ web: { nums: [1, 2], o: { tipo: 'sp' } }, borr: { nums: [3], o: { tipo: 'sp' } } });
    s.repos['campeonatos-domino'].delete(ruta('actual.json'));
    await assert.rejects(() => M.planPublicarBorrador(ID), /actual\.json/);
    sinEscribir(s);
  });
  await ok('dos planes del mismo borrador intercalados: el segundo para al primer paso, no se pierde ni duplica nada', async () => {
    const op = { web: { nums: [1, 2] }, borr: { nums: [3, 4, 5] } };
    const limpio = await escenario(op); await publicar(limpio);
    const s = await escenario(op);
    const A = await M.planPublicarBorrador(ID), B = await M.planPublicarBorrador(ID);
    assert.strictEqual((await M.ejecutar([A.pasos[0]])).error, null);           // A escribe la 3
    const rB = await M.ejecutar([B.pasos[0]]);                                    // B quiere escribir la 3: ya no es lo que vio
    assert.ok(rB.error && CAMBIADA.test(rB.error.message), rB.error && rB.error.message);
    assert.strictEqual((await M.ejecutar(A.pasos.slice(1))).error, null);        // A termina
    assert.deepStrictEqual(sinFecha(await s.web(ruta('actual.json'))), sinFecha(await limpio.web(ruta('actual.json'))));
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4, 5]);
    assert.deepStrictEqual(s.restoBorr(), []);
    // B, vieja, ya con todo publicado y el borrador borrado, tampoco puede escribir nada
    const antes = s.escrituras().length;
    const rB2 = await M.ejecutar(B.pasos);
    assert.ok(rB2.error && CAMBIADA.test(rB2.error.message));
    assert.strictEqual(s.escrituras().length, antes, 'B no escribió nada');
  });
  await ok('dos planes intercalados paso a paso: ninguno sobrescribe al otro y un plan nuevo después termina bien', async () => {
    const op = { web: { nums: [1, 2] }, borr: { nums: [3, 4] } };
    const s = await escenario(op);
    const A = await M.planPublicarBorrador(ID), B = await M.planPublicarBorrador(ID);
    const errores = [];
    for (let i = 0; i < Math.max(A.pasos.length, B.pasos.length); i++) for (const P of [A, B]) if (P.pasos[i] && !P.parado) { const r = await M.ejecutar([P.pasos[i]]); if (r.error) { P.parado = true; errores.push(r.error.message); } }
    assert.ok(errores.some((e) => CAMBIADA.test(e)), 'uno de los dos para: ' + errores.join(' | '));
    assert.deepStrictEqual(await s.numerosWeb(), [1, 2, 3, 4]);
    const nums = await s.numerosWeb(); assert.deepStrictEqual(nums, [...new Set(nums)]);
  });

  console.log(`\n${hechos} bien, ${fallos} fallos`);
  process.exit(fallos ? 1 : 0);
})();
