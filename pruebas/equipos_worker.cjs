// Lo que comparten las pruebas de envíos por equipos: el intermediario DE VERDAD (intermediario/src) sobre el SQLite de Node, sin red ni Cloudflare, y las dos páginas abiertas
// en un navegador con un campeonato inventado (equipos_ejemplo.cjs). Así la pantalla y el panel se prueban contra las reglas reales y no contra una copia.
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const { DatabaseSync } = require('node:sqlite');
const K = require('./cripto_prueba.cjs');
const E = require('../assets/envios.js'), A = require('../assets/acta.js'), X = require('./equipos_ejemplo.cjs');
const raiz = path.join(__dirname, '..');
const base = process.argv[2] || 'http://localhost:8765', T = 'equipos-inventado-2027', TOKEN = 'TokenDeEjemploQueNoEsReal0123456789abcdef=';
const SERVIDOR = (/<meta name="intermediario" content="([^"]*)">/.exec(fs.readFileSync(path.join(raiz, 'resultado.html'), 'utf8')) || [])[1];

// D1 con lo justo: prepare().bind().first/all/run y batch (una transacción).
function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(path.join(raiz, 'intermediario/migrations')).sort()) db.exec(fs.readFileSync(path.join(raiz, 'intermediario/migrations', f), 'utf8'));
  const una = (sql, args) => {
    const s = db.prepare(sql);
    if (/^\s*(SELECT|WITH)/i.test(sql)) return { results: s.all(...args).map((f) => ({ ...f })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(s.run(...args).changes) } };
  };
  const prepare = (sql, args = []) => ({ sql, args, bind: (...a) => prepare(sql, a), all: async () => una(sql, args), run: async () => una(sql, args), first: async () => una(sql, args).results[0] ?? null });
  return { prepare: (sql) => prepare(sql), crudo: db, async batch(l) {
    db.exec('BEGIN');
    try { const r = l.map((x) => una(x.sql, x.args)); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  } };
}

/* w.falla: función(ruta, método) → 'corte' (no llega), 'pierde' (llega, pero se pierde la respuesta), un número de estado, o nada. w.peticiones: lo que ha pasado de verdad. */
async function crear({ J = X.campeonato({ n: 8 }), forma = 'actas' } = {}) {
  const { crear: app } = await import(pathToFileURL(path.join(raiz, 'intermediario/src/index.js')).href);
  const db = d1(), kEnv = crypto.randomBytes(32), k = await E.claves(new Uint8Array(kEnv));
  const entorno = { DB: db, LIMITE_RED: { limit: async () => ({ success: true }) }, LIMITE_PUBLICO: { limit: async () => ({ success: true }) }, PEPPER: 'pepper-inventado-para-pruebas', HUELLA_TOKEN_ADMIN: crypto.createHash('sha256').update(TOKEN).digest('hex') };
  const servidor = app({ cache: null });
  const w = { J, k, kEnv, db, entorno, peticiones: [], falla: null, conEnvios: true };
  w.pedir = async (metodo, ruta, cuerpo, token, ip = '203.0.113.7') => {
    const r = await servidor.fetch(new Request('https://intermediario.invalid' + ruta, { method: metodo, body: cuerpo, headers: { Origin: 'https://juguemosdomino.github.io', 'CF-Connecting-IP': ip, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: token } : {}) } }), entorno, { waitUntil() {} });
    return { status: r.status, texto: await r.text() };
  };
  w.atender = async (route) => {
    const q = route.request(), cors = { 'access-control-allow-origin': new URL(base).origin, 'access-control-allow-headers': 'Content-Type, Authorization', 'access-control-allow-methods': 'GET, POST, PUT, DELETE' };
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const ruta = new URL(q.url()).pathname, f = w.falla && w.falla(ruta, q.method());
    if (f === 'corte') return route.abort();
    if (typeof f === 'number') return route.fulfill({ status: f, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ error: f === 429 ? 'demasiados_intentos' : 'error_interno' }) });
    const r = await w.pedir(q.method(), ruta, q.postData() || undefined, q.headers().authorization);
    w.peticiones.push({ metodo: q.method(), ruta, cuerpo: q.postData(), status: r.status, respuesta: r.texto });
    if (f === 'pierde') return route.abort();
    return route.fulfill({ status: r.status, headers: { ...cors, 'content-type': 'application/json' }, body: r.texto });
  };
  const admin = async (metodo, ruta, cuerpo) => { const r = await w.pedir(metodo, `/v1/admin/t/${T}${ruta}`, cuerpo && JSON.stringify(cuerpo), 'Bearer ' + TOKEN); if (r.status !== 200) throw new Error(`${metodo} ${ruta}: ${r.status} ${r.texto}`); return JSON.parse(r.texto); };
  w.admin = admin;
  // Lo que hace el panel antes de una ronda. envian: { equipo: [números de jugador] } (por defecto, el primero de cada equipo) o 'todos'.
  w.registrar = async (envian = {}, jornada = 1) => {
    const quien = new Map();
    for (const [id, js] of A.plantillas(J, jornada)) for (const p of envian[id] === 'todos' ? js : (envian[id] || [1]).map((x) => J.equipos.find((e) => e.id === id).jugadores[x - 1])) quien.set(`${id}|${await A.selloPersona(k, T, p.lic)}`, 1);
    return admin('PUT', '/licencias', { entradas: await A.entradas(k, T, J, jornada, (e, s) => quien.has(`${e}|${s}`)) });
  };
  w.abrirRonda = async (r) => admin('PUT', `/j/${r}/encuentros`, { encuentros: await Promise.all(A.encuentrosDe(J, r).map(async (x) => ({ grupo: x.grupo, local: x.local, visitante: x.visitante,
    i: await Promise.all([1, 2, 3, 4, 5, 6, 7].map((m) => A.selloAsiento(k, T, x.local, m))), d: await Promise.all([1, 2, 3, 4, 5, 6, 7].map((m) => A.selloAsiento(k, T, x.visitante, m))) }))) });
  // Un equipo que envía sin pantalla: { mesa: [local, visitante] }
  const auth = async (equipo, n = 1) => { const p = J.equipos.find((e) => e.id === equipo).jugadores[n - 1]; return { clave: await E.clave4(k, T, E.cuatroCifras(p.lic)), sello: await A.selloPersona(k, T, p.lic) }; };
  const jugador = async (ruta, cuerpo) => { const r = await w.pedir('POST', `/v1/t/${T}/${ruta}`, JSON.stringify(cuerpo)); return { status: r.status, ...JSON.parse(r.texto) }; };
  w.ver = async (equipo, ronda = 1) => jugador('equipo', { ...await auth(equipo), ronda });
  w.enviar = async (equipo, mesas, { ronda = 1, texto = '', n = 1 } = {}) => {
    const d = (await jugador('equipo', { ...await auth(equipo, n), ronda })).detalle;
    const filas = await Promise.all(Object.entries(mesas).map(async ([m, tantos]) => A.fila(k, { t: T, ronda, grupo: d.grupo, mesa: +m, sello: await A.selloAsiento(k, T, equipo, m), version: d.mesas[m - 1].envio?.version || 0, tantos, texto })));
    return jugador(`j/${ronda}/acta`, { ...await auth(equipo, n), grupo: d.grupo, filas });
  };
  // Lo mismo por piezas, para quien no puede ver las mesas: una petición a mano de la persona n de un equipo.
  w.jugador = async (equipo, n, ruta, cuerpo) => jugador(ruta, { ...await auth(equipo, n), ...cuerpo });
  w.fila = async (equipo, mesa, tantos, version) => A.fila(k, { t: T, ronda: 1, grupo: 'E1', mesa, sello: await A.selloAsiento(k, T, equipo, mesa), version, tantos });
  w.alinear = async (equipo, parejas, { ronda = 1, version = 0 } = {}) => jugador(`j/${ronda}/alineacion`, { ...await auth(equipo), version, sobre: await A.sobreAlineacion(k, { t: T, ronda, equipo }, parejas) });
  w.parejas = (equipo, desde = 1) => { const j = J.equipos.find((e) => e.id === equipo).jugadores; return [0, 1, 2, 3, 4, 5, 6].map((m) => [0, 1].map((i) => j[(desde - 1 + 2 * m + i) % j.length].lic)); };
  if (forma) { await admin('PUT', '/equipos', { forma }); await w.registrar(); }
  return w;
}

/* Abre resultado.html o envios.html con ese intermediario. s.sinFugas(): ni CSP, ni errores, ni peticiones fuera, ni una licencia en pantalla, dirección, consola o almacén.
   Las excepciones: «quién envía» del panel (#eqm-forma; Jeel, 27/12); en el móvil, la hoja de alineaciones (#hoja-alineacion) y la alineación ya entregada (.eq-con-lic), con las del
   equipo propio (Jeel, 28 y 29/12) y, cuando ya se ve, las del rival; la casilla de la licencia en el acta (.ap-lic) (Jeel, 31/12). Que no salgan antes lo mira probar_equipos_envio; y en el panel, las alineaciones al verlas (.eqm-ver) y al escribirlas (#eqm-alinear) (Jeel, 29/12). */
async function abrir(b, w, pagina, { ancho = 320, alto = 800, movil = false, reloj = false, token = false, ctx: suyo = null } = {}) {
  const ctx = suyo || await b.newContext({ viewport: { width: ancho, height: alto }, locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true, ...(movil ? { hasTouch: true, isMobile: true } : {}) });
  if (!suyo) {
    await K.recordarPrueba(ctx);
    // Cada página, su portapapeles: el del navegador es uno para todas y los apartados, que corren a la vez, se lo pisaban
    await ctx.addInitScript(() => { let t = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { t = String(x); }, readText: async () => t } }); });
    await ctx.addInitScript((tk) => { window.__panelDePrueba = true; if (tk) localStorage.setItem('tumesa.tokenenv', tk); window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); window.__impreso = 0; window.print = () => { window.__impreso++; }; }, token ? TOKEN : null);
    const cif = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(K.cifrar(K.clavePrueba(), JSON.stringify(o))) });
    const publicado = () => ({ ...w.J, publicado: '2027-02-13T10:00:00Z', jornadas: [] });
    await ctx.route('**/datos/_prueba/indice.json*', (r) => r.fulfill(cif({ version: '1.0', publicado: '2027-02-13T10:00:00Z', torneos: [{ id: T, nombre: w.J.torneo.nombre, tipo: 'equipos', estado: 'en_juego', temporada: '2026-27', jornada_actual: 1, n_jornadas: 3, n_participantes: w.J.equipos.length, ganador: null }] })));
    await ctx.route(`**/datos/_prueba/${T}/actual.json*`, (r) => r.fulfill(cif(publicado())));
    await ctx.route(`**/datos/_prueba/${T}/envios.json*`, (r) => (w.conEnvios ? r.fulfill(cif({ version: 1, k_env: w.kEnv.toString('base64url') })) : r.fulfill({ status: 404, body: 'no' })));
    await ctx.route(`${SERVIDOR}/**`, (r) => w.atender(r));
  }
  const pg = await ctx.newPage(); pg.setDefaultTimeout(12000);
  const s = { ctx, pg, malos: [], consola: [] };
  if (reloj) await pg.clock.install();
  pg.on('console', (m) => { s.consola.push(m.text()); if (/Content Security Policy|Refused to/i.test(m.text())) s.malos.push(m.text()); });
  pg.on('pageerror', (e) => s.malos.push(e.message));
  pg.on('request', (q) => { const u = new URL(q.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== new URL(base).origin && u.origin !== SERVIDOR) s.malos.push('fuera: ' + q.url()); });
  await pg.goto(`${base}/${pagina}${pagina.includes('?') ? '&' : '?'}d=datos/_prueba`);
  // Nada se sale a lo ancho y ninguna licencia a la vista.
  s.mirar = async (donde) => {
    const r = await pg.evaluate(() => { const sin = document.documentElement.cloneNode(true); for (const x of sin.querySelectorAll('#eqm-forma, #hoja-alineacion, .eq-con-lic, .ap-lic, .eqm-ver, #eqm-alinear')) x.remove(); return {
      todo: [location.href, document.title, sin.outerHTML, sin.querySelector('body').textContent, JSON.stringify(localStorage), JSON.stringify(sessionStorage), ...[...document.querySelectorAll('input,textarea')].filter((x) => !x.closest('#eqm-forma, #hoja-alineacion, #eqm-alinear')).map((x) => x.value)].join('\n'),
      sobra: document.documentElement.scrollWidth - innerWidth, estilos: document.querySelectorAll('main [style]').length, csp: window.__csp,
      fuera: [...document.querySelectorAll('main *')].filter((e) => e.getClientRects().length && !e.classList.contains('solo-lector') && (e.getBoundingClientRect().right > innerWidth + 0.5 || e.getBoundingClientRect().left < -0.5)).slice(0, 3).map((e) => e.tagName + '.' + e.className),
      cortado: [...document.querySelectorAll('main button, main p, main h2, main h3, main label, main li, main td, main option')].filter((e) => e.getClientRects().length && getComputedStyle(e).overflow !== 'visible' && e.scrollWidth > e.clientWidth + 1).slice(0, 3).map((e) => e.tagName + ' ' + e.textContent.slice(0, 30)) }; });
    const m = /(?<![0-9A-Za-z])9\d{4}(?![0-9A-Za-z])/.exec(r.todo + '\n' + s.consola.join('\n'));
    assert.deepStrictEqual([r.sobra <= 0, r.fuera, r.cortado, r.estilos, r.csp, s.malos, m && r.todo.slice(Math.max(0, m.index - 60), m.index + 20)], [true, [], [], 0, [], [], null], donde);
  };
  return s;
}
module.exports = { base, T, TOKEN, crear, abrir, A, E, X };
