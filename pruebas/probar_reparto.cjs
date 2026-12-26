// assets/reparto.js sin red ni navegador: de lo publicado (actual.json, personas.json, K_env) saca quién se puede registrar con su licencia, quién no tiene licencia («sin identificar») y arma la lista de entradas que se sube.
// Todo inventado: ningún nombre ni licencia reales. Uso: node pruebas/probar_reparto.cjs
const assert = require('assert');
const crypto = require('crypto');
const E = require('../assets/envios.js'), C = require('../assets/codigos.js'), P = require('../assets/persona.js');
globalThis.Envios = E; globalThis.Codigos = C; globalThis.Persona = P;
const R = require('../assets/reparto.js');
let fallos = 0, hechos = 0;
const ok = async (nombre, fn) => { try { await fn(); hechos++; console.log('  ok  ' + nombre); } catch (e) { fallos++; console.log('  FALLA ' + nombre + '\n       ' + String(e.stack || e.message).split('\n').slice(0, 7).join('\n       ')); } };

const T = 'sp-de-ejemplo-2026-27', kEnv = crypto.randomBytes(32);
const sellosA = async () => { const k = await C.claveSellos(new Uint8Array(kEnv)); return (p) => C.sello(k, T, p); };
const personas = Array.from({ length: 12 }, () => P.nuevo());
// licencias inventadas: la 1 y la 2 (Ana y Berta) con forma NN/NNNN; Dora, sin licencia; Eva con la misma cifra final que Ana (comparten las 4 cifras)
const part = (id, a, b, l1, l2) => ({ id, corto: `Pareja-${id}`, j1_nombre: a, j1_apellido1: 'Inventado', j1_licencia: l1 ?? null, ...(b ? { j2_nombre: b, j2_apellido1: 'Imaginario', j2_apellido2: 'Segundo', j2_licencia: l2 ?? null } : {}), grupo: 'A' });
const actual = { torneo: { id: T, nombre: 'SÚPER PRESTIGIO DE EJEMPLO', tipo: 'sp' }, participantes: [part(1, 'Ana', 'Berta', '99/1111', 90002), part(2, 'Carla', 'Dora', 5555, null), part(3, 'Eva', 'Fina', '98/1111', '98/3333'), part(4, 'Gema', 'Hilda', 4444, 6666), part(5, 'Irene', null, '97/7777')] };
const NUEVO = P.nuevo(), VIEJO = P.nuevo();
const datosPersonas = (extra = {}) => P.conAlias(P.conTorneo(P.vacio(), T, { 1: [personas[0], personas[1]], 2: [personas[2], null], 3: [VIEJO, personas[4]], 4: [null, null], 5: [personas[5]] }), { [VIEJO]: NUEVO });
const falso = (opciones = {}) => {
  const x = { llamadas: [], lista: null, ...opciones };
  x.subirLicencias = async (entradas) => {
    x.llamadas.push(JSON.parse(JSON.stringify(entradas)));
    if (x.falla) { const e = new Error('sin conexión'); e.estado = 0; e.error = 'sin_conexion'; throw e; }
    x.lista = entradas; return { registradas: entradas.length };
  };
  return x;
};

(async () => {
  console.log('Quién se puede registrar');
  const selloDe = await sellosA();
  await ok('los sellos salen del código de persona YA RESUELTO (un alias no cambia el sello) y de K_env; las 4 cifras, de la licencia de los datos; sin licencia o sin persona, «sin identificar»', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] });
    assert.strictEqual(m.nombre, 'SÚPER PRESTIGIO DE EJEMPLO');
    const p3 = m.parejas.find((p) => p.id === '3');
    assert.strictEqual(p3.jugadores[0].persona, NUEVO, 'el código viejo se resuelve por su alias'); assert.strictEqual(p3.jugadores[0].sello, await selloDe(NUEVO)); assert.notStrictEqual(p3.jugadores[0].sello, await selloDe(VIEJO));
    assert.strictEqual(m.parejas[0].jugadores[0].sello, await selloDe(personas[0]));
    assert.deepStrictEqual(m.parejas[0].jugadores.map((j) => j.cuatro), ['1111', '0002'], '99/1111 → 1111; 90002 → 0002');
    assert.deepStrictEqual(m.sinPersona.map((x) => `${x.pareja}.${x.puesto}`).sort(), ['2.2', '4.1', '4.2'], 'Dora y los dos de la pareja 4 no tienen código de persona');
    assert.deepStrictEqual(m.sinLicencia.map((x) => `${x.pareja}.${x.puesto}`), [], 'Dora no tiene persona: va a sinPersona, no a sinLicencia');
    assert.strictEqual(m.parejas.find((p) => p.id === '5').jugadores.length, 1, 'un jugador solo');
    assert.strictEqual(m.parejas.find((p) => p.id === '1').jugadores[1].nombre, 'Berta Imaginario Segundo');
    assert(m.parejas.every((p) => p.id && p.corto) && m.jugadores.length === 9);
    assert.deepStrictEqual(m.registrables.map((x) => `${x.pareja}.${x.puesto}`).sort(), ['1.1', '1.2', '2.1', '3.1', '3.2', '5.1'], 'con persona y con licencia');
  });
  await ok('un jugador con persona pero sin licencia en los datos queda «sin identificar»: no se registra (no puede enviar; envía su compañero o la otra pareja)', async () => {
    const act = { ...actual, participantes: actual.participantes.map((p) => (p.id === 1 ? { ...p, j2_licencia: null } : p.id === 5 ? { ...p, j1_licencia: undefined } : p)) };
    const m = await R.preparar({ t: T, actual: act, personas: datosPersonas(), kEnv, activos: [] });
    assert.deepStrictEqual(m.sinLicencia.map((x) => `${x.pareja}.${x.puesto}`).sort(), ['1.2', '5.1']);
    assert(m.sinLicencia.every((x) => x.sello && !x.cuatro));
    assert.deepStrictEqual((await R.entradas(m, kEnv)).map((x) => `${x.pareja}.${x.puesto}`).sort(), ['1.1', '2.1', '3.1', '3.2']);
  });
  await ok('dos jugadores con las mismas 4 cifras se avisan en `compartidas` (al entrar eligen su nombre) y se registran los dos', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] });
    assert.deepStrictEqual(m.compartidas.map((g) => g.map((x) => `${x.pareja}.${x.puesto}`).sort()), [['1.1', '3.1']], '99/1111 y 98/1111');
    const c = crypto.createHmac('sha256', kEnv).update(`l|${T}|1111`).digest().subarray(0, 16).toString('base64url');
    assert.strictEqual((await R.entradas(m, kEnv)).filter((x) => x.clave === c).length, 2);
  });
  await ok('B9: dos jugadores con el mismo sello van a «sin persona» (repetido) y no se registra ni a uno ni a otro', async () => {
    const pers = P.conTorneo(P.vacio(), T, { 1: [personas[0], personas[1]], 2: [personas[0], personas[2]], 3: [personas[3], personas[3]], 4: [null, null], 5: [personas[5]] });
    const m = await R.preparar({ t: T, actual, personas: pers, kEnv, activos: [] });
    const j = (p, k) => m.parejas.find((x) => x.id === p).jugadores[k - 1];
    for (const x of [j('1', 1), j('2', 1), j('3', 1), j('3', 2)]) assert.deepStrictEqual([x.sello, x.persona, x.repetido, x.registrado], [null, null, true, false], `pareja ${x.pareja}, jugador ${x.puesto}`);
    for (const x of [j('1', 2), j('5', 1)]) assert(x.sello && !x.repetido, 'los demás siguen igual');
    assert.deepStrictEqual(m.faltan.map((x) => `${x.pareja}.${x.puesto}`).sort(), ['1.2', '5.1']);
    const lista = await R.entradas(m, kEnv); assert.strictEqual(lista.length, 2, 'solo a quien tiene sello propio');
    assert.deepStrictEqual(m.alcances.parejas['3'], [], 'esa pareja no tiene a nadie que pueda enviar');
  });
  await ok('cada jugador sale «registrado» o no según las entradas del intermediario; las que ya no son de nadie se cuentan aparte (huérfanas) y no se tocan', async () => {
    const huerfano = 'H'.repeat(22);
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [{ sello: await selloDe(personas[0]), creado: 1 }, { sello: await selloDe(NUEVO), creado: 2 }, { sello: huerfano, creado: 3 }] });
    assert.deepStrictEqual(m.jugadores.filter((j) => j.registrado).map((j) => j.persona).sort(), [personas[0], NUEVO].sort());
    assert.deepStrictEqual(m.faltan.map((j) => j.persona).sort(), [personas[1], personas[4], personas[5], personas[2]].sort());
    assert.deepStrictEqual(m.huerfanos, [huerfano]);
  });
  await ok('sin personas.json (o sin la entrada del campeonato) nadie se puede identificar y nada se registra', async () => {
    const m = await R.preparar({ t: T, actual, personas: P.vacio(), kEnv, activos: [] });
    assert.strictEqual(m.faltan.length, 0); assert.strictEqual(m.registrables.length, 0); assert.strictEqual(m.sinPersona.length, 9);
    assert.deepStrictEqual(await R.entradas(m, kEnv), []);
  });
  await ok('el alcance de una mesa, una pareja, un jugador y todo el campeonato sale de la lista de mesas de la jornada', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [], mesas: [{ grupo: 'A', mesa: '1', izq: [1], dcha: [2] }, { grupo: 'A', mesa: '2', izq: [3], dcha: [5] }] });
    assert.strictEqual(m.alcances.campeonato.length, 6);
    assert.deepStrictEqual(m.alcances.mesas['A|1'].length, 3); assert.deepStrictEqual(m.alcances.parejas['1'].length, 2); assert.strictEqual(m.alcances.jugadores[personas[0]], await selloDe(personas[0]));
  });

  console.log('La lista que se sube');
  await ok('una entrada por jugador registrable: { sello, clave, pareja (número), puesto }; la clave es HMAC(K_env, "l|t|cuatro") y nunca lleva la licencia ni las 4 cifras', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] });
    const lista = await R.entradas(m, kEnv);
    assert.strictEqual(lista.length, 6);
    for (const x of lista) {
      assert.deepStrictEqual(Object.keys(x).sort(), ['clave', 'pareja', 'puesto', 'sello']);
      assert(/^[A-Za-z0-9_-]{22}$/.test(x.sello) && /^[A-Za-z0-9_-]{22}$/.test(x.clave) && Number.isInteger(x.pareja) && (x.puesto === 1 || x.puesto === 2));
    }
    const ana = lista.find((x) => x.pareja === 1 && x.puesto === 1);
    assert.strictEqual(ana.sello, await selloDe(personas[0])); assert.strictEqual(ana.clave, crypto.createHmac('sha256', kEnv).update(`l|${T}|1111`).digest().subarray(0, 16).toString('base64url'));
    // Sello y clave son 22 caracteres al azar («Ana» sale por casualidad): su forma se comprueba arriba; se quitan y se busca en el resto.
    const texto = JSON.stringify(lista, (k, v) => ((k === 'sello' || k === 'clave') && /^[A-Za-z0-9_-]{22}$/.test(v) ? '' : v)); for (const prohibido of ['99/1111', '1111', '90002', 'Ana', 'Inventado']) assert(!texto.includes(prohibido), 'la lista no lleva ' + prohibido);
  });
  await ok('enviar sube la lista COMPLETA de una vez (sustituye a la anterior), dice cuántas se registraron, y sin entradas no manda nada', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] }), x = falso();
    const lista = await R.entradas(m, kEnv), r = await R.enviar(x, lista);
    assert.deepStrictEqual([r.registradas, r.error, x.llamadas.length], [6, null, 1]); assert.deepStrictEqual(x.llamadas[0], lista);
    const r2 = await R.enviar(x, lista); assert.deepStrictEqual([r2.registradas, x.llamadas.length], [6, 2], 'repetirlo es seguro: el Worker sustituye la lista');
    const vacio = falso(); assert.deepStrictEqual(await R.enviar(vacio, []), { registradas: 0, error: null }); assert.strictEqual(vacio.llamadas.length, 0);
  });
  await ok('si el intermediario no responde, devuelve el error (con su estado) y no marca nada como registrado', async () => {
    const m = await R.preparar({ t: T, actual, personas: datosPersonas(), kEnv, activos: [] }), x = falso({ falla: true });
    const r = await R.enviar(x, await R.entradas(m, kEnv));
    assert.strictEqual(r.registradas, 0); assert(r.error && r.error.estado === 0 && r.error.error === 'sin_conexion');
    assert(m.jugadores.every((j) => !j.registrado));
  });
  await ok('el módulo no guarda nada: ni almacenamiento, ni red propia, ni cookies', async () => {
    const f = require('fs').readFileSync(require('path').join(__dirname, '../assets/reparto.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert(!/localStorage|sessionStorage|document\.cookie|indexedDB|fetch\(|XMLHttpRequest|console\./.test(f));
  });

  console.log(`\n${hechos} bien, ${fallos} mal.`);
  process.exit(fallos ? 1 : 0);
})();
