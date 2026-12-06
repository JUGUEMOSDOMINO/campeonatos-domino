import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { mundo, MIN, HORA, DIA } from './ayuda.js';
import { crear } from '../src/index.js';

const malo = (w, ip, codigo = 'AA0000') => w.yo('P1', { ip, codigo });
const TOPE = 'Demasiados intentos, prueba más tarde';

describe('fuerza bruta desde una red', () => {
  it('10 fallos en una hora bloquean esa red 1 h, también con un código bueno', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < 10; i++) { w.reloj.avanzar(5 * 1000); expect((await malo(w, w.ip(5))).json.mensaje).toBe('Código no válido'); }
    const r = await w.yo('P1', { ip: w.ip(5) });
    expect(r.status).toBe(429); expect(r.json.mensaje).toBe(TOPE);
    const e = await w.enviar('P1', 'J|3-1', { ip: w.ip(5) });
    expect(e.status).toBe(429); expect(e.json.mensaje).toBe(TOPE);
    // Otra red no se entera.
    expect((await w.yo('P1', { ip: w.ip(6) })).status).toBe(200);
    // Pasada la hora, vuelve.
    w.reloj.avanzar(HORA + MIN);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
  });

  it('30 fallos en un día bloquean 24 h', async () => {
    const w = await mundo(); await w.escenario();
    for (let ronda = 0; ronda < 3; ronda++) {
      for (let i = 0; i < 10; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(5)); }
      if (ronda < 2) w.reloj.avanzar(HORA + MIN);
    }
    w.reloj.avanzar(2 * HORA);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(429);
    w.reloj.avanzar(10 * HORA);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(429);
    w.reloj.avanzar(DIA);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
  });

  it('10 intentos por minuto: el 11.º, aunque sea con un código bueno, espera', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < 10; i++) expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
    const r = await w.yo('P1', { ip: w.ip(5) });
    expect(r.status).toBe(429); expect(r.json.mensaje).toBe(TOPE);
    w.reloj.avanzar(MIN + 1);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
  });

  it('el límite real de Cloudflare (binding) está enchufado: el 11.º de un minuto se corta', async () => {
    const w = await mundo(); await w.escenario();
    const app = crear({ ahora: () => w.reloj.t });
    const real = { ...w.entorno, LIMITE_RED: env.LIMITE_RED };
    const estados = [];
    for (let i = 0; i < 14; i++) {
      const r = await app.fetch(new Request(`https://x.invalid/v1/t/${w.torneo}/j/1/yo`, { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': w.ip(77) }, body: JSON.stringify({ codigo: w.personas.P1.codigo }) }), real, { waitUntil() {} });
      estados.push(r.status);
    }
    expect(estados.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(estados.slice(10)).toContain(429);
  });

  it('una red IPv6 es todo su /64', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < 10; i++) await malo(w, `2001:db8:5:6::${i + 1}`);
    expect((await w.yo('P1', { ip: '2001:db8:5:6:ffff::9' })).status).toBe(429);
    expect((await w.yo('P1', { ip: '2001:db8:5:7::1' })).status).toBe(200);
  });
});

describe('fuerza bruta desde muchas redes: tope global del campeonato', () => {
  it('más de 100 fallos en 24 h pausan la entrada con código y dejan aviso; el panel reanuda', async () => {
    const w = await mundo(); await w.escenario();
    // 11 redes x 10 fallos = 110. Ninguna llega al tope diario, pero juntas pasan de 100.
    for (let red = 1; red <= 11; red++) for (let i = 0; i < 10; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(red)); }
    const r = await w.yo('P1', { ip: w.ip(200) });
    expect(r.status).toBe(503); expect(r.json.error).toBe('entrada_en_pausa');
    expect((await w.enviar('P1', 'J|3-1', { ip: w.ip(201) })).status).toBe(503);
    const av = await w.admin('GET', '/avisos', undefined, { ip: w.ip(250) });
    expect(av.status).toBe(200);
    expect(av.json.pausada).toBe(true);
    expect(av.json.avisos.filter((a) => a.tipo === 'pausa_codigos')).toHaveLength(1);
    // La pausa no afecta al panel ni a la consulta pública.
    expect((await w.publico(1)).status).toBe(200);
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(250) })).status).toBe(200);
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
  });

  it('100 fallos justos no pausan (hace falta pasar de 100) y a las 24 h se olvidan', async () => {
    const w = await mundo(); await w.escenario();
    for (let red = 1; red <= 10; red++) for (let i = 0; i < 10; i++) await malo(w, w.ip(red));
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
    await malo(w, w.ip(201));
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(503);
    w.reloj.avanzar(DIA + MIN);
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
  });

  it('los fallos de un campeonato no pausan a otro', async () => {
    const w = await mundo(); await w.escenario();
    for (let red = 1; red <= 11; red++) for (let i = 0; i < 10; i++) await w.llamar('POST', `/v1/t/otro-campeonato/j/1/yo`, { cuerpo: { codigo: 'AA0000' }, ip: w.ip(red) });
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
  });
});
