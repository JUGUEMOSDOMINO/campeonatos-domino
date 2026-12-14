// Carreras: muchas peticiones a la vez. Cada tope se aplica dentro de UN lote de D1 (el lote no se mezcla con otro).
import { describe, it, expect } from 'vitest';
import { mundo } from './ayuda.js';
import { LIMITES as L } from '../src/limites.js';

const cuenta = (rs) => rs.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});

describe('tope global y de red con peticiones simultáneas', () => {
  it(`400 peticiones a la vez desde 400 redes /64 distintas: solo ${L.globalDia} llegan a mirar la clave`, async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 400 }, (_, i) => w.yo('P1', { ip: w.v6(i + 1), clave: w.mala })));
    expect(cuenta(rs)).toEqual({ 401: L.globalDia, 503: 400 - L.globalDia });
    expect(await w.filas('fallos')).toHaveLength(L.globalDia);
    // El rechazo por tope no dice nada de la clave.
    for (const r of rs.filter((x) => x.status === 503)) expect(r.json.error).toBe('entrada_en_pausa');
  });

  it('con claves buenas mezcladas: las buenas no gastan tope, y las malas no pasan del tope global', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    await Promise.all(Array.from({ length: 20 }, (_, i) => w.yo('P1', { ip: w.v6(500 + i) })));       // 20 redes conocidas
    const rs = await Promise.all(Array.from({ length: 200 }, (_, i) => w.yo('P1', { ip: w.v6(i + 1), clave: w.mala })));
    expect(rs.filter((r) => r.status === 401)).toHaveLength(L.globalDia);
    expect(await w.filas('fallos')).toHaveLength(L.globalDia);
    const conocidas = await Promise.all(Array.from({ length: 20 }, (_, i) => w.yo('P1', { ip: w.v6(500 + i, 1, 2) })));
    expect(conocidas.every((r) => r.status === 200)).toBe(true);      // las redes conocidas siguen entrando durante la pausa
  });

  it(`100 peticiones a la vez desde el mismo /64: solo ${L.fallosHora} miran la clave`, async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => w.yo('P1', { ip: w.v6(3, 3, i + 1), clave: w.mala })));
    expect(cuenta(rs)).toEqual({ 401: L.fallosHora, 429: 100 - L.fallosHora });
    expect(await w.filas('fallos')).toHaveLength(L.fallosHora);
  });

  it(`80 redes /64 distintas de un mismo /48 a la vez: solo ${L.fallosZonaDia} miran la clave`, async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 80 }, (_, i) => w.yo('P1', { ip: w.v6(4, i + 1), clave: w.mala })));
    expect(cuenta(rs)).toEqual({ 401: L.fallosZonaDia, 429: 80 - L.fallosZonaDia });
  });

  it(`150 IPs de un mismo /24 a la vez: solo ${L.fallosZonaDia} miran la clave`, async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario();
    const rs = await Promise.all(Array.from({ length: 150 }, (_, i) => w.yo('P1', { ip: w.v4(30, i + 1), clave: w.mala })));
    expect(cuenta(rs)).toEqual({ 401: L.fallosZonaDia, 429: 150 - L.fallosZonaDia });
  });

  it(`el token del panel: 100 intentos a la vez desde una red, solo ${L.adminFallosHora} se miran`, async () => {
    const w = await mundo({ limiteMinuto: 1000 });
    const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => w.admin('GET', '/avisos', undefined, { token: 'x' + i, ip: w.v6(6, 6, i + 1) })));
    expect(cuenta(rs)).toEqual({ 401: L.adminFallosHora, 429: 100 - L.adminFallosHora });
  });
});

// Cada persona envía una vez por ronda (jornada): para llegar al tope diario hacen falta muchas rondas (los campeonatos de parejas de los sábados juegan 7 u 8).
const rondas = async (w, n) => { for (let j = 1; j <= n; j++) await w.subirMesas(j, { A: { 1: { i: ['P1'], d: ['P3'] } } }); };
const E = L.enviosDia;

describe('tope de envíos al día por persona', () => {
  it('los envíos rechazados después de entrar (mesa ajena, versión vieja, jornada cerrada) no cuentan como uso', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario(); await rondas(w, E + 1);
    for (let i = 0; i < 25; i++) expect((await w.enviar('P1', 'J|3-1', { mesa: '2' })).status).toBe(403);
    for (let i = 0; i < 25; i++) expect((await w.enviar('P1', 'J|3-1', { version: 7 })).status).toBe(409);
    expect(await w.filas('usos')).toHaveLength(0);
    for (let j = 2; j <= E + 1; j++) expect((await w.enviar('P1', 'J|3-' + (j % 3), { jornada: j, version: 0 })).status).toBe(200);
    expect((await w.enviar('P1', 'J|1-3', { jornada: 1, version: 0 })).json.error).toBe('limite_diario');
    // Rechazado por el tope diario tampoco suma.
    expect(await w.filas('usos')).toHaveLength(E);
  });

  it('el siguiente no escribe nada aunque la versión sea la buena', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario(); await rondas(w, E + 1);
    for (let j = 2; j <= E + 1; j++) await w.enviar('P1', 'J|3-' + (j % 3), { jornada: j, version: 0 });
    const antes = await w.volcado();
    const r = await w.enviar('P1', 'J|0-3', { jornada: 1, version: 0 });
    expect(r.status).toBe(429); expect(r.json.error).toBe('limite_diario');
    expect(await w.volcado()).toBe(antes);
  });

  it('30 envíos a la vez en rondas distintas: nunca se aceptan más del tope ni se apuntan más usos que envíos aceptados', async () => {
    const w = await mundo({ limiteMinuto: 1000 }); await w.escenario(); await rondas(w, E + 30);
    // Se adelanta el contador: quedan 5.
    for (let j = 1; j <= E - 5; j++) await w.enviar('P1', 'J|3-' + (j % 3), { jornada: j, version: 0 });
    const rs = await Promise.all(Array.from({ length: 30 }, (_, i) => w.enviar('P1', 'J|3-' + (i % 3), { jornada: E - 4 + i, version: 0, ip: w.ip(i + 1) })));
    const buenos = rs.filter((r) => r.status === 200).length;
    expect(buenos).toBeLessThanOrEqual(5);
    expect((await w.filas('usos')).length).toBe(E - 5 + buenos);
    expect((await w.filas('envios')).length).toBe(E - 5 + buenos);
  });
});
