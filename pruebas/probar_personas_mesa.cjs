// Prueba, sin red ni navegador, de datos/personas.json en la mesa (assets/mesa.js): se escribe leyendo antes y con el sha de lo leído, una entrada de campeonato se sustituye entera,
// publicar un borrador antiguo no la pisa, ocultar y eliminar la quitan y cambiar la contraseña la vuelve a cifrar. GitHub simulado en memoria; todo inventado.
// Uso: node pruebas/probar_personas_mesa.cjs
const assert = require('assert');
const crypto = require('crypto');
globalThis.Cifra = require('../assets/cifra.js');
globalThis.Contrato = require('../assets/contrato.js');
globalThis.Persona = require('../assets/persona.js');
globalThis.Nombres = require('../assets/nombres.js');
globalThis.Archivos = require('../assets/archivos.js');
const M = require('../assets/mesa.js');
const C = globalThis.Contrato, P = globalThis.Persona, NM = globalThis.Nombres;

let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 8).join('\n       ')); } };

const ID = 'torneo-de-personas-de-ejemplo-2026-12-05', OTRO = 'otro-torneo-de-ejemplo-2026-11-01';
const WEB = 'campeonatos-domino', BORR = 'campeonatos-borradores', PROG = 'programas-domino';
const RUTA_NOMBRES = 'entregables/del_arbitro/ranking-fvd/nombres_jugadores.json';
const nn = (n) => String(n).padStart(2, '0');
// Una partida con participantes con nombre: `gente` = { id: [jugador 1, jugador 2] } (nombre y primer apellido separados por un espacio).
function partida(n, gente, o = {}) {
  const part = Object.entries(gente).map(([id, [a, b]]) => { const [n1, p1] = a.split(' '), [n2, p2] = b.split(' '); return { id: +id, j1_nombre: n1, j1_apellido1: p1, j2_nombre: n2, j2_apellido1: p2, corto: `${p1}-${p2}`, grupo: 'A' }; });
  return { version: '1.0', publicado: o.publicado || '2026-12-05T10:00:00Z',
    torneo: { id: o.id || ID, nombre: 'Torneo de Personas de Ejemplo', tipo: 'parejas', temporada: '2026-2027', fecha: '2026-12-05', estado: 'en_juego', n_jornadas: 7, n_participantes: part.length, hay_b: false },
    jornada: { numero: n, completa: true, mesas_pendientes: 0 }, participantes: part,
    clasificacion: part.map((p, i) => ({ id: p.id, grupo: 'A', puesto: i + 1, gan: 1, jug: 1 })), emparejamientos: [] };
}
const archivos = (nums, gente, o) => { const f = {}; for (const n of nums) f[`jornada_${nn(n)}.json`] = C.aTexto(partida(n, gente, o)); f['actual.json'] = C.aTexto(C.conJornadas(partida(Math.max(...nums), gente, o), nums.map((n) => ({ numero: n, completa: true, publicado: (o && o.publicado) || '2026-12-05T10:00:00Z' })))); return f; };
const entrada = (n, id = ID) => ({ id, nombre: 'Torneo de Personas de Ejemplo', tipo: 'parejas', temporada: '2026-2027', fecha: '2026-12-05', estado: 'en_juego', jornada_actual: n, n_jornadas: 7, n_participantes: 2, ganador: null });

async function simular() {
  const cj = await Cifra.crearClaveJson('contraseña de la web de prueba');
  const s = { repos: { [WEB]: new Map(), [BORR]: new Map(), [PROG]: new Map() }, llamadas: [], fallar: null, trasLeer: null, n: 0, clave: cj.clave, cj, enClaro: [] };
  s.poner = (repo, r, texto) => { s.repos[repo].set(r, { sha: crypto.createHash('sha1').update(String(++s.n)).digest('hex'), texto }); };
  s.ponerWeb = async (r, texto) => s.poner(WEB, r, JSON.stringify(await Cifra.cifrarTexto(s.clave, texto)) + '\n');
  s.web = async (r, k) => { const f = s.repos[WEB].get(r); return f ? JSON.parse(new TextDecoder().decode(await Cifra.descifrar(k || s.clave, JSON.parse(f.texto)))) : null; };
  s.poner(WEB, 'datos/clave.json', JSON.stringify(cj.json));
  globalThis.fetch = async (url, op = {}) => {
    const u = new URL(url), metodo = op.method || 'GET';
    const m = /^\/repos\/JUGUEMOSDOMINO\/([^/]+)\/contents\/(.*)$/.exec(u.pathname);
    const res = (estado, o) => ({ ok: estado < 300, status: estado, json: async () => o });
    const mr = /^\/repos\/JUGUEMOSDOMINO\/([^/]+)$/.exec(u.pathname);
    if (mr && s.repos[mr[1]]) return s.sinAcceso === mr[1] ? res(404, {}) : res(200, { permissions: { push: true } });      // el repositorio entero: un token sin acceso a uno privado recibe 404
    if (!m || !s.repos[m[1]]) return res(404, {});
    if (s.sinAcceso === m[1]) return res(404, {});
    const repo = s.repos[m[1]], r = decodeURIComponent(m[2]);
    s.llamadas.push({ metodo, repo: m[1], ruta: r });
    const forzado = s.fallar && s.fallar(metodo, m[1], r);
    if (forzado) return res(forzado, {});
    if (metodo === 'GET') {
      const f = repo.get(r);
      if (f) { const salida = res(200, { sha: f.sha, content: Buffer.from(f.texto).toString('base64') }); if (s.trasLeer) await s.trasLeer(m[1], r); return salida; }
      const hijos = new Map();
      for (const k of repo.keys()) if (k.startsWith(r + '/')) { const resto = k.slice(r.length + 1), nombre = resto.split('/')[0]; hijos.set(nombre, { name: nombre, type: resto.includes('/') ? 'dir' : 'file' }); }
      if (!r.includes('/')) for (const k of repo.keys()) if (!k.includes('/')) hijos.set(k, { name: k, type: 'file' });
      return hijos.size ? res(200, [...hijos.values()]) : res(404, {});
    }
    const c = JSON.parse(op.body), f = repo.get(r);
    if (metodo === 'PUT') {
      if (f && c.sha !== f.sha) return res(409, {});
      if (!f && c.sha) return res(422, {});
      const texto = Buffer.from(c.content, 'base64').toString('utf8');
      if (m[1] === WEB && r !== 'datos/clave.json' && !Cifra.esSobreTexto(texto)) s.enClaro.push(r);
      s.poner(m[1], r, texto);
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
// El archivo de nombres: Matilde (J0001) y Pepe (no federado) en la pareja 1 del campeonato; Lola (J0003) y Rosa (no federada) en la 2.
const NOMBRES_BASE = () => NM.aplicar(NM.vacio(), [
  { op: 'forma', cod: 'J0001', t: 'Matilde Ruiz', n: 'Matilde', a: 'Ruiz', c: 'Torneo de Personas de Ejemplo', f: '2026-12-05', w: ID, u: 1, q: 1 },
  { op: 'nofed', t: 'Pepe Gil', c: 'Torneo de Personas de Ejemplo', f: '2026-12-05', w: ID, u: 1, q: 2 },
  { op: 'forma', cod: 'J0003', t: 'Lola Mora', n: 'Lola', a: 'Mora', c: 'Torneo de Personas de Ejemplo', f: '2026-12-05', w: ID, u: 2, q: 1 },
  { op: 'nofed', t: 'Rosa Gil', c: 'Torneo de Personas de Ejemplo', f: '2026-12-05', w: ID, u: 2, q: 2 }]);
async function escenario({ web, borr, nombres = NOMBRES_BASE() }) {
  const s = await simular();
  if (web) {
    for (const [f, t] of Object.entries(archivos(web.nums, web.gente, web.o))) await s.ponerWeb(`datos/${ID}/${f}`, t);
    await s.ponerWeb('datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T10:30:00Z', torneos: [entrada(Math.max(...web.nums))] }));
  }
  if (borr) {
    for (const [f, t] of Object.entries(archivos(borr.nums, borr.gente, borr.o))) s.poner(BORR, `datos/${ID}/${f}`, t);
    s.poner(BORR, 'datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T09:00:00Z', torneos: [entrada(Math.max(...borr.nums))] }));
  }
  if (nombres) s.poner(PROG, RUTA_NOMBRES, NM.aTexto(nombres));
  s.personas = async () => (s.repos[WEB].has('datos/personas.json') ? P.leer(await s.web('datos/personas.json')).datos : null);
  return s;
}
const ejecutar = async (plan) => { const r = await M.ejecutar(plan.pasos); assert.strictEqual(r.error, null, r.error && r.error.message); return r; };
const GENTE = { 1: ['Matilde Ruiz', 'Pepe Gil'], 2: ['Lola Mora', 'Rosa Gil'] };

(async () => {
  console.log('Al publicar un borrador');
  await ok('un campeonato nuevo deja en personas.json el código de cada jugador, cifrado y sin nombres; las personas sin sitio en el archivo de nombres no reciben ninguno', async () => {
    const nombres = NOMBRES_BASE(), cM = NM.codigoDeJ(nombres, 'J0001');
    const s = await escenario({ borr: { nums: [1], gente: { ...GENTE, 3: ['Eloy Sanz', 'Nuria Pons'] } }, nombres });
    await ejecutar(await M.planPublicarBorrador(ID));
    const pj = await s.personas();
    assert.strictEqual(Object.keys(pj.torneos[ID]).sort().join(), '1,2', 'la pareja 3 no está en el archivo de nombres: sin código');
    assert.strictEqual(pj.torneos[ID]['1'][0], cM); assert.strictEqual(NM.codigoDeJ(nombres, 'J0003'), pj.torneos[ID]['2'][0]);
    assert(P.esCodigo(pj.torneos[ID]['1'][1]) && P.esCodigo(pj.torneos[ID]['2'][1]) && pj.torneos[ID]['1'][1] !== pj.torneos[ID]['2'][1], 'Pepe y Rosa, cada uno con su código');
    assert.deepStrictEqual(s.enClaro, []);
    // Los nombres no se buscan en el texto cifrado (cambia cada vez y «Gil» sale por azar): se exige el sobre y se buscan en lo descifrado.
    assert(globalThis.Cifra.esSobreTexto(s.repos[WEB].get('datos/personas.json').texto), 'personas.json va cifrado');
    assert(!/Matilde|Ruiz|Gil/.test(JSON.stringify(await s.web('datos/personas.json'))), 'ni un nombre');
    assert(![...s.repos[BORR].keys()].some((k) => /personas/.test(k)), 'nada de personas en borradores');
  });
  await ok('otra mesa escribe personas.json entre la lectura y la escritura: se relee, se vuelve a calcular y no se pierde ninguna de las dos', async () => {
    const s = await escenario({ borr: { nums: [1], gente: GENTE } });
    const otra = P.nuevo(); let hecho = false;
    await s.ponerWeb('datos/personas.json', P.aTexto(P.vacio()));
    s.trasLeer = async (repo, r) => {                                                           // justo después de que el panel lea personas.json, otro dispositivo lo cambia
      if (repo === WEB && r === 'datos/personas.json' && !hecho) { hecho = true; await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.vacio(), OTRO, { 1: [otra, null] }))); }
    };
    await M.ejecutar((await M.planPublicarBorrador(ID)).pasos).then((r) => assert.strictEqual(r.error, null, r.error && r.error.message));
    const pj = await s.personas();
    assert(hecho, 'la prueba cambió el archivo en medio');
    assert.deepStrictEqual(pj.torneos[OTRO], { 1: [otra, null] }, 'lo de la otra mesa sigue ahí');
    assert(pj.torneos[ID] && pj.torneos[ID]['1'], 'y lo de este campeonato también');
  });
  await ok('si choca cuatro veces seguidas, avisa y no escribe nada a medias', async () => {
    const s = await escenario({ borr: { nums: [1], gente: GENTE } });
    let k = 0;
    s.trasLeer = async (repo, r) => { if (repo === WEB && r === 'datos/personas.json') await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.vacio(), OTRO, { 1: [P.nuevo(), null] }))); k++; };
    await s.ponerWeb('datos/personas.json', P.aTexto(P.vacio()));
    const r = await M.ejecutar((await M.planPublicarBorrador(ID)).pasos);
    assert(r.error && r.error.estado === 409, 'termina con el error del choque');
    assert(k >= 4, `lo intentó ${k} veces`);
  });
  await ok('personas.json dañado no se toca', async () => {
    const s = await escenario({ borr: { nums: [1], gente: GENTE } });
    await s.ponerWeb('datos/personas.json', '{"v":2}');
    const antes = s.repos[WEB].get('datos/personas.json').texto, r = await M.ejecutar((await M.planPublicarBorrador(ID)).pasos);
    assert(r.error && /dañado/.test(r.error.message), r.error && r.error.message);
    assert.strictEqual(s.repos[WEB].get('datos/personas.json').texto, antes);
  });

  console.log('Cuando no se puede leer el archivo de nombres');
  const entradaVieja = async (s, mapa = { 1: [P.nuevo(), P.nuevo()], 2: [P.nuevo(), null] }) => { await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.vacio(), ID, mapa))); return s.repos[WEB].get('datos/personas.json').texto; };
  for (const [que, hacer] of [['un 403', (s) => { s.fallar = (m, repo, r) => (repo === PROG && r === RUTA_NOMBRES ? 403 : null); }], ['un 500', (s) => { s.fallar = (m, repo, r) => (repo === PROG && r === RUTA_NOMBRES ? 500 : null); }],
    ['un archivo dañado', (s) => { s.poner(PROG, RUTA_NOMBRES, '{"version":9}'); }]]) {
    await ok(`${que} al leer el archivo de nombres: el paso falla (sale «Reintentar»), la entrada del campeonato sigue como estaba y, arreglado, el reintento la calcula`, async () => {
      const s = await escenario({ borr: { nums: [1], gente: GENTE } }), antes = await entradaVieja(s), bueno = s.repos[PROG].get(RUTA_NOMBRES).texto;
      hacer(s);
      const r = await M.ejecutar((await M.planPublicarBorrador(ID)).pasos);
      assert(r.error, 'termina con error');
      assert(r.pendientes.some((p) => /personas\.json/.test(p.txt)), 'queda pendiente el paso de los códigos: «Reintentar» lo repite');
      assert.strictEqual(s.repos[WEB].get('datos/personas.json').texto, antes, 'la entrada no se borra ni se cambia');
      s.fallar = null; s.poner(PROG, RUTA_NOMBRES, bueno);
      const r2 = await M.ejecutar(r.pendientes); assert.strictEqual(r2.error, null);
      assert.deepStrictEqual(Object.keys((await s.personas()).torneos[ID]).sort(), ['1', '2']);
      assert.notStrictEqual(s.repos[WEB].get('datos/personas.json').texto, antes, 'ahora sí lleva los códigos del archivo de nombres');
    });
  }
  await ok('en la revisión de varios campeonatos (lote), un error al leer el archivo de nombres también se lanza y no toca personas.json', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE } }), antes = await entradaVieja(s);
    s.fallar = (m, repo, r) => (repo === PROG && r === RUTA_NOMBRES ? 500 : null);
    await assert.rejects(() => M.pasoPersonasLote([{ id: ID, participantes: M.participantesDe(partida(1, GENTE)) }], 'x').fn(), (e) => e.estado === 500);
    s.fallar = null; s.sinAcceso = PROG;
    await assert.rejects(() => M.pasoPersonasLote([{ id: ID, participantes: M.participantesDe(partida(1, GENTE)) }], 'x').fn(), /archivo de nombres/);
    assert.strictEqual(s.repos[WEB].get('datos/personas.json').texto, antes);
  });
  await ok('sin acceso a programas-domino (404 del repositorio privado) y con los mismos participantes que había, la entrada no se toca', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE }, borr: { nums: [2], gente: GENTE } }), antes = await entradaVieja(s);
    s.sinAcceso = PROG;
    const plan = await M.planPublicarBorrador(ID); assert.strictEqual(plan.reciente, true);
    await ejecutar(plan);
    assert.strictEqual(s.repos[WEB].get('datos/personas.json').texto, antes);
  });
  await ok('sin acceso y con participantes distintos, no queda ningún código del campeonato (podría señalar a otra persona)', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE }, borr: { nums: [2], gente: { 1: ['Eloy Sanz', 'Nuria Pons'], 2: ['Lola Mora', 'Rosa Gil'] } } });
    const otro = P.nuevo(); await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.conTorneo(P.vacio(), ID, { 1: [P.nuevo(), P.nuevo()], 2: [P.nuevo(), null] }), OTRO, { 1: [otro, null] })));
    s.sinAcceso = PROG;
    await ejecutar(await M.planPublicarBorrador(ID));
    const pj = await s.personas();
    assert.strictEqual(pj.torneos[ID], undefined, 'la entrada de este campeonato se quita');
    assert.deepStrictEqual(pj.torneos[OTRO], { 1: [otro, null] }, 'las de otros campeonatos no');
  });
  await ok('un archivo de nombres que de verdad no existe (el repositorio sí se alcanza) sigue quitando la entrada, como antes', async () => {
    const s = await escenario({ borr: { nums: [1], gente: GENTE }, nombres: null });
    await entradaVieja(s);
    await ejecutar(await M.planPublicarBorrador(ID));
    assert.strictEqual((await s.personas()).torneos[ID], undefined);
  });
  await ok('al volver a escribir los códigos, el mapa de alias de personas.json es el del archivo de nombres entero: un alias que ya no está desaparece', async () => {
    const nombres = NOMBRES_BASE(), cP = NM.codigoDeJ(nombres, 'J0001'), viejo = P.nuevo();
    const s = await escenario({ borr: { nums: [1], gente: GENTE }, nombres });
    await s.ponerWeb('datos/personas.json', P.aTexto(P.conAlias(P.vacio(), { [viejo]: cP })));
    await ejecutar(await M.planPublicarBorrador(ID));
    assert.deepStrictEqual((await s.personas()).alias, {}, 'el archivo de nombres no tiene ese alias');
  });

  await ok('la revisión (lote con «limpiar») quita de personas.json los campeonatos que ya no están en el índice de la web y deja los demás; sin índice no quita nada', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE } });
    const x = P.nuevo(), y = P.nuevo();
    await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.conTorneo(P.vacio(), 'campeonato-que-ya-no-esta-2026-01-01', { 1: [x, null] }), OTRO, { 1: [y, null] })));
    await s.ponerWeb('datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T10:30:00Z', torneos: [entrada(1), entrada(1, OTRO)] }));
    const lista = [{ id: ID, participantes: M.participantesDe(partida(1, GENTE)) }];
    await M.pasoPersonasLote(lista, 'x').fn();
    assert.deepStrictEqual(Object.keys((await s.personas()).torneos).sort(), ['campeonato-que-ya-no-esta-2026-01-01', ID, OTRO].sort(), 'sin «limpiar» no se quita nada, como antes');
    await M.pasoPersonasLote(lista, 'x', { limpiar: true }).fn();
    const pj = await s.personas();
    assert.deepStrictEqual(Object.keys(pj.torneos).sort(), [ID, OTRO].sort(), 'el que ya no está en el índice se va');
    assert.deepStrictEqual(pj.torneos[OTRO], { 1: [y, null] }, 'el que sigue en el índice (y no se revisó) no se toca');
    s.repos[WEB].delete('datos/indice.json');
    await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(pj, 'otro-que-sobra-2026-02-02', { 1: [x, null] })));
    await M.pasoPersonasLote(lista, 'x', { limpiar: true }).fn();
    assert(Object.keys((await s.personas()).torneos).includes('otro-que-sobra-2026-02-02'), 'si no se puede leer el índice, no se quita nada');
  });
  console.log('Recalcular, no mezclar');
  await ok('un campeonato ya en la web: al publicar una partida más reciente, su entrada se sustituye entera con los números de pareja de ahora', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE }, borr: { nums: [2], gente: { 5: ['Matilde Ruiz', 'Pepe Gil'] } },
      nombres: NM.aplicar(NOMBRES_BASE(), [{ op: 'forma', cod: 'J0001', t: 'Matilde Ruiz', n: 'Matilde', a: 'Ruiz', c: 'Torneo de Personas de Ejemplo', f: '2026-12-05', w: ID, u: 5, q: 1 }, { op: 'nofed', t: 'Pepe Gil', c: 'Torneo de Personas de Ejemplo', f: '2026-12-05', w: ID, u: 5, q: 2 }]) });
    await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.vacio(), ID, { 1: [P.nuevo(), P.nuevo()], 2: [P.nuevo(), null] })));
    await ejecutar(await M.planPublicarBorrador(ID));
    const pj = await s.personas();
    assert.deepStrictEqual(Object.keys(pj.torneos[ID]), ['5'], 'solo la pareja 5; la 1 y la 2 de antes ya no valen');
  });
  await ok('un borrador anterior a lo publicado no cambia la entrada del campeonato', async () => {
    const s = await escenario({ web: { nums: [3], gente: GENTE }, borr: { nums: [1, 2], gente: { 9: ['Matilde Ruiz', 'Pepe Gil'] }, o: { publicado: '2026-12-05T08:00:00Z' } } });
    await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.vacio(), ID, { 1: [P.nuevo(), P.nuevo()] })));
    const antes = s.repos[WEB].get('datos/personas.json').texto;
    const plan = await M.planPublicarBorrador(ID); assert.strictEqual(plan.reciente, false);
    await ejecutar(plan);
    assert.strictEqual(s.repos[WEB].get('datos/personas.json').texto, antes, 'ni se vuelve a escribir');
  });
  await ok('repetir el plan entero no cambia nada la segunda vez ni reparte otros códigos', async () => {
    const s = await escenario({ borr: { nums: [1], gente: GENTE } });
    const plan = await M.planPublicarBorrador(ID); await ejecutar(plan);
    const una = s.repos[WEB].get('datos/personas.json').texto, escrituras = s.llamadas.filter((x) => x.metodo === 'PUT' && x.ruta === 'datos/personas.json').length;
    await ejecutar(plan);
    assert.strictEqual(s.repos[WEB].get('datos/personas.json').texto, una);
    assert.strictEqual(s.llamadas.filter((x) => x.metodo === 'PUT' && x.ruta === 'datos/personas.json').length, escrituras, 'no se escribe de nuevo');
  });

  console.log('Ocultar, eliminar y cambiar la contraseña');
  await ok('ocultar quita la entrada del campeonato y deja las demás', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE } });
    const x = P.nuevo(); await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.conTorneo(P.vacio(), ID, { 1: [P.nuevo(), P.nuevo()] }), OTRO, { 1: [x, null] })));
    await ejecutar(await M.planOcultar(ID));
    const pj = await s.personas();
    assert.strictEqual(pj.torneos[ID], undefined); assert.deepStrictEqual(pj.torneos[OTRO], { 1: [x, null] });
  });
  await ok('eliminar de la web quita la entrada y los sitios de ese campeonato del archivo de nombres; eliminar un borrador no toca personas.json', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE } });
    await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.vacio(), ID, { 1: [P.nuevo(), P.nuevo()] })));
    assert(JSON.stringify(NM.leer(s.repos[PROG].get(RUTA_NOMBRES).texto).datos).includes(`"w":"${ID}"`));
    const antes = s.repos[WEB].get('datos/personas.json').texto;
    s.poner(BORR, 'datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-05T09:00:00Z', torneos: [] }));
    await ejecutar(await M.planEliminar('borr', ID));
    assert.strictEqual(s.repos[WEB].get('datos/personas.json').texto, antes);
    await ejecutar(await M.planEliminar('web', ID));
    assert.deepStrictEqual((await s.personas()).torneos, {}, 'sin su entrada');
    assert(!JSON.stringify(NM.leer(s.repos[PROG].get(RUTA_NOMBRES).texto).datos).includes(`"w":"${ID}"`), 'y sin sus sitios en el archivo de nombres');
  });
  await ok('cambiar la contraseña vuelve a cifrar personas.json con la clave nueva', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE } });
    const x = P.nuevo(); await s.ponerWeb('datos/personas.json', P.aTexto(P.conTorneo(P.vacio(), ID, { 1: [x, null] })));
    const nueva = await Cifra.crearClaveJson('otra contraseña de prueba');
    const plan = await M.planRecifrar(nueva);
    assert(plan.pasos.some((p) => /personas\.json/.test(p.txt)), plan.pasos.map((p) => p.txt).join(' | '));
    for (const p of plan.pasos.filter((p) => /^Cifrar /.test(p.txt))) await p.fn();
    const abierto = P.leer(await s.web('datos/personas.json', nueva.clave)).datos;
    assert.deepStrictEqual(abierto.torneos[ID], { 1: [x, null] });
    await assert.rejects(() => s.web('datos/personas.json', s.clave), 'con la clave de antes ya no abre');
  });

  console.log('Cambiar cómo sale una persona en un campeonato publicado');
  await ok('reescribe los archivos de ESE campeonato cambiando solo ese nombre: resultados, lista «jornadas» y fechas «publicado» quedan igual; el nombre corto se rehace; otro campeonato no se toca', async () => {
    const s = await escenario({ web: { nums: [1, 2, 3], gente: GENTE, o: { publicado: '2026-12-05T10:00:00Z' } } });
    for (const [f, t] of Object.entries(archivos([1], GENTE, { id: OTRO }))) await s.ponerWeb(`datos/${OTRO}/${f}`, t);
    const antesOtro = s.repos[WEB].get(`datos/${OTRO}/actual.json`).texto;
    const antes = await Promise.all(['jornada_01.json', 'jornada_02.json', 'jornada_03.json', 'actual.json'].map((f) => s.web(`datos/${ID}/${f}`)));
    const plan = await M.planCambiarNombres(ID, [{ u: 1, q: 1, de: 'Matilde Ruiz', a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }], 'Cambiar nombres');
    assert.strictEqual(plan.archivos, 4);
    await ejecutar(plan);
    const despues = await Promise.all(['jornada_01.json', 'jornada_02.json', 'jornada_03.json', 'actual.json'].map((f) => s.web(`datos/${ID}/${f}`)));
    despues.forEach((d, i) => {
      const p = d.participantes.find((x) => x.id === 1);
      assert.deepStrictEqual([p.j1_nombre, p.j1_apellido1, p.j1_apellido2, p.corto], ['Matilde', 'Ruiz', 'Soler', 'Ruiz-Gil'], `archivo ${i}`);
      const { participantes: _a, ...resto0 } = antes[i], { participantes: _b, ...resto1 } = d;
      assert.deepStrictEqual(resto1, resto0, 'todo lo demás igual (resultados, jornadas, publicado)');
      assert.deepStrictEqual(d.participantes.find((x) => x.id === 2), antes[i].participantes.find((x) => x.id === 2), 'los otros participantes igual');
      assert.deepStrictEqual([d.participantes.find((x) => x.id === 1).j2_nombre, d.participantes.find((x) => x.id === 1).j2_apellido1], ['Pepe', 'Gil']);
    });
    assert.strictEqual(s.repos[WEB].get(`datos/${OTRO}/actual.json`).texto, antesOtro, 'otro campeonato intacto');
    const escrituras = s.llamadas.filter((x) => x.metodo === 'PUT').length;
    await ejecutar(await M.planCambiarNombres(ID, [{ u: 1, q: 1, de: 'Matilde Ruiz', a: { n: 'Matilde', a: 'Ruiz', a2: 'Soler' } }], 'otra vez'));
    assert.strictEqual(s.llamadas.filter((x) => x.metodo === 'PUT').length, escrituras, 'repetirlo no escribe nada');
    assert.deepStrictEqual(s.enClaro, []);
  });
  await ok('si se corta a mitad, «Reintentar» termina sin tocar lo ya hecho', async () => {
    const s = await escenario({ web: { nums: [1, 2], gente: GENTE } });
    const cambios = [{ u: 2, q: 2, de: 'Rosa Gil', a: { n: 'Rosa', a: 'Gil', a2: 'Sol' } }];
    s.fallar = (m, repo, r) => (m === 'PUT' && r === `datos/${ID}/jornada_02.json` ? 500 : null);
    const plan = await M.planCambiarNombres(ID, cambios, 'x'), r = await M.ejecutar(plan.pasos);
    assert(r.error && r.hechos.length === 1 && r.pendientes.length >= 2, JSON.stringify([r.hechos, r.pendientes.map((p) => p.txt)]));
    assert.strictEqual((await s.web(`datos/${ID}/jornada_01.json`)).participantes[1].j2_apellido2, 'Sol');
    assert.strictEqual((await s.web(`datos/${ID}/actual.json`)).participantes[1].j2_apellido2, undefined, 'actual.json aún como estaba: se ve de las dos maneras, nunca un archivo roto');
    s.fallar = null;
    const antes = s.llamadas.filter((x) => x.metodo === 'PUT' && x.ruta.endsWith('jornada_01.json')).length;
    const r2 = await M.ejecutar(r.pendientes); assert.strictEqual(r2.error, null);
    assert.strictEqual(s.llamadas.filter((x) => x.metodo === 'PUT' && x.ruta.endsWith('jornada_01.json')).length, antes, 'lo ya hecho no se vuelve a escribir');
    for (const f of ['jornada_01.json', 'jornada_02.json', 'actual.json']) assert.strictEqual((await s.web(`datos/${ID}/${f}`)).participantes[1].j2_apellido2, 'Sol', f);
  });
  await ok('un campeonato que no está en la web da un error claro', async () => {
    const s = await escenario({ borr: { nums: [1], gente: GENTE } });
    await assert.rejects(() => M.planCambiarNombres(ID, [], 'x'), /no está en la web/);
  });
  await ok('otra mesa cambia el archivo entre la lectura y la escritura: se relee y no se pisa su cambio', async () => {
    const s = await escenario({ web: { nums: [1], gente: GENTE } });
    let hecho = false;
    s.trasLeer = async (repo, r) => { if (repo === WEB && r === `datos/${ID}/actual.json` && !hecho) { hecho = true; const j = await s.web(r); j.jornada = { ...j.jornada, mesas_pendientes: 3 }; await s.ponerWeb(r, C.aTexto(j)); } };
    await ejecutar(await M.planCambiarNombres(ID, [{ u: 1, q: 1, de: 'Matilde Ruiz', a: { n: 'Mati', a: 'Ruiz' } }], 'x'));
    const a = await s.web(`datos/${ID}/actual.json`);
    assert(hecho); assert.strictEqual(a.jornada.mesas_pendientes, 3, 'el cambio de la otra mesa sigue ahí'); assert.strictEqual(a.participantes[0].j1_nombre, 'Mati');
  });

  console.log(`\n${hechos} bien, ${fallos} mal.`);
  process.exit(fallos ? 1 : 0);
})();
