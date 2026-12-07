// Ayudante de las pruebas: hace de navegador (K_env, sellos, sobres, marcas) y de reloj. Todo inventado; PEPPER y token al azar en cada mundo.
import { env } from 'cloudflare:workers';
import { crear } from '../src/index.js';
import { nuevo as nuevoCodigo } from '../src/codigo.js';

export const ORIGEN = 'https://juguemosdomino.github.io';
const enc = new TextEncoder();
const aB64 = (u) => btoa(String.fromCharCode(...u));
const aB64url = (u) => aB64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const azar = (n) => crypto.getRandomValues(new Uint8Array(n));
export const azarTexto = (n = 12) => aB64url(azar(n));
const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256hex = async (t) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t))));

const TABLAS = ['torneos', 'jornadas', 'mesas', 'codigos', 'envios', 'reclamaciones', 'fallos', 'usos', 'redes', 'avisos'];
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

// limiteMinuto = 60 y limitePublico = 300 como en wrangler.toml. conCache: usa la caché simulada (por defecto no hay caché, para ver siempre lo último).
export async function mundo({ torneo = 'sp-prueba-' + azarTexto(4).toLowerCase().replace(/[^a-z0-9]/g, 'x'), limiteMinuto = 60, limitePublico = 300, conCache = false } = {}) {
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
  w.registrar = async (nombre, { regenerar = false } = {}) => {
    const codigo = nuevoCodigo(), sello = await w.sello(nombre);
    const r = await w.admin('POST', '/codigos', { codigos: [{ codigo, sello, regenerar }] });
    if (r.status !== 200) throw new Error('No se pudo registrar: ' + r.texto);
    const p = w.personas[nombre] || (w.personas[nombre] = { version: 0 });
    Object.assign(p, { codigo, sello });
    return p;
  };
  w.subirMesas = async (jornada, grupos) => { // grupos: { A: { '1': { i: ['P1','P2'], d: ['P3','P4'] } } } con nombres inventados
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
  w.cuerpoEnvio = async (nombre, resultado, { jornada = 1, grupo = 'A', mesa = '1', version, codigo } = {}) => {
    const p = w.personas[nombre];
    return { codigo: codigo ?? p.codigo, grupo, mesa, version: version ?? p.version, sobre: await w.sobre(jornada, grupo, mesa, p.sello, resultado), marca: await w.marca(jornada, grupo, mesa, resultado) };
  };
  w.enviar = async (nombre, resultado, o = {}) => {
    const { jornada = 1, ip } = o, p = w.personas[nombre];
    const r = await w.llamar('POST', `/v1/t/${torneo}/j/${jornada}/envio`, { cuerpo: await w.cuerpoEnvio(nombre, resultado, o), ip });
    if (r.status === 200 && o.version === undefined) p.version = r.json.version;
    return r;
  };
  w.yo = (nombre, { jornada = 1, ip, codigo } = {}) => w.llamar('POST', `/v1/t/${torneo}/j/${jornada}/yo`, { cuerpo: { codigo: codigo ?? w.personas[nombre].codigo }, ip });
  w.publico = (jornada = 1, o = {}) => w.llamar('GET', `/v1/t/${torneo}/j/${jornada}/publico`, o);
  w.estadoDe = async (nombre, o) => { const r = await w.yo(nombre, o); return r.json?.envio ? { estado: r.json.envio.estado, motivo: r.json.envio.motivo } : r; };
  // Lo que lee el panel (GET /envios): la `version` del envío de este jugador en esa mesa. Es lo que el panel manda después como `visto` al aceptar.
  w.versionEnPanel = async (nombre, { jornada = 1, grupo = 'A', mesa = '1' } = {}) => (await w.admin('GET', `/j/${jornada}/envios`)).json.envios.find((e) => e.sello === w.personas[nombre].sello && e.grupo === grupo && e.mesa === mesa)?.version;
  // POST /estado como lo hace el panel: con lo que acaba de leer (`visto`). visto: null = no mandarlo; un número = mandar ese (uno viejo, por ejemplo).
  w.decidir = async (nombre, estado, extra = {}, { jornada = 1, grupo = 'A', mesa = '1', visto } = {}) => {
    const v = visto === undefined ? await w.versionEnPanel(nombre, { jornada, grupo, mesa }) : visto;
    return w.admin('POST', `/j/${jornada}/estado`, { grupo, mesa, sello: w.personas[nombre].sello, estado, ...extra, ...(v === null || v === undefined ? {} : { visto: v }) });
  };
  w.filas = async (tabla) => (await env.DB.prepare('SELECT * FROM ' + tabla).all()).results;
  w.volcado = async () => JSON.stringify(Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, await w.filas(t)]))));
  // Redes distintas: ip(n) = un /24 propio de IPv4; v6(a, b, host) = el /64 «b» del /48 «a».
  w.ip = (n) => `10.${n >> 8}.${n & 255}.9`;
  w.v4 = (c, d) => `198.51.${c}.${d}`;
  w.v6 = (a, b = 1, host = 1) => `2001:db8:${a.toString(16)}:${b.toString(16)}::${host.toString(16)}`;
  // Un código con forma válida que seguro no está registrado (para los fallos).
  w.codigoAjeno = () => { const mios = new Set(Object.values(w.personas).map((p) => p.codigo)); for (;;) { const c = nuevoCodigo(); if (!mios.has(c)) return c; } };
  return w;
}
export const MIN = 60000, HORA = 3600000, DIA = 86400000;
