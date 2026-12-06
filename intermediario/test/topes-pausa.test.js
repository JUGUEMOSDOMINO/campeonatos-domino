// Petición #19, punto A: quien tiene un código válido no puede saltarse la pausa del campeonato usándolo desde muchas zonas.
//  (1) En pausa, una red admitida falla como mucho 3 veces contando desde que empezó la pausa.
//  (2) Tope duro por campeonato: 200 fallos en 24 h para todos, admitidas incluidas; al llegar, nadie entra con código hasta que baje, y queda aviso.
import { describe, it, expect } from 'vitest';
import { mundo, DIA, MIN } from './ayuda.js';

const malo = (w, ip) => w.yo('P1', { ip, codigo: w.codigoAjeno() });
const PAUSA = 'La entrada con código está en pausa. Avisa a la mesa de control.';
const zona = (z) => 100 + z;                        // ip(100 + z): una red y una zona IPv4 distintas por z

// Z zonas admitidas (cada una ha usado el código bueno de P1) y después 100 fallos desde 10 redes limpias: el campeonato queda en pausa.
async function enPausa(w, Z) {
  for (let z = 1; z <= Z; z++) expect((await w.yo('P1', { ip: w.ip(zona(z)) })).status).toBe(200);
  for (let red = 1; red <= 10; red++) for (let i = 0; i < 10; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(red)); }
  expect((await w.yo('P1', { ip: w.ip(250) })).status).toBe(503);
  expect(await w.filas('fallos')).toHaveLength(100);
}

describe('A1: en pausa, una red admitida falla como mucho 3 veces desde que empezó la pausa', () => {
  it('el ataque de 20 zonas admitidas no mira más de 3 códigos por zona (100 + 60 = 160 fallos en total)', async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, 20);
    for (let z = 1; z <= 20; z++) {
      const estados = [];
      for (let i = 0; i < 10; i++) { w.reloj.avanzar(1000); const r = await malo(w, w.ip(zona(z))); estados.push(r.status); if (r.status === 503) expect(r.json.mensaje).toBe(PAUSA); }
      expect(estados, 'zona ' + z).toEqual([401, 401, 401, 503, 503, 503, 503, 503, 503, 503]);
    }
    expect(await w.filas('fallos')).toHaveLength(160);
  });

  it('lo mismo con las 200 peticiones a la vez', async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, 20);
    const r = await Promise.all(Array.from({ length: 200 }, (_, i) => malo(w, w.ip(zona(1 + (i % 20))))));
    expect(r.filter((x) => x.status === 401)).toHaveLength(60);
    expect(r.filter((x) => x.status === 503)).toHaveLength(140);
    expect(await w.filas('fallos')).toHaveLength(160);
  });

  it('los fallos que una red hizo ANTES de la pausa no gastan sus 3 de la pausa, y una red que ha gastado los 3 deja de entrar hasta que acabe la pausa', async () => {
    const w = await mundo(); await w.escenario();
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(200);
    for (let i = 0; i < 5; i++) { w.reloj.avanzar(1000); expect((await malo(w, w.ip(150))).status).toBe(401); }       // 5 antes de la pausa
    for (let red = 1; red <= 10; red++) for (let i = 0; i < 10; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(red)); }
    // 105 fallos: en pausa desde el 100.º; la red 150 conserva sus 3
    for (let i = 0; i < 3; i++) expect((await malo(w, w.ip(150))).status).toBe(401);
    expect((await malo(w, w.ip(150))).status).toBe(503);
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(503);          // ya no es una red admitida mientras dure la pausa
    // Reanudar lo levanta todo.
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(251) })).status).toBe(200);
    expect((await w.yo('P1', { ip: w.ip(150) })).status).toBe(200);          // 8 fallos en total (5 + 3): aún le caben sus topes por red
  });
});

describe('A2: tope duro de 200 fallos en 24 h por campeonato, admitidas incluidas', () => {
  const ataque = async (w, Z, intentos, juntos) => {
    const peticiones = [];
    for (let z = 1; z <= Z; z++) for (let i = 0; i < intentos; i++) peticiones.push(() => malo(w, w.ip(zona(z))));
    if (juntos) return Promise.all(peticiones.map((f) => f()));
    const out = []; for (const f of peticiones) { w.reloj.avanzar(10); out.push(await f()); } return out;
  };

  it('con 45 zonas admitidas (45 × 3 = 135 > 100 de margen) se para en 200 fallos exactos, y nadie entra, ni con un código bueno', async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, 45);
    await ataque(w, 45, 4, false);
    expect(await w.filas('fallos')).toHaveLength(200);
    for (const z of [1, 20, 45]) { const r = await w.yo('P1', { ip: w.ip(zona(z)) }); expect(r.status).toBe(503); expect(r.json.mensaje).toBe(PAUSA); }
    expect((await w.enviar('P1', 'J|3-1', { ip: w.ip(zona(2)) })).status).toBe(503);
    const av = (await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json;
    expect(av.pausada).toBe(true);
    expect(av.avisos.filter((a) => a.tipo === 'tope_fallos_dia')).toHaveLength(1);
    // Hasta que baje: pasadas las 24 h de los fallos, vuelve.
    w.reloj.avanzar(DIA + 10 * MIN);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(200);
  });

  it('lo mismo con todas las peticiones a la vez: ni un fallo más de 200', async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, 45);
    await ataque(w, 45, 4, true);
    expect(await w.filas('fallos')).toHaveLength(200);
    expect((await w.yo('P1', { ip: w.ip(zona(3)) })).status).toBe(503);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json.avisos.filter((a) => a.tipo === 'tope_fallos_dia')).toHaveLength(1);
  });

  it('reanudar no levanta el tope duro: 100 fallos más tras reanudar y vuelve a cerrar a todos', async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, 2);
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(251) })).status).toBe(200);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(200);
    for (let red = 11; red <= 20; red++) for (let i = 0; i < 10; i++) { w.reloj.avanzar(1000); await malo(w, w.ip(red)); }
    expect(await w.filas('fallos')).toHaveLength(200);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(503);
    expect((await w.admin('POST', '/reanudar', {}, { ip: w.ip(251) })).status).toBe(200);
    expect((await w.yo('P1', { ip: w.ip(zona(1)) })).status).toBe(503);        // el panel no puede saltarse el tope duro
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json.pausada).toBe(true);
  });

  it('199 fallos no cierran; el 200.º sí', async () => {
    const w = await mundo(); await w.escenario();
    await enPausa(w, 40);                                                  // 100 fallos y 40 zonas admitidas
    for (let z = 1; z <= 33; z++) for (let i = 0; i < 3; i++) await malo(w, w.ip(zona(z)));   // 99 más = 199
    expect(await w.filas('fallos')).toHaveLength(199);
    expect((await w.admin('GET', '/avisos', undefined, { ip: w.ip(251) })).json.avisos.filter((a) => a.tipo === 'tope_fallos_dia')).toHaveLength(0);
    expect((await malo(w, w.ip(zona(34)))).status).toBe(401);              // el 200.º se mira y se apunta
    expect((await malo(w, w.ip(zona(34)))).status).toBe(503);
    expect(await w.filas('fallos')).toHaveLength(200);
  });
});
