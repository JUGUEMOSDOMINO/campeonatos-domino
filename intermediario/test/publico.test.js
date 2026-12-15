import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { mundo, ORIGEN } from './ayuda.js';
import { crear } from '../src/index.js';

describe('consulta pública por campeonato y jornada', () => {
  it('sin abrir: dice que no está abierta y no devuelve mesas; campeonato desconocido: 404', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.publico(2)).json).toEqual({ jornada: 'sin_abrir', mesas: [] });
    expect((await w.llamar('GET', '/v1/t/no-existe-este/j/1/publico')).status).toBe(404);
  });

  it('solo mesas provisionales o aceptadas, y de cada una solo esos envíos', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');       // mesa 1: provisional
    await w.enviar('P5', 'J|3-0', { mesa: '2' });                       // mesa 2: en revisión
    const pub = (await w.publico()).json;
    expect(pub.mesas.map((m) => m.mesa)).toEqual(['1']);
    const v = JSON.stringify(pub);
    expect(v).not.toContain('"revision"');
    expect(v).not.toContain(w.personas.P5.sello);
  });

  it('con la jornada cerrada sigue consultándose y lo dice', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');
    await w.admin('POST', '/j/1/cierre', { cerrada: true });
    const pub = (await w.publico()).json;
    expect(pub.jornada).toBe('cerrada'); expect(pub.mesas).toHaveLength(1);
  });

  it('no lleva ni nombres, ni códigos, ni horas, ni versiones', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');
    const t = (await w.publico()).texto;
    for (const p of Object.values(w.personas)) expect(t).not.toContain(p.clave);
    expect(t).not.toMatch(/"hora"|"version"|CP-/);
  });

  it('se puede cachear unos segundos', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.publico()).cabeceras.get('Cache-Control')).toMatch(/max-age=\d+/);
    expect((await w.yo('P1')).cabeceras.get('Cache-Control')).toBe('no-store');
  });
});

describe('consulta pública: caché y límite por red', () => {
  const desdeD1 = (w, f) => { w.sql.length = 0; return f().then((r) => ({ r, d1: w.sql.length })); };

  it('la segunda petición se sirve de la caché del Worker: no lee D1, y repite lo mismo', async () => {
    const w = await mundo({ conCache: true }); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');
    const a = await desdeD1(w, () => w.publico(1, { ip: w.ip(1) }));
    expect(a.d1).toBeGreaterThan(0); expect(a.r.status).toBe(200);
    const b = await desdeD1(w, () => w.publico(1, { ip: w.ip(2) }));
    expect(b.d1).toBe(0);
    expect(b.r.texto).toBe(a.r.texto);
  });

  it('la caché dura unos segundos (15): después vuelve a leer y ve lo nuevo', async () => {
    const w = await mundo({ conCache: true }); await w.escenario();
    await w.enviar('P1', 'J|3-1');
    expect((await w.publico()).json.mesas).toEqual([]);
    await w.enviar('P3', 'J|3-1');
    w.reloj.avanzar(14000);
    expect((await w.publico()).json.mesas).toEqual([]);           // todavía la copia vieja
    w.reloj.avanzar(2000);
    expect((await w.publico()).json.mesas).toHaveLength(1);
  });

  it('la caché es por campeonato y jornada, y no guarda errores', async () => {
    const w = await mundo({ conCache: true }); await w.escenario();
    expect((await w.llamar('GET', '/v1/t/no-existe-este/j/1/publico')).status).toBe(404);
    const d = await desdeD1(w, () => w.llamar('GET', '/v1/t/no-existe-este/j/1/publico'));
    expect(d.r.status).toBe(404); expect(d.d1).toBeGreaterThan(0);
    expect((await w.publico(2)).json.jornada).toBe('sin_abrir');
    expect((await w.publico(1)).json.jornada).toBe('abierta');
  });

  it('con la caché, las cabeceras CORS son las de cada petición (nunca las de otra)', async () => {
    const w = await mundo({ conCache: true }); await w.escenario();
    const a = await w.publico(1);
    expect(a.cabeceras.get('Access-Control-Allow-Origin')).toBe(ORIGEN);
    const sin = await w.publico(1, { origen: null });
    expect(sin.cabeceras.get('Access-Control-Allow-Origin')).toBe(null);
    const mal = await w.publico(1, { origen: 'https://evil.example' });
    expect(mal.status).toBe(403); expect(mal.cabeceras.get('Access-Control-Allow-Origin')).toBe(null);
    expect(sin.cabeceras.get('Cache-Control')).toMatch(/^public, max-age=\d+$/);
  });

  it('desde la caché no se gasta el límite por minuto (un local con muchos móviles no se corta), pero lo que llega a D1 sí tiene límite', async () => {
    const w = await mundo({ conCache: true, limitePublico: 3 }); await w.escenario();
    for (let i = 0; i < 20; i++) expect((await w.publico(1, { ip: w.ip(1) })).status).toBe(200);
    const nuevos = [];
    for (let j = 2; j <= 7; j++) nuevos.push((await w.publico(j, { ip: w.ip(2) })).status);    // jornadas distintas = fallos de caché
    expect(nuevos).toEqual([200, 200, 200, 429, 429, 429]);
  });

  it('el Worker usa de verdad la Cache API (caches.default)', async () => {
    const w = await mundo(); await w.escenario();
    const app = crear({ ahora: () => w.reloj.t });                // caché por defecto
    const pend = [];
    const pedir = async () => {
      const r = await app.fetch(new Request(`https://x.invalid/v1/t/${w.torneo}/j/1/publico`, { headers: { 'CF-Connecting-IP': w.ip(1), Origin: ORIGEN } }), w.entorno, { waitUntil: (p) => pend.push(p) });
      await Promise.allSettled(pend); return r.status;
    };
    expect(await pedir()).toBe(200);
    w.sql.length = 0;
    expect(await pedir()).toBe(200);
    expect(w.sql).toEqual([]);
  });
});

// Petición #19, punto D: el navegador guarda la respuesta 5 s (el Worker, 15), y una copia más vieja nunca sustituye a una más nueva en la caché.
describe('consulta pública: el navegador solo guarda 5 s y la caché no retrocede', () => {
  it('Cache-Control del navegador: max-age=5, leído de D1 o servido de la caché, y la hora de lectura de la copia no sale al cliente', async () => {
    const w = await mundo({ conCache: true }); await w.escenario();
    const a = await w.publico(1, { ip: w.ip(1) }), b = await w.publico(1, { ip: w.ip(2) });
    for (const r of [a, b]) { expect(r.cabeceras.get('Cache-Control')).toBe('public, max-age=5'); expect(r.cabeceras.get('X-Leido-En')).toBe(null); }
  });

  it('una lectura vieja que llega tarde a la caché no pisa a la nueva', async () => {
    const w = await mundo({ conCache: true }); await w.escenario();
    await w.enviar('P1', 'J|3-1');
    // A lee D1 (sin mesas publicadas) y se queda parada antes de guardar; entonces la mesa pasa a provisional y B lee y guarda lo nuevo.
    let suelta, leyo; const puerta = new Promise((r) => { suelta = r; }), yaLeyo = new Promise((r) => { leyo = r; });
    const dbLenta = { prepare: (q) => w.entorno.DB.prepare(q), batch: async (l) => { const r = await w.entorno.DB.batch(l); leyo(); await puerta; return r; } };
    const pend = [];
    const pedirA = w.app.fetch(new Request(`https://x.invalid/v1/t/${w.torneo}/j/1/publico`, { headers: { 'CF-Connecting-IP': w.ip(1), Origin: ORIGEN } }), { ...w.entorno, DB: dbLenta }, { waitUntil: (p) => pend.push(p) });
    await yaLeyo;
    w.reloj.avanzar(1000);
    await w.enviar('P3', 'J|3-1');
    w.reloj.avanzar(1000);
    expect((await w.publico(1, { ip: w.ip(2) })).json.mesas).toHaveLength(1);                 // B: copia nueva en la caché
    suelta();
    expect((await (await pedirA).json()).mesas).toEqual([]);                                  // A contesta con lo que leyó...
    await Promise.allSettled(pend);                                                           // ...y su intento de guardarlo termina aquí
    w.reloj.avanzar(1000);
    expect((await w.publico(1, { ip: w.ip(3) })).json.mesas).toHaveLength(1);                 // la caché sigue con la nueva
  });
});

// Petición #19, punto E: en *.workers.dev la Cache API no hace nada, así que /publico lleva su propio límite por red (300 por minuto, aparte del de 60).
describe('consulta pública: límite propio de 300 por minuto y red', () => {
  it('300 peticiones por minuto desde una red; la 301 espera, y pasado el minuto vuelve', async () => {
    const w = await mundo(); await w.escenario();
    const n = []; for (let i = 0; i < 301; i++) n.push((await w.publico(1, { ip: w.ip(4) })).status);
    expect(n.slice(0, 300)).toEqual(Array(300).fill(200)); expect(n[300]).toBe(429);
    expect((await w.publico(1, { ip: w.ip(5) })).status).toBe(200);                           // otra red, no se entera
    w.reloj.avanzar(61000);
    expect((await w.publico(1, { ip: w.ip(4) })).status).toBe(200);
  });

  it('no comparte cuenta con las rutas de jugador (300 por minuto) y sus rechazos no cuentan para nada', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < 305; i++) await w.publico(1, { ip: w.ip(6) });
    expect((await w.yo('P1', { ip: w.ip(6) })).status).toBe(200);                              // lo de /publico no gastó los 300 de jugador
    expect(await w.filas('fallos')).toHaveLength(0);
    for (let i = 0; i < 299; i++) await w.yo('P1', { ip: w.ip(7) });
    expect((await w.publico(1, { ip: w.ip(7) })).status).toBe(200);                            // y al revés
  });

  it('el límite real de Cloudflare (binding LIMITE_PUBLICO) está enchufado y es de 300 por minuto', async () => {
    const w = await mundo(); await w.escenario();
    const app = crear({ ahora: () => w.reloj.t, cache: null });
    const real = { ...w.entorno, LIMITE_PUBLICO: env.LIMITE_PUBLICO };
    const estados = [];
    for (let i = 0; i < 304; i++) estados.push((await app.fetch(new Request(`https://x.invalid/v1/t/${w.torneo}/j/1/publico`, { headers: { 'CF-Connecting-IP': w.ip(88) } }), real, { waitUntil() {} })).status);
    expect(estados.slice(0, 300)).toEqual(Array(300).fill(200));
    expect(estados.slice(300)).toContain(429);
  });
});
