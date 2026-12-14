import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { mundo, ORIGEN, azarTexto, DIA, HORA } from './ayuda.js';
import { LIMITES as L } from '../src/limites.js';

describe('token de administración', () => {
  it('token incorrecto, ausente o de otro formato: 401, siempre lo mismo, y cuenta como fallo de la red', async () => {
    const w = await mundo();
    const ruta = '/avisos';
    const a = await w.admin('GET', ruta, undefined, { token: azarTexto(32), ip: w.ip(1) });
    const b = await w.admin('GET', ruta, undefined, { token: null, ip: w.ip(2) });
    const c = await w.admin('GET', ruta, undefined, { token: w.token + 'x', ip: w.ip(3) });
    const d = await w.llamar('GET', `/v1/admin/t/${w.torneo}${ruta}`, { cabeceras: { Authorization: 'Basic ' + w.token }, ip: w.ip(4) });
    for (const r of [a, b, c, d]) { expect(r.status).toBe(401); expect(r.json.error).toBe('token_no_valido'); }
    expect(new Set([a.texto, b.texto, c.texto, d.texto]).size).toBe(1);
    expect((await w.admin('GET', ruta, undefined, { ip: w.ip(1) })).status).toBe(200);   // el bueno sigue valiendo
  });

  it(`${L.fallosHora} fallos de token bloquean la red una hora, también con el token bueno; en la bolsa del campeonato no cuentan`, async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < L.fallosHora; i++) await w.admin('GET', '/avisos', undefined, { token: azarTexto(32), ip: w.ip(9) });
    const r = await w.admin('GET', '/avisos', undefined, { ip: w.ip(9) });
    expect(r.status).toBe(429);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(10) })).json.pausada).toBe(false);
    expect((await w.yo('P1', { ip: w.ip(10) })).status).toBe(200);
    w.reloj.avanzar(HORA + 1000);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(9) })).status).toBe(200);
  });

  it('el servidor solo guarda la huella del token: sin la variable, nada de administración funciona', async () => {
    const w = await mundo();
    const sin = { ...w.entorno, HUELLA_TOKEN_ADMIN: undefined };
    const r = await w.app.fetch(new Request(`https://x.invalid/v1/admin/t/${w.torneo}/avisos`, { headers: { Authorization: 'Bearer ' + w.token, 'CF-Connecting-IP': w.ip(1) } }), sin, { waitUntil() {} });
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain(w.token);
  });
});

describe('lo que se guarda', () => {
  it('la IP no se guarda en claro (solo su huella) ni en los fallos ni en los usos', async () => {
    const w = await mundo(); await w.escenario();
    await w.yo('P1', { clave: w.mala, ip: '203.0.113.99' });
    await w.yo('P1', { ip: '2001:db8:7:7::5' });
    const v = await w.volcado();
    expect(v).not.toContain('203.0.113.99'); expect(v).not.toContain('2001:db8');
    expect((await w.filas('fallos'))[0].red).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await w.filas('fallos'))[0].zona).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await w.filas('redes'))[0].red).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('cambiar el PEPPER invalida todas las entradas: hay que volver a registrarlas con «Registrar licencias»', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.yo('P1', { ip: w.ip(30) })).status).toBe(200);
    const otro = { ...w.entorno, PEPPER: azarTexto(32) };
    const llamar = (ruta, cuerpo, tk, metodo = 'POST', ip = 31) => w.app.fetch(new Request('https://x.invalid' + ruta, { method: metodo, headers: { 'content-type': 'application/json', ...(tk ? { Authorization: 'Bearer ' + tk } : {}), 'CF-Connecting-IP': w.ip(ip) }, body: JSON.stringify(cuerpo) }), otro, { waitUntil() {} });
    expect((await llamar(`/v1/t/${w.torneo}/j/1/yo`, { clave: w.personas.P1.clave })).status).toBe(401);
    // Registradas otra vez con el PEPPER nuevo, vuelven a valer y los envíos siguen ahí.
    expect((await llamar(`/v1/admin/t/${w.torneo}/licencias`, { entradas: [...w.entradas.values()] }, w.token, 'PUT', 32)).status).toBe(200);
    const bien = await llamar(`/v1/t/${w.torneo}/j/1/yo`, { clave: w.personas.P1.clave }, null, 'POST', 33);
    expect(bien.status).toBe(200);
    expect((await w.filas('entradas')).filter((c) => c.sello === w.personas.P1.sello)).toHaveLength(1);
  });
});

describe('CORS y origen', () => {
  it('solo https://juguemosdomino.github.io; sin cookies', async () => {
    const w = await mundo(); await w.escenario();
    const ok = await w.publico(1);
    expect(ok.cabeceras.get('Access-Control-Allow-Origin')).toBe(ORIGEN);
    expect(ok.cabeceras.get('Vary')).toContain('Origin');
    expect(ok.cabeceras.get('Access-Control-Allow-Credentials')).toBe(null);
    expect(ok.cabeceras.get('Set-Cookie')).toBe(null);
  });

  it('otro origen: 403 sin cabeceras CORS, y no se procesa nada (ni siquiera se mira la clave)', async () => {
    const w = await mundo(); await w.escenario();
    for (const origen of ['https://evil.example', 'https://juguemosdomino.github.io.evil.example', 'http://juguemosdomino.github.io', 'null', 'https://JUGUEMOSDOMINO.github.io:444']) {
      w.sql.length = 0;
      const r = await w.llamar('POST', `/v1/t/${w.torneo}/j/1/yo`, { cuerpo: { clave: w.personas.P1.clave }, origen });
      expect(r.status, origen).toBe(403); expect(r.json.error).toBe('origen_no_permitido');
      expect(r.cabeceras.get('Access-Control-Allow-Origin')).toBe(null);
      expect(w.sql).toEqual([]);
    }
    const a = await w.admin('GET', '/avisos', undefined, { origen: 'https://evil.example' });
    expect(a.status).toBe(403);
    const p = await w.publico(1, { origen: 'https://evil.example' });
    expect(p.status).toBe(403); expect(p.cabeceras.get('Access-Control-Allow-Origin')).toBe(null);
    expect(await w.filas('fallos')).toHaveLength(0);
  });

  it('la petición previa (OPTIONS): 204 con el origen bueno, 403 con otro', async () => {
    const w = await mundo();
    const ok = await w.llamar('OPTIONS', `/v1/t/${w.torneo}/j/1/envio`, { cabeceras: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
    expect(ok.status).toBe(204);
    expect(ok.cabeceras.get('Access-Control-Allow-Origin')).toBe(ORIGEN);
    expect(ok.cabeceras.get('Access-Control-Allow-Methods')).toMatch(/POST/);
    expect(ok.cabeceras.get('Access-Control-Allow-Headers').toLowerCase()).toMatch(/content-type/);
    const mal = await w.llamar('OPTIONS', `/v1/t/${w.torneo}/j/1/envio`, { origen: 'https://evil.example' });
    expect(mal.status).toBe(403); expect(mal.cabeceras.get('Access-Control-Allow-Origin')).toBe(null);
  });

  it('rutas y métodos que no existen', async () => {
    const w = await mundo();
    expect((await w.llamar('GET', '/v1/nada')).status).toBe(404);
    expect((await w.llamar('GET', `/v1/t/${w.torneo}/j/1/envio`)).status).toBe(405);
    expect((await w.llamar('GET', `/v1/t/${w.torneo}/j/0/publico`)).status).toBe(404);
    expect((await w.llamar('GET', `/v1/t/MAYUSCULAS/j/1/publico`)).status).toBe(404);
  });
});

describe('entradas: registrar y retirar', () => {
  it('registrar guarda solo la huella; la misma lista dos veces deja lo mismo', async () => {
    const w = await mundo();
    const e = { sello: await w.sello('P1'), clave: await w.clave4('1234'), pareja: 1, puesto: 1 };
    expect((await w.admin('PUT', '/licencias', { entradas: [e] })).json).toEqual({ registradas: 1 });
    expect((await w.admin('PUT', '/licencias', { entradas: [e] })).json).toEqual({ registradas: 1 });
    expect(await w.filas('entradas')).toHaveLength(1);
    const v = await w.volcado();
    expect(v).not.toContain(e.clave); expect(v).not.toContain('1234');
    expect((await w.filas('entradas'))[0].huella).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('dos personas pueden compartir las cuatro cifras (la misma clave), pero no un sello', async () => {
    const w = await mundo();
    const clave = await w.clave4('4242');
    const bien = await w.admin('PUT', '/licencias', { entradas: [{ sello: await w.sello('P1'), clave, pareja: 1, puesto: 1 }, { sello: await w.sello('P2'), clave, pareja: 2, puesto: 2 }] });
    expect(bien.json).toEqual({ registradas: 2 });
    const mal = await w.admin('PUT', '/licencias', { entradas: [{ sello: await w.sello('P1'), clave, pareja: 1, puesto: 1 }, { sello: await w.sello('P1'), clave, pareja: 2, puesto: 2 }] });
    expect(mal.status).toBe(422);
    expect(await w.filas('entradas')).toHaveLength(2);       // lo anterior sigue como estaba
  });

  it('quitar a alguien de la lista: deja de valer al momento y sus envíos se conservan (y siguen en la web si estaban provisionales)', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.enviar('P3', 'J|3-1');
    w.entradas.delete('P1'); await w.subirEntradas();
    expect((await w.yo('P1', { ip: w.ip(60) })).status).toBe(401);
    expect((await w.enviar('P1', 'J|3-2', { version: 1, ip: w.ip(61) })).status).toBe(401);
    expect((await w.filas('envios')).filter((f) => f.sello === w.personas.P1.sello)).toHaveLength(1);
    expect((await w.publico()).json.mesas).toHaveLength(1);
  });
});

describe('lista de mesas', () => {
  const sellos = async (w, ...n) => Promise.all(n.map((x) => w.sello(x)));
  it('rechaza listas que no valen: sello repetido, lado vacío, más de 2 por lado, claves raras, sellos mal formados', async () => {
    const w = await mundo();
    const [a, b, c, d, e] = await sellos(w, 'A', 'B', 'C', 'D', 'E');
    const casos = [
      { A: { 1: { i: [a, b], d: [c, a] } } },
      { A: { 1: { i: [a], d: [] } } },
      { A: { 1: { i: [a, b, c], d: [d] } } },
      { A: { 1: { i: [a], d: [b], z: [c] } } },
      { A: { 1: { i: ['corto'], d: [b] } } },
      { 'grupo malo': { 1: { i: [a], d: [b] } } },
      { A: { 'x': { i: [a], d: [b] } } },
      { A: { 1: { i: [a], d: [b] }, 2: { i: [a], d: [e] } } },
      {},
    ];
    for (const grupos of casos) expect((await w.admin('PUT', '/j/1/mesas', { grupos })).status, JSON.stringify(grupos)).toBe(422);
    expect((await w.admin('PUT', '/j/0/mesas', { grupos: { A: { 1: { i: [a], d: [b] } } } })).status).toBe(404);
    expect(await w.filas('mesas')).toHaveLength(0);
  });
  it('subir otra vez sustituye la lista entera', async () => {
    const w = await mundo(); await w.escenario();
    expect(await w.filas('mesas')).toHaveLength(8);
    await w.subirMesas(1, { A: { 1: { i: ['P1'], d: ['P3'] } } });
    expect(await w.filas('mesas')).toHaveLength(2);
  });
});

describe('borrar y limpiar', () => {
  it('borrar todo de un campeonato: no queda nada suyo y las entradas dejan de valer; los demás campeonatos, intactos', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1'); await w.yo('P1', { clave: w.mala, ip: w.ip(80) });
    const otro = 'otro-campeonato-3';
    await w.admin('PUT', '/licencias', { entradas: [{ clave: w.mala, sello: await w.sello('PX'), pareja: 1, puesto: 1 }] }, { torneo: otro });
    expect((await w.admin('DELETE', '')).status).toBe(200);
    for (const t of ['torneos', 'jornadas', 'mesas', 'entradas', 'envios', 'reclamaciones', 'usos', 'redes', 'avisos']) {
      expect((await w.filas(t)).filter((f) => f.torneo === w.torneo), t).toEqual([]);
    }
    expect((await w.filas('fallos')).filter((f) => f.torneo === w.torneo)).toEqual([]);
    expect((await w.filas('entradas')).filter((f) => f.torneo === otro)).toHaveLength(1);
    expect((await w.yo('P1', { ip: w.ip(81) })).status).toBe(401);
    expect((await w.publico()).status).toBe(404);
  });

  it('la limpieza diaria borra los contadores de más de 24 h y deja los recientes', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < 4; i++) await w.yo('P1', { clave: w.mala, ip: w.ip(90) });
    await w.yo('P1', { ip: w.ip(91) });
    await w.enviar('P1', 'J|3-1');
    w.reloj.avanzar(23 * HORA);
    await w.yo('P1', { clave: w.mala, ip: w.ip(92) });
    await w.cron();
    expect(await w.filas('fallos')).toHaveLength(5);
    w.reloj.avanzar(HORA + 1000);
    await w.cron();
    const f = await w.filas('fallos');
    expect(f).toHaveLength(1);
    w.reloj.avanzar(DIA);
    await w.cron();
    expect(await w.filas('fallos')).toHaveLength(0);
    expect(await w.filas('usos')).toHaveLength(0);
    expect(await w.filas('redes')).toHaveLength(0);
    expect(await w.filas('envios')).toHaveLength(1);                      // los envíos NO se tocan
  });

  it('un campeonato cerrado se borra entero a los 60 días, no antes; uno abierto, nunca', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1');
    const otro = 'campeonato-abierto';
    await w.admin('PUT', '/licencias', { entradas: [{ clave: w.mala, sello: await w.sello('PX'), pareja: 1, puesto: 1 }] }, { torneo: otro });
    expect((await w.admin('POST', '/cierre', { cerrado: true })).status).toBe(200);
    expect((await w.filas('jornadas')).every((j) => j.cerrada === 1)).toBe(true);        // cerrar el campeonato cierra sus jornadas
    expect((await w.enviar('P1', 'J|3-2')).status).toBe(409);
    w.reloj.avanzar(59 * DIA); await w.cron();
    expect(await w.filas('envios')).toHaveLength(1);
    w.reloj.avanzar(DIA + 1000); await w.cron();
    for (const t of ['torneos', 'jornadas', 'mesas', 'entradas', 'envios']) expect((await w.filas(t)).filter((f) => (f.torneo ?? f.id) === w.torneo), t).toEqual([]);
    expect((await w.filas('entradas')).filter((f) => f.torneo === otro)).toHaveLength(1);
  });

  it('el cron borra los avisos de campeonatos que no existen y deja los de los que sí', async () => {
    const w = await mundo(); await w.escenario();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO avisos (torneo, tipo, detalle, hora) VALUES ('fantasma-sin-fila', 'pausa_codigos', '', ?1)").bind(w.reloj.t),
      env.DB.prepare("INSERT INTO avisos (torneo, tipo, detalle, hora) VALUES (?1, 'codigo_varias_redes', 'x', ?2)").bind(w.torneo, w.reloj.t),
    ]);
    await w.cron();
    expect((await w.filas('avisos')).map((a) => a.torneo)).toEqual([w.torneo]);
  });

  it('un campeonato sin ninguna actividad en 365 días se borra aunque no se cerrara; con actividad reciente, no', async () => {
    const w = await mundo(); await w.escenario();
    await w.enviar('P1', 'J|3-1');
    w.reloj.avanzar(300 * DIA);
    const otro = 'campeonato-activo';
    await w.admin('PUT', '/licencias', { entradas: [{ clave: w.mala, sello: await w.sello('PX'), pareja: 1, puesto: 1 }] }, { torneo: otro });
    w.reloj.avanzar(64 * DIA); await w.cron();
    expect(await w.filas('envios')).toHaveLength(1);                     // 364 días: todavía
    w.reloj.avanzar(2 * DIA); await w.cron();
    for (const t of ['torneos', 'jornadas', 'mesas', 'entradas', 'envios']) expect((await w.filas(t)).filter((f) => (f.torneo ?? f.id) === w.torneo), t).toEqual([]);
    expect((await w.filas('entradas')).filter((f) => f.torneo === otro)).toHaveLength(1);
    expect((await w.filas('torneos')).map((t) => t.id)).toEqual([otro]);
  });

  it('un campeonato con actividad del árbitro (cierre o apertura de jornada) a los 300 días no se borra a los 366', async () => {
    const w = await mundo(); await w.escenario();
    w.reloj.avanzar(300 * DIA);
    await w.admin('POST', '/j/1/cierre', { cerrada: true });
    w.reloj.avanzar(66 * DIA); await w.cron();
    expect(await w.filas('mesas')).toHaveLength(8);
  });

  it('reabrir una jornada de un campeonato cerrado lo deja abierto (sin cerrado_en) y la respuesta lo dice', async () => {
    const w = await mundo(); await w.escenario();
    await w.admin('POST', '/cierre', { cerrado: true });
    expect((await w.filas('torneos'))[0].cerrado_en).not.toBe(null);
    const r = await w.admin('POST', '/j/1/cierre', { cerrada: false });
    expect(r.status).toBe(200); expect(r.json).toEqual({ ok: true, campeonato_reabierto: true });
    expect((await w.filas('torneos'))[0].cerrado_en).toBe(null);
    expect((await w.filas('jornadas'))[0].cerrada).toBe(0);
    w.reloj.avanzar(90 * DIA); await w.cron();                           // ya no se borra a los 60 días
    expect(await w.filas('mesas')).toHaveLength(8);
  });

  it('reabrir una jornada de un campeonato abierto, o cerrar una, no dice que se haya reabierto nada', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.admin('POST', '/j/1/cierre', { cerrada: true })).json).toEqual({ ok: true, campeonato_reabierto: false });
    expect((await w.admin('POST', '/j/1/cierre', { cerrada: false })).json).toEqual({ ok: true, campeonato_reabierto: false });
  });

  it('reabrir un campeonato cerrado frena su borrado', async () => {
    const w = await mundo(); await w.escenario();
    await w.admin('POST', '/cierre', { cerrado: true });
    w.reloj.avanzar(30 * DIA);
    await w.admin('POST', '/cierre', { cerrado: false });
    w.reloj.avanzar(90 * DIA); await w.cron();
    expect(await w.filas('mesas')).toHaveLength(8);
  });
});
