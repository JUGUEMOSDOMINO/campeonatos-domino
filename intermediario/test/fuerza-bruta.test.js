import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { mundo, MIN, HORA, DIA, azarTexto } from './ayuda.js';
import { crear } from '../src/index.js';
import { LIMITES as L } from '../src/limites.js';

const malo = (w, ip, clave = w.mala) => w.yo('P1', { ip, clave });
const TOPE = 'Demasiados intentos, prueba más tarde';

describe('fuerza bruta desde una red', () => {
  it(`${L.fallosHora} fallos en una hora bloquean esa red hasta que salgan de la hora, también con una clave buena`, async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < L.fallosHora; i++) { w.reloj.avanzar(5 * 1000); expect((await malo(w, w.ip(5))).json.mensaje).toBe('Licencia no válida'); }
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

  it('los intentos rechazados por el tope no se apuntan: seguir llamando no alarga el castigo', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < L.fallosHora; i++) await malo(w, w.ip(5));
    for (let i = 0; i < 20; i++) expect((await malo(w, w.ip(5))).status).toBe(429);
    expect(await w.filas('fallos')).toHaveLength(L.fallosHora);
  });

  it(`${L.fallosDia} fallos en un día bloquean la red hasta que salgan de las 24 h`, async () => {
    const w = await mundo(); await w.escenario();
    for (let hechos = 0; hechos < L.fallosDia;) {
      for (let i = 0; i < L.fallosHora && hechos < L.fallosDia; i++, hechos++) { w.reloj.avanzar(1000); await malo(w, w.ip(5)); }
      w.reloj.avanzar(HORA + MIN);                                     // cada ronda con la hora ya limpia: lo que frena es el tope del día
    }
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(429);
    w.reloj.avanzar(10 * HORA);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(429);
    w.reloj.avanzar(DIA);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
  });

  it('pasado el tope por minuto, el siguiente intento, aunque sea con un código bueno, espera (mejor esfuerzo)', async () => {
    const w = await mundo({ limiteMinuto: 5 }); await w.escenario();   // el tope se baja aquí: lo que se prueba es que se corta y que pasado el minuto vuelve a entrar, no el número
    for (let i = 0; i < 5; i++) expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
    const r = await w.yo('P1', { ip: w.ip(5) });
    expect(r.status).toBe(429); expect(r.json.mensaje).toBe(TOPE);
    w.reloj.avanzar(MIN + 1);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
  });

  it('el límite real de Cloudflare (binding LIMITE_RED) vale 300 por minuto (wrangler.toml) y la app lo usa', async () => {
    // El valor sale de wrangler.toml: se mira el propio binding (300 buenas y la 301 no), sin pasar por la app ni por D1.
    const llave = 'red-de-prueba-' + azarTexto(6);
    for (let i = 0; i < 300; i++) expect((await env.LIMITE_RED.limit({ key: llave })).success).toBe(true);
    expect((await env.LIMITE_RED.limit({ key: llave })).success).toBe(false);
    // Y la app lo tiene enchufado: con el binding real y una red nueva, entra.
    const w = await mundo(); await w.escenario();
    const app = crear({ ahora: () => w.reloj.t, cache: null });
    const real = { ...w.entorno, LIMITE_RED: env.LIMITE_RED };
    const r = await app.fetch(new Request(`https://x.invalid/v1/t/${w.torneo}/j/1/yo`, { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': w.ip(77) }, body: JSON.stringify({ clave: w.personas.P1.clave }) }), real, { waitUntil() {} });
    expect(r.status).toBe(200);
  });

  it('el límite por minuto también corta /envio y /publico (cada ruta tiene su propia cuenta)', async () => {
    const w = await mundo({ limiteMinuto: 3, limitePublico: 3 }); await w.escenario();
    const envios = [];
    for (let i = 0; i < 4; i++) envios.push((await w.enviar('P1', 'J|3-1', { ip: w.ip(5), version: 99 })).status);
    expect(envios.slice(0, 3)).not.toContain(429); expect(envios[3]).toBe(429);
    const pub = [];
    for (let i = 0; i < 4; i++) pub.push((await w.publico(1, { ip: w.ip(5) })).status);
    expect(pub).toEqual([200, 200, 200, 429]);       // /envio no se comió el cupo de /publico
  });

  it('una red IPv6 es todo su /64', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < L.fallosHora; i++) await malo(w, w.v6(1, 6, i + 1));
    expect((await w.yo('P1', { ip: w.v6(1, 6, 0xffff) })).status).toBe(429);
    expect((await w.yo('P1', { ip: w.v6(1, 7) })).status).toBe(200);
  });

  it('una IPv4 es una sola red: otra IP de su mismo /24 no se entera', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < L.fallosHora; i++) await malo(w, w.v4(8, 1));
    expect((await w.yo('P1', { ip: w.v4(8, 1) })).status).toBe(429);
    expect((await w.yo('P1', { ip: w.v4(8, 2) })).status).toBe(200);
  });

  const REDES_DE_UNA_ZONA = L.fallosZonaDia / L.fallosHora;           // redes que hacen falta, cada una con su tope por hora, para llenar una zona

  it(`un /48 de IPv6 no pasa de ${L.fallosZonaDia} fallos al día aunque cambie de /64 (con clave buena también)`, async () => {
    const w = await mundo(); await w.escenario();
    for (let b = 1; b <= REDES_DE_UNA_ZONA; b++) for (let i = 0; i < L.fallosHora; i++) expect((await malo(w, w.v6(9, b))).status).toBe(401);
    expect(await w.filas('fallos')).toHaveLength(L.fallosZonaDia);
    const r = await malo(w, w.v6(9, REDES_DE_UNA_ZONA + 1));
    expect(r.status).toBe(429); expect(r.json.mensaje).toBe(TOPE);
    expect((await w.yo('P1', { ip: w.v6(9, REDES_DE_UNA_ZONA + 2) })).status).toBe(429);
    expect((await w.yo('P1', { ip: w.v6(10, 1) })).status).toBe(200);          // otro /48
    w.reloj.avanzar(DIA + MIN);
    expect((await w.yo('P1', { ip: w.v6(9, REDES_DE_UNA_ZONA + 2) })).status).toBe(200);
  });

  it(`un /24 de IPv4 no pasa de ${L.fallosZonaDia} fallos al día aunque cambie de IP (con clave buena también)`, async () => {
    const w = await mundo(); await w.escenario();
    for (let d = 1; d <= REDES_DE_UNA_ZONA; d++) for (let i = 0; i < L.fallosHora; i++) expect((await malo(w, w.v4(20, d))).status).toBe(401);
    expect((await malo(w, w.v4(20, REDES_DE_UNA_ZONA + 1))).status).toBe(429);
    expect((await w.yo('P1', { ip: w.v4(20, REDES_DE_UNA_ZONA + 2) })).status).toBe(429);
    expect((await w.yo('P1', { ip: w.v4(21, 6) })).status).toBe(200);          // otro /24
  });

  it('solo cuenta CF-Connecting-IP: un X-Forwarded-For inventado no cambia de red ni libra del bloqueo', async () => {
    const w = await mundo(); await w.escenario();
    const ruta = `/v1/t/${w.torneo}/j/1/yo`;
    for (let i = 0; i < L.fallosHora; i++) await w.llamar('POST', ruta, { cuerpo: { clave: w.mala }, ip: w.ip(5), cabeceras: { 'X-Forwarded-For': `1.2.3.${i}`, 'X-Real-IP': `5.6.7.${i}` } });
    const r = await w.llamar('POST', ruta, { cuerpo: { clave: w.personas.P1.clave }, ip: w.ip(5), cabeceras: { 'X-Forwarded-For': '9.9.9.9' } });
    expect(r.status).toBe(429);
    // Y al revés: la misma X-Forwarded-For desde otra red no hereda el castigo.
    const o = await w.llamar('POST', ruta, { cuerpo: { clave: w.personas.P1.clave }, ip: w.ip(6), cabeceras: { 'X-Forwarded-For': w.ip(5) } });
    expect(o.status).toBe(200);
  });
});

describe('fuerza bruta desde muchas redes: tope global del campeonato', () => {
  // Llena el tope global: redes limpias, cada una con su tope por hora.
  const REDES = L.globalDia / L.fallosHora;
  const diezRedes = async (w, desde = 1) => { for (let red = desde; red < desde + REDES; red++) for (let i = 0; i < L.fallosHora; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(red)); } };

  it(`a los ${L.globalDia} fallos en 24 h se pausa la entrada y queda un aviso; el panel reanuda`, async () => {
    const w = await mundo(); await w.escenario();
    await diezRedes(w);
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

  it(`${L.globalDia - 1} fallos no pausan; el ${L.globalDia}.º sí; a las 24 h se olvidan`, async () => {
    const w = await mundo(); await w.escenario();
    for (let red = 1; red < REDES; red++) for (let i = 0; i < L.fallosHora; i++) await malo(w, w.ip(red));
    for (let i = 0; i < L.fallosHora - 1; i++) await malo(w, w.ip(REDES));
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
    expect((await malo(w, w.ip(REDES))).status).toBe(401);                 // el último se mira y se apunta
    expect((await w.yo('P1', { ip: w.ip(201) })).status).toBe(503);        // desde ahí, nadie más mira nada
    w.reloj.avanzar(DIA + MIN);
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
  });

  it('los fallos de un campeonato no pausan a otro', async () => {
    const w = await mundo(); await w.escenario();
    for (let red = 1; red <= REDES + 1; red++) for (let i = 0; i < L.fallosHora; i++) await w.llamar('POST', `/v1/t/otro-campeonato/j/1/yo`, { cuerpo: { clave: w.mala }, ip: w.ip(red) });
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
  });

  it('en pausa entran solo las redes que usaron una entrada válida en este campeonato en las últimas 24 h; el resto, el mismo mensaje de siempre', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(200);                 // red conocida (IPv4)
    expect((await w.yo('P3', { ip: w.v6(0x77, 3, 5) })).status).toBe(200);          // red conocida (IPv6)
    // Una red que usó una entrada válida en OTRO campeonato no vale.
    await w.admin('PUT', '/licencias', { entradas: [{ clave: w.mala, sello: await w.sello('PX'), pareja: 1, puesto: 1 }] }, { torneo: 'otro-campeonato' });
    await diezRedes(w, 1);
    const ajena = await w.yo('P1', { ip: w.ip(160) }), ajenaOtra = await w.yo('P2', { ip: w.ip(161) });
    expect(ajena.status).toBe(503); expect(ajena.json.mensaje).toBe('La entrada con la licencia está en pausa. Avisa a la mesa de control.');
    expect(ajenaOtra.texto).toBe(ajena.texto);
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(200);
    expect((await w.yo('P3', { ip: w.v6(0x77, 3, 9) })).status).toBe(200);          // otra IP del mismo /64
    expect((await w.enviar('P1', 'J|3-1', { ip: w.ip(150) })).status).toBe(200);
    // Una red admitida con una clave mala sigue pasando por sus topes por red.
    expect((await malo(w, w.ip(150))).status).toBe(401);
    // A las 24 h sin usar una entrada válida deja de estar admitida.
    w.reloj.avanzar(DIA - 10 * MIN);
    await w.yo('P2', { ip: w.ip(150) });          // si aún estuviera en pausa, esto sería 503: ya han pasado casi 24 h de los fallos
  });

  it('reanudar no borra los contadores: las redes que provocaron la pausa siguen bloqueadas y la pausa no se vuelve a provocar gratis', async () => {
    const w = await mundo(); await w.escenario();
    await diezRedes(w);
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(503);
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(250) })).status).toBe(200);
    expect(await w.filas('fallos')).toHaveLength(L.globalDia);                         // no se ha borrado nada
    for (let red = 1; red <= REDES; red++) expect((await w.yo('P1', { ip: w.ip(red) })).status, 'red ' + red).toBe(429);
    // Insistir desde esas redes no cuenta contra el campeonato: no hay forma de volver a pausar sin más fallos nuevos de redes limpias.
    for (let vuelta = 0; vuelta < 5; vuelta++) for (let red = 1; red <= REDES; red++) await malo(w, w.ip(red));
    expect((await w.yo('P1', { ip: w.ip(200) })).status).toBe(200);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(250) })).json.pausada).toBe(false);
  });
});

describe('el panel y los jugadores no se bloquean entre sí', () => {
  it('los fallos de los jugadores de una red no bloquean el panel desde esa red', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < L.fallosHora; i++) await malo(w, w.ip(5));
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(429);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(5) })).status).toBe(200);
  });

  it('los fallos de token no bloquean a los jugadores de esa red', async () => {
    const w = await mundo(); await w.escenario();
    for (let i = 0; i < L.fallosHora; i++) await w.admin('GET', '/avisos', undefined, { token: azarTexto(32), ip: w.ip(5) });
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(5) })).status).toBe(429);
    expect((await w.yo('P1', { ip: w.ip(5) })).status).toBe(200);
    expect((await w.enviar('P1', 'J|3-1', { ip: w.ip(5) })).status).toBe(200);
  });
});
