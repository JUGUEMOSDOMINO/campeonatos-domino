// Carreras: muchas peticiones a la vez. Cada tope se aplica dentro de UN lote de D1 (el lote no se mezcla con otro).
import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';

const cuenta = (rs) => rs.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});

describe('tope global y de red con peticiones simultáneas', () => {
  it('400 peticiones a la vez desde 400 redes /64 distintas: solo 100 llegan a mirar el código', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 400 }, (_, i) => w.yo('P1', { ip: w.v6(i + 1), codigo: w.codigoAjeno() })));
    expect(cuenta(rs)).toEqual({ 401: 100, 503: 300 });
    expect(await w.filas('fallos')).toHaveLength(100);
    // El rechazo por tope no dice nada del código.
    for (const r of rs.filter((x) => x.status === 503)) expect(r.json.error).toBe('entrada_en_pausa');
  });

  it('con códigos buenos mezclados: los buenos no gastan tope, y los malos no pasan de 100', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    await Promise.all(Array.from({ length: 20 }, (_, i) => w.yo('P1', { ip: w.v6(500 + i) })));       // 20 redes conocidas
    const rs = await Promise.all(Array.from({ length: 200 }, (_, i) => w.yo('P1', { ip: w.v6(i + 1), codigo: w.codigoAjeno() })));
    expect(rs.filter((r) => r.status === 401)).toHaveLength(100);
    expect(await w.filas('fallos')).toHaveLength(100);
    const conocidas = await Promise.all(Array.from({ length: 20 }, (_, i) => w.yo('P1', { ip: w.v6(500 + i, 1, 2) })));
    expect(conocidas.every((r) => r.status === 200)).toBe(true);      // las redes conocidas siguen entrando durante la pausa
  });

  it('100 peticiones a la vez desde el mismo /64: solo 10 miran el código', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => w.yo('P1', { ip: w.v6(3, 3, i + 1), codigo: w.codigoAjeno() })));
    expect(cuenta(rs)).toEqual({ 401: 10, 429: 90 });
    expect(await w.filas('fallos')).toHaveLength(10);
  });

  it('80 redes /64 distintas de un mismo /48 a la vez: solo 40 miran el código', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 80 }, (_, i) => w.yo('P1', { ip: w.v6(4, i + 1), codigo: w.codigoAjeno() })));
    expect(cuenta(rs)).toEqual({ 401: 40, 429: 40 });
  });

  it('150 IPs de un mismo /24 a la vez: solo 40 miran el código', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 150 }, (_, i) => w.yo('P1', { ip: w.v4(30, i + 1), codigo: w.codigoAjeno() })));
    expect(cuenta(rs)).toEqual({ 401: 40, 429: 110 });
  });

  it('el token del panel: 100 intentos a la vez desde una red, solo 10 se miran', async () => {
    const w = await mundo({ limiteMinuto: 1000 });
    const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => w.admin('GET', '/avisos', undefined, { token: 'x' + i, ip: w.v6(6, 6, i + 1) })));
    expect(cuenta(rs)).toEqual({ 401: 10, 429: 90 });
  });
});

describe('tope de 20 envíos al día por código', () => {
  it('los envíos rechazados después de entrar (mesa ajena, versión vieja, jornada cerrada) no cuentan como uso', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    for (let i = 0; i < 25; i++) expect((await w.enviar('P1', 'J|3-1', { mesa: '2' })).status).toBe(403);
    for (let i = 0; i < 25; i++) expect((await w.enviar('P1', 'J|3-1', { version: 7 })).status).toBe(409);
    expect(await w.filas('usos')).toHaveLength(0);
    for (let i = 0; i < 20; i++) expect((await w.enviar('P1', 'J|3-' + (i % 3))).status).toBe(200);
    expect((await w.enviar('P1', 'J|1-3')).json.error).toBe('limite_diario');
    // Rechazado por el tope diario tampoco suma.
    expect(await w.filas('usos')).toHaveLength(20);
    expect((await w.filas('envios'))[0].version).toBe(20);
  });

  it('el 21.º no escribe nada (ni envío ni reclamación) aunque la versión sea la buena', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    for (let i = 0; i < 20; i++) await w.enviar('P1', 'J|3-' + (i % 3));
    const antes = await w.volcado();
    const r = await w.enviar('P1', 'J|0-3', { version: 20 });
    expect(r.status).toBe(429); expect(r.json.error).toBe('limite_diario');
    expect(await w.volcado()).toBe(antes);
  });

  it('30 envíos a la vez con versiones consecutivas: nunca se aceptan más de 20 ni se apuntan más usos que envíos aceptados', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    // Se adelanta el contador: 15 envíos ya hechos, quedan 5.
    for (let i = 0; i < 15; i++) await w.enviar('P1', 'J|3-' + (i % 3));
    const rs = await Promise.all(Array.from({ length: 30 }, (_, i) => w.enviar('P1', 'J|3-' + (i % 3), { version: 15 + i, ip: w.ip(i + 1) })));
    const buenos = rs.filter((r) => r.status === 200).length;
    expect(buenos).toBeLessThanOrEqual(5);
    expect((await w.filas('usos')).length).toBe(15 + buenos);
    expect((await w.filas('envios'))[0].version).toBe(15 + buenos);
  });
});
