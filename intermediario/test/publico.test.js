import { describe, it, expect } from 'vitest';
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
    for (const p of Object.values(w.personas)) expect(t).not.toContain(p.codigo);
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
    const w = await mundo({ conCache: true, limiteMinuto: 3 }); await w.escenario();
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
