// F3.2 · datos/<id>/envios.json (K_env) en la mesa de control (assets/mesa.js), sin navegador: GitHub simulado en memoria (pruebas/github_memoria.cjs). Todo inventado.
// Crear sin carrera (PUT sin sha), adoptar el del otro ante un 422, no tocar un archivo dañado, la ruta permitida, cambiar la contraseña sin perder K_env, leerTorneo, eliminar, ocultar y los dos tokens.
// Uso: node pruebas/probar_kenv.cjs
const assert = require('assert');
const { simular, M, WEB, BORR } = require('./github_memoria.cjs');
const C = globalThis.Contrato;

let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 8).join('\n       ')); } };

const ID = 'super-prestigio-de-ejemplo-2026-12-07', OTRO = 'otro-campeonato-de-ejemplo-2026-11-01';
const RUTA = `datos/${ID}/envios.json`;
const K43 = (c = 'A') => c.repeat(43);
const sp = (id, n) => ({ version: '1.0', publicado: '2026-12-07T10:00:00Z', torneo: { id, nombre: 'Súper Prestigio de ejemplo', tipo: 'sp', temporada: '2026-2027', fecha: '2026-12-07', estado: 'en_juego', n_jornadas: 7, n_participantes: 2, hay_b: false },
  jornada: { numero: n, completa: true, mesas_pendientes: 0 }, participantes: [{ id: 1, j1_nombre: 'Ana', j1_apellido1: 'Ejemplo', j2_nombre: 'Berta', j2_apellido1: 'Muestra', corto: 'Ejemplo-Muestra', grupo: 'A' }], clasificacion: [], emparejamientos: [] });
const entrada = (id) => ({ id, nombre: 'Súper Prestigio de ejemplo', tipo: 'sp', temporada: '2026-2027', fecha: '2026-12-07', estado: 'en_juego', jornada_actual: 1, n_jornadas: 7, n_participantes: 2, ganador: null });
async function escenario({ ids = [ID] } = {}) {
  const s = await simular();
  for (const id of ids) { await s.ponerWeb(`datos/${id}/jornada_01.json`, C.aTexto(sp(id, 1))); await s.ponerWeb(`datos/${id}/actual.json`, C.aTexto(sp(id, 1))); }
  await s.ponerWeb('datos/indice.json', C.aTexto({ version: '1.0', publicado: '2026-12-07T10:30:00Z', torneos: ids.map(entrada) }));
  return s;
}
const kDe = async (s, k) => (await s.web(RUTA, k)).k_env;
const ejecutar = async (plan) => { const r = await M.ejecutar(plan.pasos); assert.strictEqual(r.error, null, r.error && r.error.message); return r; };
const b64urlA32 = (t) => Buffer.from(t.replace(/-/g, '+').replace(/_/g, '/') + '=', 'base64');

(async () => {
  console.log('Crear K_env al abrir los envíos');
  await ok('sin archivo: lo crea con un PUT SIN sha, cifrado, con 32 bytes al azar en base64url (43 caracteres), y no vuelve a escribir si ya existe', async () => {
    const s = await escenario();
    const r = await M.abrirEnvios(ID);
    assert.strictEqual(r.estado, 'creado');
    const e = s.escrituras.filter((x) => x.ruta === RUTA);
    assert.deepStrictEqual(e.map((x) => [x.metodo, x.sha, x.existia]), [['PUT', null, false]], 'un solo PUT, sin sha');
    const j = await s.web(RUTA);
    assert.deepStrictEqual(Object.keys(j).sort(), ['k_env', 'version']); assert.strictEqual(j.version, 1);
    assert(/^[A-Za-z0-9_-]{43}$/.test(j.k_env)); assert.strictEqual(b64urlA32(j.k_env).length, 32);
    assert(!s.repos[WEB].get(RUTA).texto.includes(j.k_env), 'en el repositorio solo hay el sobre cifrado');
    assert.deepStrictEqual(s.enClaro, []);
    const antes = s.repos[WEB].get(RUTA).sha, n = s.escrituras.length;
    assert.strictEqual((await M.abrirEnvios(ID)).estado, 'existente');
    assert.strictEqual(s.escrituras.length, n); assert.strictEqual(s.repos[WEB].get(RUTA).sha, antes, 'no se vuelve a escribir');
    assert(![...s.repos[BORR].keys()].some((k) => /envios/.test(k)), 'nada en borradores');
  });
  await ok('dos campeonatos tienen claves distintas', async () => {
    const s = await escenario({ ids: [ID, OTRO] });
    await M.abrirEnvios(ID); await M.abrirEnvios(OTRO);
    assert.notStrictEqual(await kDe(s), (await s.web(`datos/${OTRO}/envios.json`)).k_env);
  });
  await ok('carrera: otra mesa lo crea entre la lectura y la escritura (GitHub da 422): adopta la del otro, no escribe dos veces y no la cambia', async () => {
    const s = await escenario();
    let hecho = false;
    s.antesDeEscribir = async (metodo, repo, ruta) => { if (!hecho && metodo === 'PUT' && ruta === RUTA) { hecho = true; await s.ponerWeb(RUTA, JSON.stringify({ version: 1, k_env: K43('Z') })); } };
    const sha = () => s.repos[WEB].get(RUTA).sha;
    const r = await M.abrirEnvios(ID);
    assert(hecho, 'la prueba escribió en medio'); assert.strictEqual(r.estado, 'adoptado');
    assert.strictEqual(await kDe(s), K43('Z'), 'se queda la del otro');
    assert.strictEqual(s.escrituras.filter((x) => x.metodo === 'PUT' && x.ruta === RUTA).length, 1, 'un único intento propio (rechazado): ninguna segunda escritura');
    const antes = sha(); await M.abrirEnvios(ID); assert.strictEqual(sha(), antes);
  });
  await ok('carrera con 409 en vez de 422: también adopta la del otro', async () => {
    const s = await escenario(); s.sinShaDa = 409; let hecho = false;
    s.antesDeEscribir = async (metodo, repo, ruta) => { if (!hecho && metodo === 'PUT' && ruta === RUTA) { hecho = true; await s.ponerWeb(RUTA, JSON.stringify({ version: 1, k_env: K43('Y') })); } };
    const r = await M.abrirEnvios(ID); assert.strictEqual(r.estado, 'adoptado'); assert.strictEqual(await kDe(s), K43('Y'));
  });
  await ok('carrera en la que el otro dejó un archivo dañado: para y avisa, sin escribir encima', async () => {
    const s = await escenario();
    let hecho = false;
    s.antesDeEscribir = async (metodo, repo, ruta) => { if (!hecho && metodo === 'PUT' && ruta === RUTA) { hecho = true; await s.ponerWeb(RUTA, JSON.stringify({ version: 1, k_env: 'corta' })); } };
    await assert.rejects(() => M.abrirEnvios(ID), /dañado/);
    assert.strictEqual(s.escrituras.filter((x) => x.metodo === 'PUT' && x.ruta === RUTA).length, 1, 'ningún segundo intento');
    assert.strictEqual((await s.web(RUTA)).k_env, 'corta', 'sigue como lo dejó el otro');
  });
  const DANADOS = [
    ['un JSON sin k_env', () => JSON.stringify({ version: 1 })], ['k_env demasiado corta', () => JSON.stringify({ version: 1, k_env: 'abc' })], ['k_env con caracteres que no son base64url', () => JSON.stringify({ version: 1, k_env: '+'.repeat(43) })],
    ['version 2', () => JSON.stringify({ version: 2, k_env: K43() })], ['un array', () => '[]'], ['no es un JSON', () => 'esto no es JSON']];
  for (const [que, texto] of DANADOS) {
    await ok(`archivo dañado (${que}): para y avisa, no escribe nada`, async () => {
      const s = await escenario(); await s.ponerWeb(RUTA, texto());
      const antes = s.repos[WEB].get(RUTA).texto;
      await assert.rejects(() => M.abrirEnvios(ID), /dañado/);
      assert.strictEqual(s.escrituras.filter((x) => x.ruta === RUTA).length, 0, 'ni un PUT'); assert.strictEqual(s.repos[WEB].get(RUTA).texto, antes);
    });
  }
  await ok('archivo dañado (cifrado con otra clave, o sin cifrar): para y avisa, sin escribir', async () => {
    const s = await escenario();
    const otra = await Cifra.crearClaveJson('otra contraseña cualquiera');
    s.poner(WEB, RUTA, JSON.stringify(await Cifra.cifrarTexto(otra.clave, JSON.stringify({ version: 1, k_env: K43() }))) + '\n');
    await assert.rejects(() => M.abrirEnvios(ID), /contraseña|dañado/);
    s.poner(WEB, RUTA, JSON.stringify({ version: 1, k_env: K43() }));
    await assert.rejects(() => M.abrirEnvios(ID), /sin cifrar|dañado/);
    assert.strictEqual(s.escrituras.filter((x) => x.ruta === RUTA).length, 0);
  });
  await ok('sin contraseña abierta en este navegador, no crea nada', async () => {
    const s = await escenario(); M.olvidarClave();
    await assert.rejects(() => M.abrirEnvios(ID), /contraseña/); assert.strictEqual(s.escrituras.length, 0);
    assert(await M.abrirClave('contraseña de la web de prueba', false));
  });
  await ok('un identificador raro no pasa', async () => { await escenario(); for (const id of ['../x', 'AB', 'a/b', 'sp x', '']) await assert.rejects(() => M.abrirEnvios(id), /Identificador/); });

  console.log('La ruta permitida');
  await ok('RUTA_OK acepta exactamente datos/<id>/envios.json y nada parecido', async () => {
    assert(M.RUTA_OK.test(RUTA));
    for (const r of [RUTA + '.bak', RUTA + '/x', 'datos/envios.json', `datos/${ID}/envios.json `, `datos/${ID}/Envios.json`, `datos/${ID}/otro/envios.json`, `datos/${ID}/xenvios.json`, 'datos/AB/envios.json', 'datos/../envios.json', `datos/${ID}/envios.jsonx`, `x/datos/${ID}/envios.json`, `datos/${ID}/envios.json\n`]) assert(!M.RUTA_OK.test(r), 'no debe valer: ' + JSON.stringify(r));
    for (const r of ['datos/indice.json', 'datos/clave.json', 'datos/personas.json', `datos/${ID}/actual.json`, `datos/${ID}/jornada_03.json`, `datos/${ID}/normativa.pdf.cifrado`]) assert(M.RUTA_OK.test(r), r + ' sigue valiendo');
  });
  await ok('escribir lo rechaza fuera de la web (borradores) y leer/escribir con otra ruta parecida', async () => {
    const s = await escenario();
    await assert.rejects(() => M.escribir('borr', RUTA, '{}', null, 'x'), /no permitida/);
    await assert.rejects(() => M.llamar('web', `/contents/${RUTA}.bak`), /no permitida/);
    await assert.rejects(() => M.llamar('borr', `/contents/${RUTA}`, { method: 'PUT', body: '{}' }), /no permitida/);
    assert.strictEqual(s.escrituras.length, 0);
  });

  console.log('Cambiar la contraseña, leerTorneo, eliminar y ocultar');
  await ok('cambiar la contraseña recifra envios.json y CONSERVA K_env (si no, se perderían todos los envíos)', async () => {
    const s = await escenario(); await M.abrirEnvios(ID);
    const antes = await kDe(s), claveVieja = s.clave;
    const nueva = await Cifra.crearClaveJson('una contraseña nueva de prueba');
    const plan = await M.planRecifrar(nueva);
    assert(plan.pasos.some((p) => /envios\.json/.test(p.txt)), plan.pasos.map((p) => p.txt).join(' | '));
    for (const p of plan.pasos.filter((p) => /^Cifrar /.test(p.txt))) await p.fn();
    assert.strictEqual(await kDe(s, nueva.clave), antes, 'la misma K_env con la clave nueva');
    await assert.rejects(() => s.web(RUTA, claveVieja), 'y con la de antes ya no abre');
    assert.deepStrictEqual(s.enClaro, []);
  });
  await ok('leerTorneo no falla con envios.json presente y este no sale como «otros»', async () => {
    const s = await escenario(); await M.abrirEnvios(ID);
    const t = await M.leerTorneo('web', ID);
    assert.deepStrictEqual(t.archivos.map((a) => a.nombre), ['jornada_01.json', 'actual.json']); assert.deepStrictEqual(t.otros, []);
    const d = await M.archivosDe('web', ID); assert.deepStrictEqual(d.otros, []); assert.strictEqual(d.envios, true);
    assert.strictEqual((await M.archivosDe('web', OTRO)), null);
  });
  await ok('eliminar un campeonato borra también su envios.json (y deja otros campeonatos)', async () => {
    const s = await escenario({ ids: [ID, OTRO] }); await M.abrirEnvios(ID); await M.abrirEnvios(OTRO);
    await ejecutar(await M.planEliminar('web', ID));
    assert(![...s.repos[WEB].keys()].some((k) => k.startsWith(`datos/${ID}/`)), 'no queda nada de ' + ID + ': ' + [...s.repos[WEB].keys()].filter((k) => k.includes(ID)));
    assert(s.repos[WEB].has(`datos/${OTRO}/envios.json`), 'el del otro campeonato sigue');
    assert(s.escrituras.some((x) => x.metodo === 'DELETE' && x.ruta === RUTA));
  });
  await ok('eliminar un borrador no toca envios.json de la web', async () => {
    const s = await escenario(); await M.abrirEnvios(ID);
    s.poner(BORR, `datos/${ID}/actual.json`, C.aTexto(sp(ID, 1))); s.poner(BORR, 'datos/indice.json', C.aTexto({ version: '1.0', publicado: 'x', torneos: [entrada(ID)] }));
    await ejecutar(await M.planEliminar('borr', ID));
    assert(s.repos[WEB].has(RUTA));
  });
  await ok('ocultar lo deja donde está: no lo copia a borradores, no lo borra, no lo avisa como «otros» y la carpeta no sale como resto', async () => {
    const s = await escenario(); await M.abrirEnvios(ID);
    const sha = s.repos[WEB].get(RUTA).sha, previas = s.escrituras.length;
    const plan = await M.planOcultar(ID);
    assert.deepStrictEqual(plan.otros, [], 'no avisa de envios.json'); await ejecutar(plan);
    assert(s.repos[WEB].has(RUTA) && s.repos[WEB].get(RUTA).sha === sha, 'sigue en la web, sin tocar');
    assert(![...s.repos[BORR].keys()].some((k) => /envios/.test(k)), 'nada en borradores');
    assert(!s.escrituras.slice(previas).some((x) => x.ruta === RUTA), 'ni una escritura ni un borrado sobre él');
    const ind = (await M.leer('web', 'datos/indice.json')).json;
    assert.deepStrictEqual(await M.restos('web', ind), [], 'la carpeta con solo envios.json no es un resto');
    s.poner(WEB, `datos/${ID}/otra-cosa.json`, 'x');
    assert.deepStrictEqual(await M.restos('web', ind), [ID], 'con otra cosa dentro, sí');
  });

  console.log('Los dos tokens');
  await ok('el token del intermediario se guarda y se quita aparte del de GitHub, y nunca viaja a GitHub', async () => {
    const s = await escenario();
    assert.strictEqual(M.tokenEnv.obtener(), null);
    assert.strictEqual(M.tokenEnv.guardar('ElTokenDelIntermediarioDePruebaQueNoEsReal123='), false, 'sin localStorage (Node) solo queda en memoria');
    assert.strictEqual(M.tokenEnv.obtener(), 'ElTokenDelIntermediarioDePruebaQueNoEsReal123=');
    await M.abrirEnvios(ID);
    assert(s.cabeceras.length && s.cabeceras.every((c) => c.auth === 'Bearer ghp_TOKEN_DE_PRUEBA'), 'solo el token de GitHub sale hacia GitHub');
    assert(!JSON.stringify(s.cabeceras).includes('ElTokenDelIntermediario'));
    M.tokenEnv.borrar(); assert.strictEqual(M.tokenEnv.obtener(), null); assert.strictEqual(M.token.obtener(), 'ghp_TOKEN_DE_PRUEBA', 'el de GitHub sigue');
    M.token.borrar(); assert.strictEqual(M.token.obtener(), null); M.token.usar('ghp_TOKEN_DE_PRUEBA');
    assert.strictEqual(M.tokenEnv.valido('con espacios no vale'), false); assert.strictEqual(M.tokenEnv.valido(''), false); assert.strictEqual(M.tokenEnv.valido('x'.repeat(300)), false);
    assert.strictEqual(M.tokenEnv.valido('ElTokenDelIntermediarioDePruebaQueNoEsReal123='), true);
  });

  await ok('B6: con un cambio de contraseña a medias no se abren los envíos (no escribe nada) y dice que se termine antes', async () => {
    const s = await escenario();
    const nueva = await Cifra.crearClaveJson('una contraseña nueva de prueba'); await M.empezarCambio(nueva);
    try {
      assert.strictEqual(!!M.pendiente, true); const n = s.escrituras.length;
      await assert.rejects(() => M.abrirEnvios(ID), /Termina antes el cambio de contraseña/);
      assert.strictEqual(s.escrituras.length, n, 'no escribe nada'); assert.strictEqual(s.repos[WEB].has(RUTA), false, 'ni envios.json');
    } finally { Cifra.olvidarPendiente(); }
    await escenario(); assert.strictEqual((await M.abrirEnvios(ID)).estado, 'creado', 'sin cambio a medias, abre como siempre');
  });

  console.log(`\n${hechos} bien, ${fallos} mal.`);
  process.exit(fallos ? 1 : 0);
})();
