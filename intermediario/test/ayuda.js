// Ayudante de las pruebas: hace de navegador (K_env, sellos, sobres, marcas) y de reloj. Todo inventado; PEPPER y token al azar en cada mundo.
import { env } from 'cloudflare:workers';
import { crear } from '../src/index.js';

export const ORIGEN = 'https://juguemosdomino.github.io';
const enc = new TextEncoder();
const aB64 = (u) => btoa(String.fromCharCode(...u));
const aB64url = (u) => aB64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const azar = (n) => crypto.getRandomValues(new Uint8Array(n));
export const azarTexto = (n = 12) => aB64url(azar(n));
const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256hex = async (t) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t))));

const TABLAS = ['torneos', 'jornadas', 'mesas', 'entradas', 'envios', 'reclamaciones', 'fallos', 'usos', 'redes', 'avisos', 'alineaciones'];
export async function vaciar() { await env.DB.batch(TABLAS.map((t) => env.DB.prepare('DELETE FROM ' + t))); }

// Límite por minuto simulado con el reloj de la prueba (el real, de Cloudflare, se prueba aparte).
function limitador(reloj, tope, ventanaMs) {
  const m = new Map();
  return { async limit({ key }) {
    const t = reloj.t, a = (m.get(key) || []).filter((x) => x > t - ventanaMs);
    if (a.length >= tope) { m.set(key, a); return { success: false }; }
    a.push(t); m.set(key, a); return { success: true };
  } };
}

// Caché de la Cache API simulada con el reloj de la prueba (la de verdad se prueba aparte, con caches.default).
function cacheFalsa(reloj) {
  const m = new Map();
  return {
    async match(req) { const e = m.get(req.url); if (!e || e.hasta <= reloj.t) return undefined; return new Response(e.texto, { headers: e.cabeceras }); },
    async put(req, res) {
      const seg = /max-age=(\d+)/.exec(res.headers.get('Cache-Control') || '');
      if (seg) m.set(req.url, { texto: await res.text(), cabeceras: [...res.headers], hasta: reloj.t + 1000 * +seg[1] });
    },
  };
}

// limiteMinuto = 300 y limitePublico = 300 como en wrangler.toml. conCache: usa la caché simulada (por defecto no hay caché, para ver siempre lo último).
export async function mundo({ torneo = 'sp-prueba-' + azarTexto(4).toLowerCase().replace(/[^a-z0-9]/g, 'x'), limiteMinuto = 300, limitePublico = 300, conCache = false } = {}) {
  await vaciar();
  const pepper = azarTexto(32), token = azarTexto(32), kEnv = azar(32);
  const reloj = { t: Date.UTC(2026, 11, 6, 10, 0, 0), avanzar(ms) { this.t += ms; } };
  const sql = [];
  const db = { prepare: (s) => { sql.push(s.replace(/\s+/g, ' ').trim()); return env.DB.prepare(s); }, batch: (l) => env.DB.batch(l) };
  const cache = conCache ? cacheFalsa(reloj) : null;
  const entorno = { DB: db, LIMITE_RED: limitador(reloj, limiteMinuto, 60000), LIMITE_PUBLICO: limitador(reloj, limitePublico, 60000), PEPPER: pepper, HUELLA_TOKEN_ADMIN: await sha256hex(token) };
  const app = crear({ ahora: () => reloj.t, cache });
  const clave = await crypto.subtle.importKey('raw', kEnv, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const claveAes = await crypto.subtle.importKey('raw', kEnv, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const hmac16 = async (t) => new Uint8Array(await crypto.subtle.sign('HMAC', clave, enc.encode(t))).slice(0, 16);

  const w = { torneo, pepper, token, reloj, sql, entorno, app, cache, claveAes, kEnv, personas: {} };

  // ---- HTTP ----
  w.llamar = async (metodo, ruta, { cuerpo, crudo, ip = '203.0.113.1', origen = ORIGEN, token: tk, tipo = 'application/json', cabeceras = {} } = {}) => {
    const h = new Headers(cabeceras);
    if (ip) h.set('CF-Connecting-IP', ip);
    if (origen) h.set('Origin', origen);
    if (tk) h.set('Authorization', 'Bearer ' + tk);
    let body;
    if (crudo !== undefined) body = crudo; else if (cuerpo !== undefined) body = JSON.stringify(cuerpo);
    if (body !== undefined && tipo) h.set('Content-Type', tipo);
    const pendientes = [];
    const r = await app.fetch(new Request('https://intermediario.invalid' + ruta, { method: metodo, headers: h, body }), entorno, { waitUntil: (p) => pendientes.push(p) });
    const texto = await r.text();
    await Promise.allSettled(pendientes);
    let json = null; try { json = JSON.parse(texto); } catch (e) { /* no JSON */ }
    return { status: r.status, json, texto, cabeceras: r.headers };
  };
  w.admin = (metodo, ruta, cuerpo, o = {}) => w.llamar(metodo, '/v1/admin/t/' + (o.torneo || torneo) + ruta, { cuerpo, token: o.token === undefined ? token : o.token, ...o });
  w.cron = () => app.scheduled({ cron: '23 3 * * *', scheduledTime: reloj.t }, entorno, { waitUntil() {} });

  // ---- lo que hace el navegador ----
  w.sello = async (persona) => aB64url(await hmac16('s|' + torneo + '|CP-' + persona));
  w.marca = async (jornada, grupo, mesa, resultado) => aB64url(await hmac16(`m|${torneo}|${jornada}|${grupo}|${mesa}|${resultado}`));
  w.sobre = async (jornada, grupo, mesa, sello, resultado) => {
    const iv = azar(12), aad = enc.encode(`${torneo}|${jornada}|${grupo}|${mesa}|${sello}`);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, claveAes, enc.encode(resultado)));
    return { v: 1, iv: aB64(iv), ct: aB64(ct) };
  };
  w.abrir = async (sobre, jornada, grupo, mesa, sello) => {
    const b = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const aad = enc.encode(`${torneo}|${jornada}|${grupo}|${mesa}|${sello}`);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b(sobre.iv), additionalData: aad }, claveAes, b(sobre.ct)));
  };

  // ---- jugadores y mesas ----
  // La entrada: las cuatro cifras de la licencia (inventadas) → clave4 = HMAC(K_env, "l|t|cuatro")[0..16], como la calcula el navegador.
  w.clave4 = async (cuatro) => aB64url(await hmac16('l|' + torneo + '|' + cuatro));
  w.entradas = new Map();   // nombre → { sello, clave, pareja, puesto } (lo que el panel sube con PUT /licencias)
  let siguiente = 0;
  w.subirEntradas = () => w.admin('PUT', '/licencias', { entradas: [...w.entradas.values()] });
  // Da de alta a una persona (con sus cuatro cifras, únicas por defecto) y sube la lista completa, como el panel.
  w.registrar = async (nombre, { cuatro, pareja, puesto } = {}) => {
    const n = ++siguiente, c = cuatro ?? String(1000 + n), sello = await w.sello(nombre);
    w.entradas.set(nombre, { sello, clave: await w.clave4(c), pareja: pareja ?? Math.ceil(n / 2), puesto: puesto ?? (n % 2 ? 1 : 2) });
    const r = await w.subirEntradas();
    if (r.status !== 200) throw new Error('No se pudo registrar: ' + r.texto);
    const p = w.personas[nombre] || (w.personas[nombre] = { version: 0 });
    Object.assign(p, { cuatro: c, clave: w.entradas.get(nombre).clave, sello });
    return p;
  };
  // Lo que manda el navegador para entrar: la clave y, si hubo que elegir, el sello elegido.
  w.auth = (nombre, { clave, elegir } = {}) => ({ clave: clave ?? w.personas[nombre].clave, ...(elegir ? { sello: elegir === true ? w.personas[nombre].sello : elegir } : {}) });
  w.listas = {};   // la última lista de mesas subida de cada jornada, con nombres
  w.subirMesas = async (jornada, grupos) => { // grupos: { A: { '1': { i: ['P1','P2'], d: ['P3','P4'] } } } con nombres inventados
    w.listas[jornada] = grupos;
    const out = {};
    for (const [g, ms] of Object.entries(grupos)) {
      out[g] = {};
      for (const [m, l] of Object.entries(ms)) out[g][m] = { i: await Promise.all(l.i.map(w.sello)), d: await Promise.all(l.d.map(w.sello)) };
    }
    return w.admin('PUT', `/j/${jornada}/mesas`, { grupos: out });
  };
  // Dos mesas de la jornada 1 (grupo A): P1,P2 contra P3,P4 y P5,P6 contra P7,P8. Todos con código.
  w.escenario = async () => {
    for (const n of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']) await w.registrar(n);
    const r = await w.subirMesas(1, { A: { 1: { i: ['P1', 'P2'], d: ['P3', 'P4'] }, 2: { i: ['P5', 'P6'], d: ['P7', 'P8'] } } });
    if (r.status !== 200) throw new Error('No se pudo subir la lista: ' + r.texto);
    return w;
  };
  w.cuerpoEnvio = async (nombre, resultado, { jornada = 1, grupo = 'A', mesa = '1', version, clave, elegir, delegado } = {}) => {
    const p = w.personas[nombre];
    return { ...w.auth(nombre, { clave, elegir }), ...(delegado === undefined ? {} : { delegado }), grupo, mesa, version: version ?? p.version, sobre: await w.sobre(jornada, grupo, mesa, p.sello, resultado), marca: await w.marca(jornada, grupo, mesa, resultado) };
  };
  w.enviar = async (nombre, resultado, o = {}) => {
    const { jornada = 1, ip } = o, p = w.personas[nombre];
    const r = await w.llamar('POST', `/v1/t/${torneo}/j/${jornada}/envio`, { cuerpo: await w.cuerpoEnvio(nombre, resultado, o), ip });
    if (r.status === 200 && o.version === undefined) p.version = r.json.version;
    return r;
  };
  // Un envío que sustituye a otro de la misma persona, por el único camino que queda: la lista de mesas la saca y la vuelve a meter (su envío queda descartado
  // por «lista_cambiada» y el nuevo lo sustituye). Para probar lo que pasa cuando el envío cambia de verdad bajo los ojos del árbitro.
  w.reenvio = async (nombre, resultado, { jornada = 1, ...o } = {}) => {
    const lista = w.listas[jornada], sin = {};
    for (const [g, ms] of Object.entries(lista)) { sin[g] = {}; for (const [m, l] of Object.entries(ms)) sin[g][m] = { i: l.i.filter((n) => n !== nombre), d: l.d.filter((n) => n !== nombre) }; }
    await w.subirMesas(jornada, sin); await w.subirMesas(jornada, lista);
    const version = (await w.yo(nombre, { jornada })).json.envio.version;
    return w.enviar(nombre, resultado, { jornada, version, ...o });
  };
  w.yo = (nombre, { jornada = 1, ip, clave, elegir } = {}) => w.llamar('POST', `/v1/t/${torneo}/j/${jornada}/yo`, { cuerpo: w.auth(nombre, { clave, elegir }), ip });
  w.publico = (jornada = 1, o = {}) => w.llamar('GET', `/v1/t/${torneo}/j/${jornada}/publico`, o);
  w.estadoDe = async (nombre, o) => { const r = await w.yo(nombre, o); return r.json?.envio ? { estado: r.json.envio.estado, motivo: r.json.envio.motivo } : r; };
  // Lo que lee el panel (GET /envios): la `version` del envío de este jugador en esa mesa. Es lo que el panel manda después como `visto` al aceptar.
  w.versionEnPanel = async (nombre, { jornada = 1, grupo = 'A', mesa = '1' } = {}) => (await w.admin('GET', `/j/${jornada}/envios`)).json.envios.find((e) => e.sello === w.personas[nombre].sello && e.grupo === grupo && e.mesa === mesa)?.version;
  // POST /estado como lo hace el panel: con lo que acaba de leer (`visto`). visto: null = no mandarlo; un número = mandar ese (uno viejo, por ejemplo).
  w.decidir = async (nombre, estado, extra = {}, { jornada = 1, grupo = 'A', mesa = '1', visto } = {}) => {
    const v = visto === undefined ? await w.versionEnPanel(nombre, { jornada, grupo, mesa }) : visto;
    return w.admin('POST', `/j/${jornada}/estado`, { grupo, mesa, sello: w.personas[nombre].sello, estado, ...extra, ...(v === null || v === undefined ? {} : { visto: v }) });
  };
  // Una reclamación de las que ya había antes de «no se corrige» (los jugadores ya no pueden crearlas): se siembra a mano para probar lo que el panel sigue resolviendo.
  w.sembrarReclamacion = async (nombre, resultado, { jornada = 1, grupo = 'A', mesa = '1' } = {}) => {
    const k = [torneo, jornada, grupo, mesa, w.personas[nombre].sello];
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO reclamaciones (torneo, jornada, grupo, mesa, sello, sobre, marca, estado, motivo, hora) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'revision', 'reclamacion', ?8)
        ON CONFLICT (torneo, jornada, grupo, mesa, sello) DO UPDATE SET sobre = excluded.sobre, marca = excluded.marca, estado = 'revision', motivo = 'reclamacion', hora = excluded.hora`)
        .bind(...k, JSON.stringify(await w.sobre(jornada, grupo, mesa, w.personas[nombre].sello, resultado)), await w.marca(jornada, grupo, mesa, resultado), w.reloj.t),
      env.DB.prepare('UPDATE envios SET version = version + 1 WHERE torneo = ?1 AND jornada = ?2 AND grupo = ?3 AND mesa = ?4 AND sello = ?5').bind(...k),
    ]);
  };
  w.filas = async (tabla) => (await env.DB.prepare('SELECT * FROM ' + tabla).all()).results;
  w.volcado = async () => JSON.stringify(Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, await w.filas(t)]))));
  // Redes distintas: ip(n) = un /24 propio de IPv4; v6(a, b, host) = el /64 «b» del /48 «a».
  w.ip = (n) => `10.${n >> 8}.${n & 255}.9`;
  w.v4 = (c, d) => `198.51.${c}.${d}`;
  w.v6 = (a, b = 1, host = 1) => `2001:db8:${a.toString(16)}:${b.toString(16)}::${host.toString(16)}`;
  // La clave de unas cuatro cifras que seguro no están registradas (para los fallos).
  w.mala = await w.clave4('ajena');            // una clave que nunca está registrada (las registradas son siempre de 4 cifras)
  w.claveAjena = async () => { const mios = new Set([...w.entradas.values()].map((e) => e.clave)); for (let i = 0; ; i++) { const c = await w.clave4(String(9000 + i)); if (!mios.has(c)) return c; } };
  return w;
}
export const MIN = 60000, HORA = 3600000, DIA = 86400000;
