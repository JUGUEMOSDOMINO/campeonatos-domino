// En el local casi todos los jugadores salen por la misma dirección (la wifi o los datos del móvil de la organización): para el Worker son UNA red.
// Pocos fallos de muchas personas no pueden dejar sin entrada al resto ni parar el campeonato; y el panel de la Mesa tiene sus propios topes.
import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { mundo, HORA, MIN, azarTexto } from './ayuda.js';
import { LIMITES as L } from '../src/limites.js';

const PERSONAS = 15;

describe('muchos jugadores detrás de la misma red', () => {
  it('una sola red nunca puede, ella sola, pausar el campeonato ni gastar el tope de una zona entera', () => {
    expect(L.fallosDia).toBeLessThan(L.globalDia);
    expect(L.fallosZonaDia).toBeLessThan(L.globalDia);
    expect(L.fallosHora).toBeGreaterThanOrEqual(2 * PERSONAS / 3);      // una ronda con 15 personas fallando una vez cabe de sobra
  });

  it(`${PERSONAS} personas distintas, 1 fallo cada una, misma red: ninguna se queda fuera, no hay pausa y la persona 16 entra`, async () => {
    const w = await mundo(); await w.escenario();
    const ip = w.ip(7);
    for (let i = 0; i < PERSONAS; i++) {
      w.reloj.avanzar(20 * 1000);
      const r = await w.yo('P1', { ip, clave: await w.clave4('9' + String(100 + i)) });         // cada una teclea unas cifras que no son de nadie
      expect(r.status).toBe(401); expect(r.json.mensaje).toBe('Licencia no válida');
    }
    expect(await w.filas('fallos')).toHaveLength(PERSONAS);
    // La siguiente persona de esa misma red, con sus cifras buenas, entra y puede enviar.
    expect((await w.yo('P2', { ip })).status).toBe(200);
    expect((await w.enviar('P2', 'J|3-1', { ip })).status).toBe(200);
    expect((await w.yo('P3', { ip })).status).toBe(200);
    // Ni pausa ni aviso, y el panel no ve nada raro.
    expect((await w.admin('GET', '/avisos', undefined, { ip })).json.avisos ?? []).toEqual([]);
    expect(await w.filas('avisos')).toHaveLength(0);
    expect(w.sql.some((s) => /entrada_en_pausa/.test(s))).toBe(false);
  });

  it(`otra ronda con otras ${PERSONAS} personas fallando una vez desde esa red, más tarde ese día, tampoco bloquea`, async () => {
    const w = await mundo(); await w.escenario();
    const ip = w.ip(7);
    for (let ronda = 0; ronda < 2; ronda++) {
      for (let i = 0; i < PERSONAS; i++) { w.reloj.avanzar(10 * 1000); expect((await w.yo('P1', { ip, clave: await w.clave4('8' + ronda + i) })).status).toBe(401); }
      w.reloj.avanzar(HORA + MIN);                                    // la siguiente ronda es una hora después
      expect((await w.yo('P4', { ip })).status).toBe(200);
    }
    expect(await w.filas('avisos')).toHaveLength(0);
  });

  it(`aun así, una red que no para de fallar (${L.fallosHora}/hora) se corta sola, y no llega a pausar al campeonato`, async () => {
    const w = await mundo(); await w.escenario();
    const ip = w.ip(7);
    for (let i = 0; i < L.fallosHora; i++) { w.reloj.avanzar(1000); expect((await w.yo('P1', { ip, clave: await w.clave4('7' + i) })).status).toBe(401); }
    expect((await w.yo('P2', { ip })).status).toBe(429);
    expect((await w.yo('P2', { ip: w.ip(8) })).status).toBe(200);        // el resto del mundo sigue entrando
    expect(await w.filas('avisos')).toHaveLength(0);
  });
});

describe('el panel de la Mesa tiene sus propios topes y su propio contador', () => {
  it('los topes del panel son aparte y más ajustados que los de los jugadores', () => {
    expect(L.adminFallosHora).toBeGreaterThan(0);
    expect(L.adminFallosDia).toBeGreaterThanOrEqual(L.adminFallosHora);
  });

  it('jugadores sin sitio en su red, en su zona, con el campeonato en pausa y en el tope duro: la Mesa entra igual al panel desde esa red', async () => {
    const w = await mundo(); await w.escenario();
    const ip = w.ip(5);
    for (let i = 0; i < L.fallosHora; i++) await w.yo('P1', { ip, clave: await w.clave4('6' + i) });
    expect((await w.yo('P2', { ip })).status).toBe(429);                    // la red de los jugadores está llena
    const filas = [];                                                        // y el campeonato, pausado y en el tope duro, con fallos de otras redes
    for (let i = 0; i < L.topeDuroDia; i++) filas.push(env.DB.prepare('INSERT INTO fallos (red, zona, torneo, hora) VALUES (?1, ?2, ?3, ?4)').bind('x' + i, 'z' + i, w.torneo, w.reloj.t));
    await env.DB.batch(filas);
    expect((await w.yo('P2', { ip: w.ip(99) })).status).toBe(503);
    for (let i = 0; i < 5; i++) expect((await w.admin('GET', '/avisos', undefined, { ip })).status).toBe(200);
    expect((await w.admin('PUT', '/licencias', { entradas: [...w.entradas.values()] }, { ip })).status).toBe(200);
  });

  it(`${L.adminFallosHora} fallos de token bloquean el panel desde esa red, no a los jugadores, y no cuentan para la pausa del campeonato`, async () => {
    const w = await mundo(); await w.escenario();
    const ip = w.ip(5);
    for (let i = 0; i < L.adminFallosHora; i++) expect((await w.admin('GET', '/avisos', undefined, { token: azarTexto(32), ip })).status).toBe(401);
    expect((await w.admin('GET', '/avisos', undefined, { ip })).status).toBe(429);
    expect((await w.yo('P1', { ip })).status).toBe(200);
    // Los fallos del panel no se mezclan con los de los jugadores: 4 fallos de jugadores (menos que el tope de red) siguen dejando entrar.
    const filas = await w.filas('fallos');
    expect(filas.every((f) => f.torneo === '' && f.zona === null)).toBe(true);
    w.reloj.avanzar(HORA + MIN);
    expect((await w.admin('GET', '/avisos', undefined, { ip })).status).toBe(200);
  });

  it(`los fallos de token del panel se cuentan por día (${L.adminFallosDia}), aparte de los de los jugadores`, async () => {
    const w = await mundo(); await w.escenario();
    const ip = w.ip(5);
    for (let hechos = 0; hechos < L.adminFallosDia;) {
      for (let i = 0; i < L.adminFallosHora && hechos < L.adminFallosDia; i++, hechos++) { w.reloj.avanzar(1000); await w.admin('GET', '/avisos', undefined, { token: azarTexto(32), ip }); }
      w.reloj.avanzar(HORA + MIN);
    }
    expect((await w.admin('GET', '/avisos', undefined, { ip })).status).toBe(429);
    w.reloj.avanzar(24 * HORA);
    expect((await w.admin('GET', '/avisos', undefined, { ip })).status).toBe(200);
  });
});
