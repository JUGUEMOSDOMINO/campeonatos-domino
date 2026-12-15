// Simulacro de un sábado de parejas: 7 y 8 partidas, 50 parejas, 25 mesas, 100 jugadores; del grupo A solo hasta la partida 4 y desde la 5 hay grupo B (sus mesas siguen la numeración de la A).
// Contra el Worker SIMULADO (pruebas/worker_simulado.cjs, el mismo de las pruebas del panel): la lista de mesas de cada partida (PUT), los envíos de los jugadores, el juicio del panel,
// lo aceptado, el bloque para la hoja P.n del Excel y el cierre de los envíos de la partida. Nunca se llama a la red. Todo inventado: sellos al azar, resultados al azar con semilla fija.
// Uso: node pruebas/probar_simulacro_partidas.cjs
const assert = require('assert');
const crypto = require('crypto');
const E = require('../assets/envios.js');
const R = require('../assets/revision.js');
const Jo = require('../assets/jornada.js');
const { crear } = require('./worker_simulado.cjs');
let ok = 0; const bien = (t) => { ok++; console.log('  ok  ' + t); };
const P = 'parejas', T = 'parejas-simulacro-abcd';

const semilla = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const sello = () => crypto.randomBytes(16).toString('base64url');

// Una llamada al Worker simulado sin navegador: el mismo atender() que usan las pruebas con Playwright.
async function llamar(w, metodo, ruta, cuerpo) {
  let r;
  const route = {
    request: () => ({ method: () => metodo, url: () => `http://localhost:8765/v1/admin/t/${T}${ruta}`, allHeaders: async () => ({ authorization: 'Bearer ' + w.token, 'content-type': 'application/json' }), postData: () => (cuerpo === undefined ? null : JSON.stringify(cuerpo)) }),
    fulfill: async (o) => { r = { status: o.status, json: o.body ? JSON.parse(o.body) : null }; },
    abort: async () => { throw new Error('abortada'); },
  };
  await w.atender(route); return r;
}

async function sabado(N, semillaN) {
  const rnd = semilla(semillaN), k = await E.claves(new Uint8Array(crypto.randomBytes(32)));
  const w = crear();
  // 50 parejas, 2 jugadores cada una: 100 sellos y 100 claves de entrada. La licencia es lo que el panel guarda; aquí solo hay sellos al azar.
  const sellosDe = {}, entradas = [];
  for (let p = 1; p <= 50; p++) { sellosDe[p] = [sello(), sello()]; sellosDe[p].forEach((s, i) => entradas.push({ sello: s, clave: sello(), pareja: p, puesto: i + 1 })); }
  assert.strictEqual(entradas.length, 100);
  assert.strictEqual((await llamar(w, 'PUT', '/licencias', { entradas })).json.registradas, 100, 'las 100 personas, una sola vez');
  const enviosPorPersona = new Map(); let mesasHechas = 0, lineasTotal = 0, envios = 0, maxMesas = 0;
  const resumen = [];

  for (let n = 1; n <= N; n++) {
    // Emparejamientos: parejas barajadas; hasta la 4 todo en A (25 mesas); desde la 5, 15 mesas en A y 10 en B (de la 16 a la 25: la B sigue a la A).
    const orden = [...Array(50)].map((_, i) => i + 1).sort(() => rnd() - 0.5), emp = [];
    for (let m = 1; m <= 25; m++) {
      const enB = n >= 5 && m > 15;
      emp.push({ grupo: enB ? 'B' : 'A', mesa: m, mesa_grupo: enB ? m - 15 : m, izq: [orden[2 * m - 2]], dcha: [orden[2 * m - 1]], estado: 'pendiente' });
    }
    const ms = Jo.mesasDeJornada(emp, P);
    assert.deepStrictEqual(ms.map((m) => m.numero), [...Array(25)].map((_, i) => i + 1), `partida ${n}: las 25 mesas con su número global`);
    if (n >= 5) { assert.deepStrictEqual([...new Set(ms.map((m) => m.grupo))], ['A', 'B']); assert.strictEqual(ms.filter((m) => m.grupo === 'B').length, 10); } else assert.deepStrictEqual([...new Set(ms.map((m) => m.grupo))], ['A']);

    // La Mesa abre los envíos de la partida n (la anterior sigue como estaba): una sola petición con las 25 mesas de A y B.
    const lista = Jo.listaParaWorker(ms, sellosDe);
    const put = await llamar(w, 'PUT', `/j/${n}/mesas`, { grupos: lista.grupos }); assert.strictEqual(put.status, 200, JSON.stringify(put.json)); assert.strictEqual(put.json.mesas, 25); assert.strictEqual(put.json.sellos, 100);
    if (n >= 5) assert.deepStrictEqual(Object.keys(lista.grupos[ 'B' ]).map(Number).sort((a, b) => a - b), [16, 17, 18, 19, 20, 21, 22, 23, 24, 25], 'la B lleva sus números globales');

    // Los jugadores envían. Cada mesa tiene su verdad (tantos izq, dcha) y un caso: lo normal, solo una pareja, no coinciden, al revés o «no se ha jugado».
    const verdad = new Map(), manual = {}, esperadas = [];
    let enviadosHoy = 0;
    for (const m of ms) {
      const g = m.grupo, num = String(m.numero), izq = emp[m.numero - 1].izq[0], dcha = emp[m.numero - 1].dcha[0], x = rnd();
      const gana = Math.floor(rnd() * 2), perd = Math.floor(rnd() * 300), porTiempo = rnd() < 0.12;
      const ganador = porTiempo ? perd + 1 + Math.floor(rnd() * (299 - perd)) : 300;
      const a = gana === 0 ? ganador : perd, b = gana === 0 ? perd : ganador;
      const res = E.resultadoPartida(a, b); assert(res, `${a}-${b}`);
      const caso = x < 0.72 ? 'normal' : x < 0.82 ? 'una' : x < 0.90 ? 'dif' : x < 0.96 ? 'inv' : 'nojug';
      const mandan = (lado, texto, quien) => async () => {
        const s = sellosDe[lado === 'i' ? izq : dcha][quien];
        const sobre = await E.sobre(k, T, n, g, num, s, texto), marca = await E.marca(k, T, n, g, num, texto);
        const r = w.sembrarEnvio({ j: n, grupo: g, mesa: num, sello: s, sobre, marca, hora: 1700000000000 + envios }); assert(r); envios++; enviadosHoy++;
        enviosPorPersona.set(s, (enviosPorPersona.get(s) || 0) + 1);
      };
      const quien = () => (rnd() < 0.5 ? 0 : 1);
      if (caso === 'normal') { const q = quien(); await mandan('i', res, q)(); await mandan('d', res, quien())(); if (rnd() < 0.15) await mandan('i', res, 1 - q)(); }   // a veces el compañero también envía (otra licencia, no un reenvío)
      else if (caso === 'una') { await mandan(rnd() < 0.5 ? 'i' : 'd', res, quien())(); }
      else if (caso === 'dif') { await mandan('i', res, 0)(); await mandan('d', E.resultadoPartida(a === 300 ? 299 : Math.min(299, a + 1), b === 300 ? 299 : b) || 'P|1-0', 0)(); }
      else if (caso === 'inv') { await mandan('i', res, 0)(); await mandan('d', E.resultadoPartida(b, a) || res, 0)(); }
      else { await mandan('i', E.NO_JUGADA, 0)(); await mandan('d', E.NO_JUGADA, 0)(); }
      if (caso !== 'nojug') { verdad.set(m.numero, [a, b]); esperadas.push([m.numero, a, b]); if (caso !== 'normal') manual[`${g}|${num}`] = res; }
    }

    // El panel lee lo que hay, acepta lo que coincide y deja el resto para la hoja (el acta). Se lee dos veces: antes y después de aceptar.
    const leer = async () => { const e = (await llamar(w, 'GET', `/j/${n}/envios`)).json; return R.leer({ k, t: T, j: n, mesas: ms, sellosDe, envios: e.envios, reclamaciones: e.reclamaciones, tipo: P }); };
    let { filas } = await leer();
    let aceptadas = 0;
    for (const f of filas) if (f.estado === 'coinciden' || f.estado === 'provisional' || f.estado === 'coincide') {
      for (const e of f.juicio.envios) { const x = [...w.envios.values()].find((y) => y.jornada === n && y.sello === e.sello && y.mesa === f.mesa.mesa && y.grupo === f.mesa.grupo); if (x && x.estado !== 'aceptado') { const r = await llamar(w, 'POST', `/j/${n}/estado`, { grupo: x.grupo, mesa: x.mesa, sello: x.sello, estado: 'aceptado', visto: x.version }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); } }
      aceptadas++;
    }
    ({ filas } = await leer());
    const manuales = {};
    for (const f of filas) if (f.estado !== 'aceptada' && manual[`${f.mesa.grupo}|${f.mesa.mesa}`]) manuales[`${f.mesa.grupo}|${f.mesa.mesa}`] = manual[`${f.mesa.grupo}|${f.mesa.mesa}`];
    const b = R.bloque(filas, manuales, undefined, P);
    // El bloque tiene exactamente las mesas jugadas, por número de mesa, sin «T» y con los tantos de cada una; las que no se han jugado no salen.
    assert.deepStrictEqual(b.lineas, esperadas.sort((p, q) => p[0] - q[0]), `partida ${n}: el bloque para P.${n} son las mesas jugadas, ordenadas`);
    assert.strictEqual(b.texto, esperadas.map((l) => l.join('\t')).join('\n') + (esperadas.length ? '\n' : ''));
    mesasHechas += 25; lineasTotal += b.lineas.length; maxMesas = Math.max(maxMesas, enviadosHoy);
    resumen.push({ n, enviadosHoy, aceptadas, aMano: Object.keys(manuales).length, lineas: b.lineas.length, grupoB: ms.filter((m) => m.grupo === 'B').length });

    // La Mesa cierra los envíos de la partida cuando quiere (no hay TIEMPO que la cierre): después ya no se abre otra lista para ella, y reabrir la deja como estaba.
    assert.strictEqual((await llamar(w, 'POST', `/j/${n}/cierre`, { cerrada: true })).status, 200);
    assert.strictEqual((await llamar(w, 'GET', `/j/${n}/envios`)).json.jornada, 'cerrada');
    assert.strictEqual((await llamar(w, 'PUT', `/j/${n}/mesas`, { grupos: lista.grupos })).status, 409, 'una partida cerrada no admite otra lista de mesas');
    assert.strictEqual((await llamar(w, 'POST', `/j/${n}/cierre`, { cerrada: false })).status, 200);
    assert.strictEqual((await llamar(w, 'GET', `/j/${n}/envios`)).json.jornada, 'abierta');
    assert.strictEqual((await llamar(w, 'POST', `/j/${n}/cierre`, { cerrada: true })).status, 200);
  }

  // El tope por persona del Worker (10 aceptados al día) alcanza para 7 u 8 partidas con un envío cada una; nadie corrige: una persona, un envío por mesa.
  const maxPersona = Math.max(...enviosPorPersona.values());
  assert(maxPersona <= N, `ninguna persona manda más de dos veces por partida (${maxPersona})`);
  return { N, envios, resumen, maxPersona, lineasTotal, mesasHechas, enviosPartida: Math.round(envios / N), maxMesas };
}

(async () => {
  for (const [N, s] of [[7, 1207], [8, 2208]]) {
    const r = await sabado(N, s);
    bien(`${N} partidas, 50 parejas, 25 mesas, 100 jugadores: lista de mesas (A hasta la 4; A y B desde la 5, la B con los números 16 a 25), envíos, aceptar lo que coincide, bloque de P.n exacto en cada partida y cierre/reapertura de cada una`);
    console.log(`      envíos al Worker: ${r.envios} en total, unos ${r.enviosPartida} por partida; la persona con más envíos mandó ${r.maxPersona} veces en el día (tope del Worker: 10)`);
    for (const x of r.resumen) console.log(`      partida ${x.n}: ${x.enviadosHoy} envíos · aceptadas solas ${x.aceptadas} · a mano (acta) ${x.aMano} · líneas del bloque ${x.lineas}${x.grupoB ? ` · mesas del grupo B ${x.grupoB}` : ''}`);
  }

  // Peticiones al Worker por red, con TODOS los jugadores en la misma wifi (el caso malo). Por jugador y partida: consultar su mesa (yo), enviar, y volver a consultar su estado.
  // Las pantallas NO consultan al Worker para saber si hay partida nueva: leen actual.json, que es un archivo estático (cada 20-30 s), así que eso no cuenta aquí.
  {
    const porJugador = 3, jugadores = 100, total = jugadores * porJugador;
    const minutos = (m) => Math.ceil(total / m);
    console.log(`      peticiones al Worker por partida con los 100 en la misma wifi: ${total} (3 por jugador). Repartidas en 5 min: ${minutos(5)} por minuto; en 2 min: ${minutos(2)}; todas a la vez: ${total}. Tope por red: 300 por minuto (LIMITE_RED; antes 60).`);
    assert.strictEqual(total, 300);
    assert(minutos(2) <= 300 && minutos(5) <= 300, 'con 300 por minuto y red, una partida repartida en 2 o más minutos cabe');
    bien('cuenta de peticiones por red: 300 por partida; con 60 por minuto el sábado iba justo en una sola wifi; con 300 cabe una partida repartida en 2 minutos o más');
  }
  console.log(`\n${ok} comprobaciones del simulacro, todas bien.`);
})().catch((e) => { console.error(e); process.exit(1); });
