// Lo que comparten las pruebas del panel de envíos (envios.html): datos publicados INVENTADOS (cifrados con la clave de prueba), el intermediario SIMULADO y la página abierta en un navegador de verdad.
// Nunca se llama a la red real. Ninguna licencia ni nombre es real.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const K = require('./cripto_prueba.cjs');
const W = require('./worker_simulado.cjs');
const C = require('../assets/codigos.js'), P = require('../assets/persona.js');
const base = process.argv[2] || 'http://localhost:8765';
const SERVIDOR = (/<meta name="intermediario" content="([^"]*)">/.exec(fs.readFileSync(path.join(__dirname, '../resultado.html'), 'utf8')) || [])[1];
const TOKEN = 'TokenDeEjemploQueNoEsReal0123456789abcdef=';
const T = 'sp-panel-de-prueba', OTRO = 'parejas-de-prueba-2026-11-14';

// ---------- lo publicado (inventado) ----------
const kEnv = crypto.randomBytes(32);
const personas = Array.from({ length: 400 }, () => P.nuevo());
const NOMBRES = ['Ana', 'Berta', 'Carla', 'Dora', 'Eva', 'Fina', 'Gema', 'Hilda', 'Irene'];
// licencias inventadas (NN/NNNN de la Federación): las 4 últimas cifras son 1000 + 2·id y 1001 + 2·id, todas distintas
const lic = (n) => '99/' + String(1000 + n);
const part = (id, a, b, corto, conLicencia = true) => ({ id, corto, j1_nombre: a, j1_apellido1: 'Inventada', ...(conLicencia ? { j1_licencia: lic(2 * id) } : {}), ...(b ? { j2_nombre: b, j2_apellido1: 'Imaginaria', ...(conLicencia ? { j2_licencia: lic(2 * id + 1) } : {}) } : {}), grupo: 'A', zona: null, ret: false, ret_desde: null });
const mesa = (n, izq, dcha, estado = 'pendiente') => ({ grupo: 'A', mesa: n, mesa_grupo: n, izq: [izq], dcha: [dcha], estado, ausentes: [], p_izq: null, p_dcha: null, t_izq: null, t_dcha: null });
const base_ = (o = {}) => ({ version: '1.1', publicado: '2026-12-07T10:00:00Z', jornadas: [], sustituciones: [], clasificacion: [], torneo: { id: T, nombre: 'SÚPER PRESTIGIO DE PRUEBA', tipo: 'sp', temporada: '2026-27', n_jornadas: 14, estado: 'en_juego', hay_b: false },
  jornada: { numero: 3, completa: false, mesas_pendientes: 2, sorteo: null, sin_sortear: false, emparejamiento: 'fijado' }, ...o });
const actualChico = () => base_({ participantes: [part(1, 'Ana', 'Berta', 'Inventada-Imaginaria'), part(2, 'Carla', 'Dora', 'Pérez-Gil'), part(3, 'Eva', 'Fina', 'Soto-Mir'), part(4, 'Gema', 'Hilda', 'Ríos-Lara'), part(5, 'Irene', null, 'Solo')],
  emparejamientos: [mesa(1, 1, 2), mesa(2, 3, 4), mesa(3, 5, 5, 'jugada')] });
const personasChico = () => P.conTorneo(P.vacio(), T, { 1: [personas[0], personas[1]], 2: [personas[2], null], 3: [personas[3], personas[4]], 4: [null, null], 5: [personas[5]] });
const actualGrande = () => base_({ participantes: Array.from({ length: 120 }, (_, i) => part(i + 1, 'Jugador' + (2 * i + 1), 'Jugador' + (2 * i + 2), 'Par-' + (i + 1))), emparejamientos: [] });
const personasGrande = () => P.conTorneo(P.vacio(), T, Object.fromEntries(Array.from({ length: 120 }, (_, i) => [String(i + 1), [personas[2 * i], personas[2 * i + 1]]])));
const indice = () => ({ version: '1.0', publicado: '2026-12-07T10:00:00Z', torneos: [{ id: T, nombre: 'SÚPER PRESTIGIO DE PRUEBA', tipo: 'sp', estado: 'en_juego', n_jornadas: 14, jornada_actual: 3 }, { id: OTRO, nombre: 'PAREJAS DE PRUEBA', tipo: 'parejas', estado: 'en_juego', n_jornadas: 7, jornada_actual: 1 }, { id: 'parejas-viejo-2026-11-07', nombre: 'PAREJAS VIEJO', tipo: 'parejas', estado: 'terminado', n_jornadas: 7, jornada_actual: 7 }] });
const selloDe = async (p) => C.sello(await C.claveSellos(new Uint8Array(kEnv)), T, p);

/* marca: la que solo ponen las pruebas (window.__panelDePrueba) para que, con ?d=datos/_prueba, el panel hable con el Worker simulado; sin ella no crea el cliente (B7). sufijo: más dirección. alIniciar: código que corre antes que la página.
   enMarco: abre envios.html dentro de otra página (B8). */
async function abrir(b, { w = W.crear(), actual = actualChico(), pers = personasChico(), envios = { version: 1, k_env: kEnv.toString('base64url') }, token = TOKEN, ancho = 1000, alto = 900, ctxOp = {}, jornadas = {}, marca = true, sufijo = '', alIniciar = null, enMarco = false, ind = indice() } = {}) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, acceptDownloads: true, ...ctxOp });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin }).catch(() => {});
  await K.recordarPrueba(ctx);
  if (marca) await ctx.addInitScript(() => { window.__panelDePrueba = true; });
  if (alIniciar) await ctx.addInitScript(alIniciar);
  if (token) await ctx.addInitScript((t) => { if (!sessionStorage.getItem('ya')) { sessionStorage.setItem('ya', '1'); localStorage.setItem('tumesa.tokenenv', t); } }, token);
  const pg = await ctx.newPage(), r = { ctx, pg, w, malos: [], externas: [], consola: [], dialogos: [] };
  pg.on('console', (m) => { r.consola.push(m.text()); if (/Content Security Policy|Refused to/i.test(m.text())) r.malos.push(m.text()); });
  pg.on('pageerror', (e) => r.malos.push(e.message));
  pg.on('dialog', (d) => { r.dialogos.push(d.type()); d.dismiss().catch(() => {}); });
  pg.on('request', (q) => { const u = new URL(q.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== SERVIDOR) r.externas.push(q.url()); });
  await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); window.__impreso = 0; window.print = () => { window.__impreso++; }; });
  const cif = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(o))) });
  await pg.route('**/datos/_prueba/indice.json*', (rt) => rt.fulfill(cif(ind)));
  await pg.route(`**/datos/_prueba/${T}/actual.json*`, (rt) => rt.fulfill(cif(actual)));
  await pg.route('**/datos/_prueba/personas.json*', (rt) => (pers ? rt.fulfill(cif(pers)) : rt.fulfill({ status: 404, body: 'no' })));
  await pg.route(`**/datos/_prueba/${T}/envios.json*`, (rt) => (envios ? rt.fulfill(cif(envios)) : rt.fulfill({ status: 404, body: 'no' })));
  for (const [n, doc] of Object.entries(jornadas)) await pg.route(`**/datos/_prueba/${T}/jornada_${String(n).padStart(2, '0')}.json*`, (rt) => rt.fulfill(cif(doc)));
  await pg.route(`${SERVIDOR}/**`, (rt) => w.atender(rt));
  r.cerrar = async () => { assert.deepStrictEqual([await pg.evaluate(() => window.__csp), r.malos, r.externas], [[], [], []], 'CSP, consola y peticiones externas'); await ctx.close(); };
  if (enMarco) {
    await pg.route('**/marco-de-prueba.html', (rt) => rt.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><iframe id="m" src="/envios.html?d=datos/_prueba" width="900" height="900"></iframe>' }));
    await pg.goto(`${base}/marco-de-prueba.html`);
    r.marco = await (await pg.waitForSelector('#m')).contentFrame();
    return r;
  }
  await pg.goto(`${base}/envios.html?d=datos/_prueba${sufijo}`);
  return r;
}
const elegir = async (pg, id = T) => { await pg.waitForSelector('#campeonato option[value="' + id + '"]', { state: 'attached' }); await pg.selectOption('#campeonato', id); };
const sinCodigosEn = async (pg, codigos, donde) => {
  const f = await pg.evaluate(() => ({ ls: JSON.stringify(localStorage), ss: JSON.stringify(sessionStorage), titulo: document.title, url: location.href, ck: document.cookie,
    attrs: [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name + '=' + a.value)).join('\n'), dbs: indexedDB.databases ? indexedDB.databases().then((d) => d.map((x) => x.name).join()) : '' }));
  for (const c of codigos) for (const [k, v] of Object.entries(f)) assert(!String(v).includes(c), `${donde}: el código ${c} aparece en ${k}`);
};


// ---------- una jornada de verdad: 4 parejas identificadas al completo, 3 mesas y un descanso ----------
const parejas4 = () => [part(1, 'Ana', 'Berta', 'Inventada-Imaginaria'), part(2, 'Carla', 'Dora', 'Pérez-Gil'), part(3, 'Eva', 'Fina', 'Soto-Mir'), part(4, 'Gema', 'Hilda', 'Ríos-Lara'), part(5, 'Irene', 'Julia', 'Gil-Ruiz'), part(6, 'Kira', 'Lola', 'Mora-Pons')];
const actualJornada = (n = 3) => base_({ participantes: parejas4(), emparejamientos: [], jornada: { numero: n, completa: false, mesas_pendientes: 3, sorteo: null, sin_sortear: false, emparejamiento: 'fijado' } });
const personasJornada = () => P.conTorneo(P.vacio(), T, Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [String(i), [personas[2 * i - 2], personas[2 * i - 1]]])));
const empJornada = () => [{ ...mesa(1, 1, 2), mesa: 1, mesa_grupo: 1 }, { ...mesa(2, 3, 4), mesa: 2, mesa_grupo: 2 }, { ...mesa(3, 5, 6, 'jugada'), mesa: 3, mesa_grupo: 3, p_izq: 2, p_dcha: 0, t_izq: 640, t_dcha: 590 }, { grupo: 'A', mesa: null, mesa_grupo: null, izq: [6], dcha: [], estado: 'descanso', ausentes: [] }];
const docJornada = (n) => ({ ...actualJornada(n), jornada: { numero: n, completa: n < 3, mesas_pendientes: n < 3 ? 0 : 2, sorteo: null, sin_sortear: false, emparejamiento: 'fijado' }, emparejamientos: empJornada().map((m) => (n < 3 && m.estado === 'pendiente' ? { ...m, estado: 'jugada', p_izq: 2, p_dcha: 1, t_izq: 600, t_dcha: 500 } : m)) });
// Lo que envía un jugador (sobre y marca con la K_env del campeonato) y lo que el Worker simulado guarda.
const E = require('../assets/envios.js');
const llaves = () => E.claves(new Uint8Array(kEnv));
async function enviar(w, { j = 3, grupo = 'A', mesaN = '1', persona, res, estado, hora, delegado }) {
  const k = await llaves(), s = await C.sello(await C.claveSellos(new Uint8Array(kEnv)), T, persona);
  return w.sembrarEnvio({ j, grupo, mesa: mesaN, sello: s, sobre: await E.sobre(k, T, j, grupo, mesaN, s, res), marca: await E.marca(k, T, j, grupo, mesaN, res), estado, hora, delegado });
}

module.exports = { lic, base, SERVIDOR, TOKEN, T, OTRO, kEnv, personas, W, C, P, E, K, part, mesa, base_, actualChico, personasChico, actualGrande, personasGrande, indice, selloDe, abrir, elegir, sinCodigosEn, actualJornada, personasJornada, empJornada, docJornada, enviar, llaves };
